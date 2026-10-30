import React, { useState, useEffect, useRef } from 'react';
import './App.css';
import './styles/output.css';
import ConversationList from './components/ConversationList';
import ConversationDetail from './components/ConversationDetail';
import chatService from './services/chatService';
import { formatTime, generateConversationTitle } from './utils/helpers';

function App() {
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const abortControllerRef = useRef(null);
  const accumulatedResponseRef = useRef('');
  const preventNextLoadRef = useRef(null);

  // Load conversations on mount
  useEffect(() => {
    loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load conversation details when active conversation changes
  useEffect(() => {
    if (activeConversationId && !String(activeConversationId).startsWith('temp-')) {
      if (preventNextLoadRef.current === activeConversationId) {
        preventNextLoadRef.current = null; // Reset flag
        return;
      }
      loadConversationDetails(activeConversationId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversationId]);

  // Update URL path when active conversation changes
  useEffect(() => {
    if (activeConversationId) {
      window.history.pushState(null, '', `/c/${activeConversationId}`);
    } else {
      window.history.pushState(null, '', '/');
    }
  }, [activeConversationId]);

  // Handle browser back/forward navigation (popstate)
  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      if (path.startsWith('/c/')) {
        const id = path.substring(3);
        setActiveConversationId(id);
      } else {
        setActiveConversationId(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Automatically create a new conversation if list is empty
  useEffect(() => {
    if (conversations.length === 0) {
      handleNewConversation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations.length]);

  const loadConversations = async () => {
    try {
      const data = await chatService.getConversations();
      setConversations(data);
      
      const path = window.location.pathname;
      if (path.startsWith('/c/')) {
        const urlId = path.substring(3);
        const exists = data.some(c => c.id === urlId);
        if (exists) {
          setActiveConversationId(urlId);
          return;
        } else if (urlId.startsWith('temp-')) {
          handleNewConversation();
          return;
        }
      }

      if (data.length > 0) {
        setActiveConversationId(data[0].id);
      } else {
        handleNewConversation();
      }
    } catch (error) {
      console.error('Error loading conversations:', error);
      setConversations([]);
    }
  };

  const loadConversationDetails = async (conversationId) => {
    try {
      const conversationData = await chatService.getConversation(conversationId);
      
      // Update the conversation in the list with full message data
      setConversations(prevConversations =>
        prevConversations.map(conv =>
          conv.id === conversationId
            ? { ...conv, messages: conversationData.messages }
            : conv
        )
      );
    } catch (error) {
      console.error('Error loading conversation details:', error);
    }
  };

  const handleSelectConversation = (conversationId) => {
    setActiveConversationId(conversationId);
  };

  const handleNewConversation = () => {
    const tempId = `temp-${Date.now()}`;
    const newConversation = {
      id: tempId,
      title: 'New Chat',
      lastMessage: 'Start a new conversation...',
      timestamp: formatTime(new Date()),
      messages: [],
      isTemporary: true
    };
    setConversations(prev => [newConversation, ...prev]);
    setActiveConversationId(tempId);
  };

  const handleSendMessage = async (message) => {
    // Abort any ongoing stream
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    
    const activeConversation = conversations.find(c => c.id === activeConversationId);
    if (!activeConversation) return;

    // Add user message immediately (optimistic update)
    const userMessage = {
      role: 'user',
      content: message,
      timestamp: new Date().toISOString()
    };

    const updatedMessages = [...(activeConversation.messages || []), userMessage];

    // Update title if it's the first message
    let newTitle = activeConversation.title;
    if (!activeConversation.messages || activeConversation.messages.length === 0) {
      newTitle = generateConversationTitle(message);
    }

    // Add empty assistant message for streaming
    const streamingMessage = {
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      isStreaming: true
    };

    // If it's a temporary conversation, we create it in the backend first
    let targetConversationId = activeConversationId;
    const isTemp = String(activeConversationId).startsWith('temp-');
    
    if (isTemp) {
      try {
        const backendConv = await chatService.createConversation(newTitle);
        targetConversationId = backendConv.id;
      } catch (err) {
        console.error('Failed to create conversation in backend:', err);
        setConversations(prevConversations =>
          prevConversations.map(c =>
            c.id === activeConversationId
              ? {
                  ...c,
                  messages: [
                    ...updatedMessages,
                    {
                      role: 'assistant',
                      content: '⚠️ Failed to create conversation in backend. Please ensure backend is running.',
                      timestamp: new Date().toISOString()
                    }
                  ],
                  lastMessage: 'Error occurred'
                }
              : c
          )
        );
        return;
      }
    }

    // Update conversation in the list atomically
    setConversations(prevConversations =>
      prevConversations.map(c =>
        c.id === activeConversationId
          ? {
              ...c,
              id: targetConversationId,
              title: newTitle,
              messages: [...updatedMessages, streamingMessage],
              lastMessage: message,
              timestamp: formatTime(new Date()),
              isTemporary: false
            }
          : c
      )
    );

    if (isTemp) {
      preventNextLoadRef.current = targetConversationId;
      setActiveConversationId(targetConversationId);
    }

    accumulatedResponseRef.current = '';

    // Create new abort controller for this stream
    abortControllerRef.current = new AbortController();

    try {
      // Stream the response
      const fullResponse = await chatService.sendMessageStream(
        message,
        targetConversationId,
        (chunk) => {
          // Accumulate response
          accumulatedResponseRef.current += chunk;
          const currentResponse = accumulatedResponseRef.current;
          
          // Use functional update to avoid stale closure
          setConversations(prevConversations =>
            prevConversations.map(c => {
              if (c.id === targetConversationId) {
                const messages = [...c.messages];
                const lastMessageIndex = messages.length - 1;
                // Update the last message if it's the assistant's streaming message
                if (lastMessageIndex >= 0 && messages[lastMessageIndex].role === 'assistant') {
                  messages[lastMessageIndex] = {
                    ...messages[lastMessageIndex],
                    content: currentResponse,
                    timestamp: new Date().toISOString(),
                    isStreaming: true
                  };
                }
                return { ...c, messages };
              }
              return c;
            })
          );
        },
        abortControllerRef.current.signal
      );

      console.log('Streaming complete, updating state...');
      
      // Mark streaming as complete - use returned value or accumulated value
      const finalResponse = fullResponse || accumulatedResponseRef.current;
      
      if (finalResponse) {
        // Force a clean state update by using a new timestamp
        const completionTimestamp = new Date().toISOString();
        
        setConversations(prevConversations => {
          const updated = prevConversations.map(c => {
            if (c.id === targetConversationId) {
              const messages = [...c.messages];
              const lastMessageIndex = messages.length - 1;
              if (lastMessageIndex >= 0 && messages[lastMessageIndex].role === 'assistant') {
                messages[lastMessageIndex] = {
                  ...messages[lastMessageIndex],
                  content: finalResponse,
                  timestamp: completionTimestamp,
                  isStreaming: false  // Explicitly set to false
                };
              }
              return {
                ...c,
                title: newTitle,
                messages,
                lastMessage: finalResponse.substring(0, 50) + (finalResponse.length > 50 ? '...' : ''),
                timestamp: formatTime(new Date())
              };
            }
            return c;
          });
          return updated;
        });
      }
      
      // Clear refs
      accumulatedResponseRef.current = '';
      abortControllerRef.current = null;
      
      console.log('State update complete, input should be enabled');
      
    } catch (error) {
      console.error('Error sending message:', error);

      // Remove the incomplete streaming message and add error message
      setConversations(prevConversations =>
        prevConversations.map(c => {
          if (c.id === targetConversationId) {
            // Remove streaming message
            const messages = [...updatedMessages];
            
            // Add error message
            const errorMessage = {
              role: 'assistant',
              content: error.message === 'Stream cancelled' 
                ? '⚠️ Message cancelled' 
                : '⚠️ Sorry, there was an error processing your request. Please make sure the backend server is running at http://localhost:8000',
              timestamp: new Date().toISOString(),
              isStreaming: false  // Ensure this is false
            };
            
            messages.push(errorMessage);
            
            return {
              ...c,
              messages,
              lastMessage: 'Error occurred',
              timestamp: formatTime(new Date())
            };
          }
          return c;
        })
      );
      
      // Clear refs
      accumulatedResponseRef.current = '';
      abortControllerRef.current = null;
    } finally {
      // Safeguard: ensure streaming is always marked as complete
      setTimeout(() => {
        setConversations(prevConversations =>
          prevConversations.map(c => {
            if (c.id === targetConversationId) {
              const messages = c.messages.map(msg => 
                msg.isStreaming ? { ...msg, isStreaming: false } : msg
              );
              return { ...c, messages };
            }
            return c;
          })
        );
      }, 100);
    }
  };

  const handleDeleteConversation = async (conversationId) => {
    const isTemp = String(conversationId).startsWith('temp-');
    try {
      if (!isTemp) {
        await chatService.deleteConversation(conversationId);
      }
      setConversations(prevConversations => {
        const updated = prevConversations.filter(c => c.id !== conversationId);
        return updated;
      });

      // If we deleted the active conversation, start a new empty one
      if (activeConversationId === conversationId) {
        handleNewConversation();
      }
    } catch (error) {
      console.error('Error deleting conversation:', error);
    }
  };

  const activeConversation = conversations.find(c => c.id === activeConversationId);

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
      />
    </div>
  );
}

export default App;
