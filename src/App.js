import React, { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import './styles/output.css';
import ConversationList from './components/ConversationList';
import ConversationDetail from './components/ConversationDetail';
import chatService from './services/chatService';
import { formatTime, generateConversationTitle } from './utils/helpers';

const TERMINAL_RUN_STATUSES = new Set(['completed', 'failed', 'cancelled']);

const makeTempConversation = () => ({
  id: `temp-${Date.now()}`,
  title: 'New Chat',
  lastMessage: 'Start a new conversation...',
  timestamp: formatTime(new Date()),
  messages: [],
  isTemporary: true,
});

function App() {
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [agentMode, setAgentMode] = useState(() => {
    const stored = window.localStorage.getItem('kitty.agentMode');
    return stored === null ? true : stored === 'true';
  });
  const [isSending, setIsSending] = useState(false);
  const [activeRun, setActiveRun] = useState(null);
  const [runEvents, setRunEvents] = useState([]);
  const [pendingApproval, setPendingApproval] = useState(null);
  const [draftText, setDraftText] = useState('');

  const streamAbortRef = useRef(null);
  const streamGenerationRef = useRef(0);
  const preventNextLoadRef = useRef(null);
  const lastRunSeqRef = useRef(0);
  const finishedRunRef = useRef(null);
  const hasLoadedRef = useRef(false);
  const initialLoadRef = useRef(false);
  const activeConversationIdRef = useRef(activeConversationId);

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    window.localStorage.setItem('kitty.agentMode', String(agentMode));
  }, [agentMode]);

  // ------------------------------------------------------------------
  // Conversation loading and URL routing
  // ------------------------------------------------------------------
  const updateConversation = useCallback((conversationId, updater) => {
    setConversations((previous) =>
      previous.map((conversation) =>
        conversation.id === conversationId ? updater(conversation) : conversation
      )
    );
  }, []);

  const refreshConversation = useCallback(async (conversationId) => {
    if (!conversationId || String(conversationId).startsWith('temp-')) return;
    try {
      const data = await chatService.getConversation(conversationId);
      updateConversation(conversationId, (conversation) => ({
        ...conversation,
        ...data,
        messages: data.messages,
        isTemporary: false,
      }));
    } catch (error) {
      console.error('Could not refresh conversation:', error);
    }
  }, [updateConversation]);

  const refreshConversationList = useCallback(async () => {
    try {
      const data = await chatService.getConversations();
      setConversations((previous) => {
        const previousById = new Map(previous.map((item) => [item.id, item]));
        const merged = data.map((item) => ({
          ...item,
          messages: previousById.get(item.id)?.messages || [],
        }));
        const knownIds = new Set(merged.map((item) => item.id));
        const temporary = previous.filter(
          (item) => item.isTemporary && !knownIds.has(item.id)
        );
        return [...temporary, ...merged];
      });
    } catch (error) {
      console.error('Could not refresh conversations:', error);
    }
  }, []);

  const handleNewConversation = useCallback(() => {
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
    setActiveRun(null);
    setRunEvents([]);
    setPendingApproval(null);
    setDraftText('');
    setIsSending(false);
    const temporary = makeTempConversation();
    setConversations((previous) => [temporary, ...previous]);
    setActiveConversationId(temporary.id);
  }, []);

  const loadConversationDetails = useCallback(async (conversationId) => {
    try {
      const data = await chatService.getConversation(conversationId);
      updateConversation(conversationId, (conversation) => ({
        ...conversation,
        ...data,
        messages: data.messages,
      }));
    } catch (error) {
      console.error('Could not load conversation:', error);
    }
  }, [updateConversation]);

  const stopRunStream = useCallback(() => {
    streamGenerationRef.current += 1;
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
  }, []);

  const clearRunState = useCallback(() => {
    stopRunStream();
    setActiveRun(null);
    setRunEvents([]);
    setPendingApproval(null);
    setDraftText('');
    setIsSending(false);
    lastRunSeqRef.current = 0;
    finishedRunRef.current = null;
  }, [stopRunStream]);

  const finalizeRun = useCallback(async (run, status, content) => {
    if (!run || finishedRunRef.current === run.id) return;
    finishedRunRef.current = run.id;
    setIsSending(false);
    stopRunStream();
    setDraftText('');
    setPendingApproval(null);
    setActiveRun((previous) =>
      previous && previous.id === run.id
        ? { ...previous, status }
        : previous
    );
    if (content && run.conversation_id) {
      updateConversation(run.conversation_id, (conversation) => {
        const messages = conversation.messages || [];
        const alreadyThere = messages.some(
          (message) => message.role === 'assistant' && message.content === content
        );
        if (alreadyThere) return conversation;
        return {
          ...conversation,
          messages: [
            ...messages,
            {
              role: 'assistant',
              content,
              timestamp: new Date().toISOString(),
            },
          ],
          lastMessage: content.slice(0, 100),
        };
      });
    }
    await refreshConversation(run.conversation_id);
    await refreshConversationList();
  }, [refreshConversation, refreshConversationList, stopRunStream, updateConversation]);

  const handleRunEvent = useCallback((run, event) => {
    if (!run || !event) return;
    if (event.run_id && event.run_id !== run.id) return;
    lastRunSeqRef.current = Math.max(lastRunSeqRef.current, event.seq || 0);
    setRunEvents((previous) => {
      if (previous.some((item) => item.seq === event.seq)) return previous;
      return [...previous, event].sort((a, b) => (a.seq || 0) - (b.seq || 0));
    });

    const payload = event.payload || {};
    switch (event.type) {
      case 'assistant.delta':
        setDraftText((previous) => previous + (payload.text || ''));
        break;
      case 'assistant.message':
        if (payload.hidden) {
          setDraftText('');
        } else if (payload.content) {
          setDraftText(payload.content);
        }
        break;
      case 'tool.call':
        setDraftText('');
        break;
      case 'approval.required':
        setPendingApproval(payload);
        setActiveRun((previous) =>
          previous ? { ...previous, status: 'waiting_approval' } : previous
        );
        break;
      case 'approval.resolved':
        setPendingApproval(null);
        setActiveRun((previous) =>
          previous ? { ...previous, status: 'queued' } : previous
        );
        break;
      case 'run.status':
        setActiveRun((previous) =>
          previous ? { ...previous, status: payload.status || previous.status } : previous
        );
        break;
      case 'run.queued':
        setActiveRun((previous) =>
          previous ? { ...previous, status: 'queued' } : previous
        );
        break;
      case 'run.started':
      case 'run.resumed':
        setActiveRun((previous) =>
          previous ? { ...previous, status: 'running' } : previous
        );
        break;
      case 'usage.updated':
        setActiveRun((previous) => {
          if (!previous) return previous;
          return {
            ...previous,
            input_tokens: (previous.input_tokens || 0) + (payload.prompt_tokens || 0),
            output_tokens: (previous.output_tokens || 0) + (payload.completion_tokens || 0),
            cost_usd: (previous.cost_usd || 0) + (payload.cost_usd || 0),
          };
        });
        break;
      case 'run.completed':
        finalizeRun(run, 'completed', payload.content);
        break;
      case 'run.failed':
        finalizeRun(run, 'failed', `⚠️ Agent run failed: ${payload.error || 'Unknown error'}`);
        break;
      case 'run.cancelled':
        finalizeRun(run, 'cancelled', null);
        break;
      default:
        break;
    }
  }, [finalizeRun]);

  const openRunStream = useCallback(async (run, after = 0, attempt = 0) => {
    if (!run) return;
    stopRunStream();
    const generation = streamGenerationRef.current;
    const controller = new AbortController();
    streamAbortRef.current = controller;
    try {
      await chatService.subscribeToRun(run.id, {
        after,
        signal: controller.signal,
        onEvent: (event) => handleRunEvent(run, event),
      });
      if (
        controller.signal.aborted ||
        generation !== streamGenerationRef.current ||
        finishedRunRef.current === run.id
      ) {
        return;
      }
      const snapshot = await chatService.getRun(run.id);
      if (generation !== streamGenerationRef.current) return;
      setActiveRun(snapshot);
      if (TERMINAL_RUN_STATUSES.has(snapshot.status)) {
        const content =
          snapshot.status === 'failed'
            ? `⚠️ Agent run failed: ${snapshot.error || 'Unknown error'}`
            : null;
        finalizeRun(snapshot, snapshot.status, content);
      } else if (attempt < 5) {
        window.setTimeout(() => {
          if (generation === streamGenerationRef.current) {
            openRunStream(run, lastRunSeqRef.current, attempt + 1);
          }
        }, 1200);
      }
    } catch (error) {
      if (controller.signal.aborted || generation !== streamGenerationRef.current) return;
      console.error('Run event stream failed:', error);
      if (attempt < 4) {
        window.setTimeout(() => {
          if (generation === streamGenerationRef.current) {
            openRunStream(run, lastRunSeqRef.current, attempt + 1);
          }
        }, 1500);
      } else {
        finalizeRun(run, 'failed', `⚠️ Lost connection to the agent run: ${error.message}`);
      }
    }
  }, [finalizeRun, handleRunEvent, stopRunStream]);

  const restoreActiveRun = useCallback(async (conversationId) => {
    if (!conversationId || String(conversationId).startsWith('temp-')) return;
    try {
      const runs = await chatService.listRuns(conversationId, 'active');
      if (!runs.length) {
        if (activeRun && activeRun.conversation_id === conversationId) return;
        clearRunState();
        return;
      }
      const run = runs[0];
      setActiveRun({ ...run, input_tokens: 0, output_tokens: 0, cost_usd: 0 });
      setRunEvents([]);
      setPendingApproval(run.pending_approval || null);
      setDraftText('');
      setIsSending(true);
      finishedRunRef.current = null;
      lastRunSeqRef.current = 0;
      openRunStream(run, 0);
    } catch (error) {
      console.error('Could not restore active run:', error);
    }
  }, [activeRun, clearRunState, openRunStream]);

  const loadConversations = useCallback(async () => {
    try {
      const data = await chatService.getConversations();
      setConversations((previous) => {
        const previousById = new Map(previous.map((item) => [item.id, item]));
        return data.map((item) => ({
          ...item,
          messages: previousById.get(item.id)?.messages || [],
        }));
      });
      hasLoadedRef.current = true;

      const path = window.location.pathname;
      if (path.startsWith('/c/')) {
        const urlId = path.substring(3);
        if (data.some((conversation) => conversation.id === urlId)) {
          setActiveConversationId(urlId);
          return;
        }
      }
      if (data.length > 0) {
        setActiveConversationId(data[0].id);
      } else if (!activeConversationIdRef.current) {
        handleNewConversation();
      }
    } catch (error) {
      console.error('Could not load conversations:', error);
      hasLoadedRef.current = true;
      if (!activeConversationIdRef.current) handleNewConversation();
    }
  }, [handleNewConversation]);

  useEffect(() => {
    if (!initialLoadRef.current) {
      initialLoadRef.current = true;
      loadConversations();
    }
    return () => stopRunStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hasLoadedRef.current || !activeConversationId) return undefined;
    if (String(activeConversationId).startsWith('temp-')) return undefined;
    if (preventNextLoadRef.current === activeConversationId) {
      preventNextLoadRef.current = null;
      return undefined;
    }
    loadConversationDetails(activeConversationId);
    restoreActiveRun(activeConversationId);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversationId]);

  useEffect(() => {
    if (activeConversationId) {
      window.history.pushState(null, '', `/c/${activeConversationId}`);
    } else {
      window.history.pushState(null, '', '/');
    }
  }, [activeConversationId]);

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      if (path.startsWith('/c/')) {
        setActiveConversationId(path.substring(3));
      } else {
        setActiveConversationId(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // ------------------------------------------------------------------
  // Sending
  // ------------------------------------------------------------------
  const ensureRealConversation = async (conversationId, title) => {
    if (!String(conversationId).startsWith('temp-')) return conversationId;
    const created = await chatService.createConversation(title);
    setConversations((previous) =>
      previous.map((conversation) =>
        conversation.id === conversationId
          ? {
              ...conversation,
              ...created,
              messages: conversation.messages || [],
              title,
              isTemporary: false,
            }
          : conversation
      )
    );
    preventNextLoadRef.current = created.id;
    setActiveConversationId(created.id);
    return created.id;
  };

  const appendAssistantError = (conversationId, message) => {
    updateConversation(conversationId, (conversation) => ({
      ...conversation,
      messages: [
        ...(conversation.messages || []),
        {
          role: 'assistant',
          content: message,
          timestamp: new Date().toISOString(),
        },
      ],
      lastMessage: message.slice(0, 100),
    }));
  };

  const handleSendMessage = async (message) => {
    if (!message.trim() || isSending) return;
    const conversation = conversations.find((item) => item.id === activeConversationId);
    if (!conversation) return;

    const trimmed = message.trim();
    const firstMessage = !(conversation.messages || []).length;
    const title = firstMessage ? generateConversationTitle(trimmed) : conversation.title;
    let targetId = activeConversationId;
    setIsSending(true);

    try {
      targetId = await ensureRealConversation(targetId, title);
    } catch (error) {
      console.error('Could not create conversation:', error);
      setIsSending(false);
      appendAssistantError(
        activeConversationId,
        '⚠️ Could not create the conversation. Make sure the backend is running.'
      );
      return;
    }

    const userMessage = {
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };
    updateConversation(targetId, (current) => ({
      ...current,
      title,
      messages: [...(current.messages || []), userMessage],
      lastMessage: trimmed,
      timestamp: formatTime(new Date()),
      isTemporary: false,
    }));

    if (agentMode) {
      try {
        const run = await chatService.createRun(targetId, trimmed);
        setActiveRun(run);
        setRunEvents([]);
        setPendingApproval(null);
        setDraftText('');
        lastRunSeqRef.current = 0;
        finishedRunRef.current = null;
        openRunStream(run, 0);
      } catch (error) {
        console.error('Could not start agent run:', error);
        setIsSending(false);
        appendAssistantError(
          targetId,
          `⚠️ Could not start the agent run: ${error.message}`
        );
      }
      return;
    }

    // Classic chat stream.
    const controller = new AbortController();
    streamAbortRef.current = controller;
    let accumulated = '';
    const streamingMessage = {
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      isStreaming: true,
    };
    updateConversation(targetId, (current) => ({
      ...current,
      messages: [...(current.messages || []), streamingMessage],
    }));
    try {
      await chatService.sendMessageStream(
        trimmed,
        targetId,
        (chunk) => {
          accumulated += chunk;
          updateConversation(targetId, (current) => {
            const messages = [...(current.messages || [])];
            messages[messages.length - 1] = {
              ...messages[messages.length - 1],
              content: accumulated,
              isStreaming: true,
            };
            return { ...current, messages };
          });
        },
        controller.signal
      );
      updateConversation(targetId, (current) => {
        const messages = [...(current.messages || [])];
        messages[messages.length - 1] = {
          ...messages[messages.length - 1],
          content: accumulated,
          isStreaming: false,
        };
        return {
          ...current,
          messages,
          lastMessage: accumulated.slice(0, 100),
          timestamp: formatTime(new Date()),
        };
      });
      await refreshConversation(targetId);
      await refreshConversationList();
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error('Chat streaming failed:', error);
      updateConversation(targetId, (current) => ({
        ...current,
        messages: (current.messages || []).filter((item) => !item.isStreaming),
      }));
      appendAssistantError(
        targetId,
        '⚠️ Sorry, there was an error processing your request. Please make sure the backend is running.'
      );
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
      }
      setIsSending(false);
    }
  };

  // ------------------------------------------------------------------
  // Run controls
  // ------------------------------------------------------------------
  const handleCancelRun = async () => {
    if (!activeRun) return;
    try {
      await chatService.cancelRun(activeRun.id);
    } catch (error) {
      console.error('Could not cancel run:', error);
    }
  };

  const handleApproval = async (decision) => {
    if (!activeRun || !pendingApproval) return;
    try {
      const updated = await chatService.approveRun(
        activeRun.id,
        pendingApproval.id,
        decision
      );
      setActiveRun(updated);
      setPendingApproval(null);
    } catch (error) {
      console.error('Could not resolve approval:', error);
    }
  };

  const handleResumeRun = async () => {
    if (!activeRun) return;
    try {
      const updated = await chatService.resumeRun(activeRun.id);
      setActiveRun({ ...updated, input_tokens: 0, output_tokens: 0, cost_usd: 0 });
      setRunEvents([]);
      setDraftText('');
      finishedRunRef.current = null;
      lastRunSeqRef.current = 0;
      setIsSending(true);
      openRunStream(updated, 0);
    } catch (error) {
      console.error('Could not resume run:', error);
    }
  };

  const handleDismissRun = () => {
    clearRunState();
    setIsSending(false);
  };

  const handleSelectConversation = (conversationId) => {
    setActiveConversationId(conversationId);
  };

  const handleDeleteConversation = async (conversationId) => {
    const isTemp = String(conversationId).startsWith('temp-');
    try {
      if (!isTemp) {
        const runs = await chatService.listRuns(conversationId, 'active');
        await Promise.all(runs.map((run) => chatService.cancelRun(run.id).catch(() => null)));
        await chatService.deleteConversation(conversationId);
      }
      if (activeRun && activeRun.conversation_id === conversationId) {
        clearRunState();
        setIsSending(false);
      }
      setConversations((previous) =>
        previous.filter((conversation) => conversation.id !== conversationId)
      );
      if (activeConversationId === conversationId) {
        handleNewConversation();
      }
    } catch (error) {
      console.error('Could not delete conversation:', error);
    }
  };

  const activeConversation = conversations.find(
    (conversation) => conversation.id === activeConversationId
  );

  return (
    <div className="App">
      <ConversationList
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        onNewConversation={handleNewConversation}
        onDeleteConversation={handleDeleteConversation}
      />
      <ConversationDetail
        conversation={activeConversation}
        onSendMessage={handleSendMessage}
        agentMode={agentMode}
        onToggleAgentMode={() => setAgentMode((value) => !value)}
        isSending={isSending}
        activeRun={activeRun}
        runEvents={runEvents}
        pendingApproval={pendingApproval}
        draftText={draftText}
        onCancelRun={handleCancelRun}
        onApproval={handleApproval}
        onResumeRun={handleResumeRun}
        onDismissRun={handleDismissRun}
      />
    </div>
  );
}

export default App;
