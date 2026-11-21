import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import AgentRunPanel from './AgentRunPanel';

const formatTime = (dateString) => {
  if (!dateString) return '';
  const date = new Date(dateString);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const ConversationDetail = ({
  conversation,
  onSendMessage,
  agentMode,
  onToggleAgentMode,
  isSending,
  activeRun,
  runEvents,
  pendingApproval,
  draftText,
  onCancelRun,
  onApproval,
  onResumeRun,
  onDismissRun,
}) => {
  const [inputMessage, setInputMessage] = useState('');
  const [copiedCode, setCopiedCode] = useState(new Set());
  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const userScrolledRef = useRef(false);
  const lastScrollTopRef = useRef(0);
  const textareaRef = useRef(null);

  useEffect(() => {
    const handleKeyDown = (e) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInputFocused = activeTag === 'input' || activeTag === 'textarea' || document.activeElement?.isContentEditable;

      if (e.key === '/' && !isInputFocused) {
        e.preventDefault();
        textareaRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const isStreaming = conversation?.messages?.some(msg => msg.isStreaming) || false;
  const isBusy = isStreaming || isSending || Boolean(activeRun && ['queued', 'running', 'waiting_approval', 'paused'].includes(activeRun.status));

  const scrollToBottom = () => {
    if (!userScrolledRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleScroll = () => {
    const container = messagesContainerRef.current;
    if (!container) return;

    const { scrollTop, scrollHeight, clientHeight } = container;
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;

    if (scrollTop < lastScrollTopRef.current && !isAtBottom) {
      userScrolledRef.current = true;
    }

    if (isAtBottom) {
      userScrolledRef.current = false;
    }

    lastScrollTopRef.current = scrollTop;
  };

  useEffect(() => {
    scrollToBottom();
  }, [conversation?.messages, runEvents?.length, draftText]);

  useEffect(() => {
    userScrolledRef.current = false;
  }, [conversation?.id]);

  const handleSendMessage = async () => {
    if (inputMessage.trim() === '' || isBusy) return;

    const message = inputMessage.trim();
    setInputMessage('');

    try {
      await onSendMessage(message);
    } catch (error) {
      console.error('Error sending message:', error);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  if (!conversation) {
    return (
      <div className="flex-1 min-w-0 flex flex-col h-screen bg-app">
        <div className="flex-1 flex flex-col items-center justify-center px-10 text-center py-20">
          <div className="w-16 h-16 rounded-2xl bg-accent-bg text-accent flex items-center justify-center text-3xl mb-6 shadow-sm">
            💬
          </div>
          <h2 className="text-xl font-semibold text-heading mb-2 tracking-tight">
            Welcome to Kitty
          </h2>
          <p className="text-sm max-w-[340px] leading-relaxed text-text-muted mb-8">
            Select a conversation or start a new one. Agent mode can run long tasks with tools,
            approvals, and a resumable timeline.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 max-w-[460px]">
            <span className="text-[11px] font-medium text-text-caption px-3 py-1.5 rounded-[999px] border border-border bg-panel">
              Enter — send
            </span>
            <span className="text-[11px] font-medium text-text-caption px-3 py-1.5 rounded-[999px] border border-border bg-panel">
              Shift + Enter — new line
            </span>
            <span className="text-[11px] font-medium text-text-caption px-3 py-1.5 rounded-[999px] border border-border bg-panel">
              / — focus input
            </span>
            <span className="text-[11px] font-medium text-text-caption px-3 py-1.5 rounded-[999px] border border-border bg-panel">
              🤖 Agent — tools & approvals
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-w-0 flex flex-col h-screen bg-app overflow-hidden">
      <div className="border-b border-border bg-panel flex-shrink-0">
        <div className="w-full max-w-4xl mx-auto px-6 py-4">
          <h3 className="text-sm font-semibold text-heading tracking-tight">
            {conversation.title}
          </h3>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6 custom-scrollbar flex flex-col gap-6" ref={messagesContainerRef} onScroll={handleScroll}>
        {conversation.messages.map((message, index) => (
          <div key={index} className={`w-full max-w-4xl mx-auto flex items-start gap-3 animate-fade-in ${message.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm flex-shrink-0 ${
              message.role === 'user' ? 'bg-accent-bg text-accent' : 'bg-muted text-text-caption'
            }`}>
              {message.role === 'user' ? '👤' : '🤖'}
            </div>
            <div className={`flex-1 min-w-0 flex flex-col ${message.role === 'user' ? 'items-end' : ''}`}>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="text-xs font-semibold text-heading tracking-tight">
                  {message.role === 'user' ? 'You' : 'Assistant'}
                </span>
                <span className="text-[11px] text-text-caption tabular-nums">
                  {formatTime(message.timestamp)}
                </span>
              </div>
              <div className="text-sm leading-relaxed break-words">
                {message.role === 'assistant' ? (
                    <div className="bg-panel p-4 rounded-lg border border-border shadow-sm inline-block w-full markdown-content">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        code: ({ node, inline, className, children, ...props }) => {
                          const match = /language-(\w+)/.exec(className || '');
                          const language = match ? match[1] : '';
                          const codeString = String(children).replace(/\n$/, '');
                          const isCopied = copiedCode.has(codeString);

                          const handleCopy = () => {
                            navigator.clipboard.writeText(codeString);
                            setCopiedCode((prev) => {
                              const next = new Set(prev);
                              next.add(codeString);
                              return next;
                            });
                            setTimeout(() => {
                              setCopiedCode((prev) => {
                                const next = new Set(prev);
                                next.delete(codeString);
                                return next;
                              });
                            }, 1500);
                          };

                          return !inline ? (
                            <div className="group relative -mx-4 mb-3 rounded-lg overflow-hidden shadow-base code-block-wrapper" key={codeString}>
                              <div className="code-actions absolute top-2.5 right-3 flex gap-1.5 z-10 opacity-0 transition-opacity group-hover:opacity-100">
                                <button
                                  className={`w-7 h-7 rounded-sm border border-white/10 bg-black/40 text-text-muted text-[11px] flex items-center justify-center cursor-pointer transition-all backdrop-blur-sm hover:bg-black/60 hover:text-white hover:border-white/20 ${isCopied ? 'bg-accent/10 text-accent border-accent/20' : ''}`}
                                  onClick={handleCopy}
                                  title="Copy code"
                                >
                                  {isCopied ? '✓' : '📋'}
                                </button>
                              </div>
                              {language && (
                                <div className="absolute inset-x-0 top-0 px-4 py-2 bg-black/60 text-text-caption text-[11px] font-semibold uppercase tracking-wider border-b border-white/5 z-20 font-mono select-none pointer-events-none">
                                  {language}
                                </div>
                              )}
                              <SyntaxHighlighter
                                style={vscDarkPlus}
                                language={language || 'text'}
                                PreTag="div"
                                className="code-block"
                                showLineNumbers={codeString.split('\n').length > 5}
                                wrapLines={true}
                                customStyle={{
                                  margin: 0,
                                  padding: '48px 16px 16px 16px',
                                  background: '#0f172a',
                                  fontSize: '13px',
                                }}
                                codeTagProps={{
                                  style: {
                                    fontFamily: '"Consolas", "Monaco", "Courier New", monospace',
                                  }
                                }}
                                {...props}
                              >
                                {codeString}
                              </SyntaxHighlighter>
                            </div>
                          ) : (
                            <code className="inline-code" {...props}>
                              {children}
                            </code>
                          );
                        },
                        a: ({ node, children, href, ...props }) => (
                          <a href={href} target="_blank" rel="noopener noreferrer" {...props} className="text-accent hover:text-accent-hover hover:underline decoration-accent/40 hover:decoration-accent transition-colors">
                            {children}
                          </a>
                        ),
                      }}
                    >
                      {message.content}
                    </ReactMarkdown>
                    {message.isStreaming && (
                      <span className="ml-1 inline-block animate-blink text-accent font-semibold text-sm">
                        ▋
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="whitespace-pre-wrap break-words bg-accent text-white px-3.5 py-2.5 rounded-xl rounded-br-md shadow-sm inline-block max-w-full">
                    {message.content}
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
        <AgentRunPanel
          run={activeRun}
          events={runEvents}
          draftText={draftText}
          pendingApproval={pendingApproval}
          onCancel={onCancelRun}
          onApproval={onApproval}
          onResume={onResumeRun}
          onDismiss={onDismissRun}
        />
        <div ref={messagesEndRef} />
      </div>

      <div className="border-t border-border bg-panel flex-shrink-0">
        <div className="w-full max-w-4xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={onToggleAgentMode}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-[999px] border text-[11px] font-semibold transition-all ${
                agentMode
                  ? 'bg-accent-bg border-accent/30 text-accent'
                  : 'bg-panel border-border text-text-muted hover:text-heading'
              }`}
              title="Agent mode can use tools, ask for approval, and run long tasks in the background."
            >
              <span>🤖</span>
              Agent mode
              <span className={`w-7 h-4 rounded-[999px] p-0.5 transition-colors ${agentMode ? 'bg-accent' : 'bg-border'}`}>
                <span className={`block w-3 h-3 rounded-[999px] bg-white transition-transform ${agentMode ? 'translate-x-3' : 'translate-x-0'}`} />
              </span>
            </button>
            <span className="text-[11px] text-text-caption">
              {agentMode
                ? 'Tools, approvals, resumable background runs'
                : 'Fast chat only'}
            </span>
          </div>
          <div className="flex items-end gap-2.5">
            <div className="relative flex-1">
              <textarea
                ref={textareaRef}
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder={agentMode
                  ? 'Give Kitty a task... (Enter to send, Shift+Enter for newline)'
                  : 'Type your message... (Enter to send, Shift+Enter for newline) - Press \'/\' to focus'}
                rows="3"
                disabled={isBusy}
                className="w-full px-4 py-3 border border-border rounded-xl text-sm font-sans resize-none outline-none transition-all max-h-[120px] min-h-[48px] leading-relaxed text-body bg-white placeholder:text-text-caption focus:border-accent focus:ring-1 focus:ring-accent/20 disabled:bg-muted disabled:opacity-70 disabled:cursor-not-allowed"
              />
            </div>
            <button
              onClick={handleSendMessage}
              disabled={inputMessage.trim() === '' || isBusy}
              className={`flex items-center justify-center px-5 py-0 rounded-xl text-sm font-semibold text-white transition-all h-11 min-w-[48px] whitespace-nowrap ${inputMessage.trim() === '' || isBusy ? 'bg-text-caption cursor-not-allowed opacity-60' : 'bg-accent hover:bg-accent-hover hover:shadow-base active:translate-y-0'}`}
            >
              {isBusy ? '...' : '➤'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ConversationDetail;
