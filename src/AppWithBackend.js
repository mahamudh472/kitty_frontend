import React, { useState } from 'react';
import './App.css';
import ConversationList from './components/ConversationList';
import ConversationDetail from './components/ConversationDetail';
import chatService from './services/chatService';
import { generateId, formatTime, generateConversationTitle } from './utils/helpers';

function App() {
  const [conversations, setConversations] = useState([
    {
      id: 1,
      title: 'Welcome Chat',
      lastMessage: 'Hello! How can I help you today?',
      timestamp: 'Just now',
      messages: [
        {
          role: 'assistant',
          content: 'Hello! How can I help you today?'
        }
      ]
    }
  ]);
  const [activeConversationId, setActiveConversationId] = useState(1);
  const [useBackend, setUseBackend] = useState(false); // Toggle for API integration

  const handleSelectConversation = (conversationId) => {
    setActiveConversationId(conversationId);
  };

  const handleNewConversation = () => {
    const newId = Date.now();
    const newConversation = {
      id: newId,
      title: `New Chat`,
      lastMessage: 'Start a new conversation...',
      timestamp: 'Just now',
      messages: []
    };
    setConversations([newConversation, ...conversations]);
    setActiveConversationId(newId);
  };

  const handleSendMessage = async (message) => {
    const activeConversation = conversations.find(c => c.id === activeConversationId);
    if (!activeConversation) return;

    // Add user message
    const userMessage = {
      role: 'user',
      content: message
    };

    const updatedMessages = [...activeConversation.messages, userMessage];

    // Update title if it's the first message
    let newTitle = activeConversation.title;
    if (activeConversation.messages.length === 0) {
      newTitle = generateConversationTitle(message);
    }

    // Update conversation with user message
    setConversations(prevConversations => 
      prevConversations.map(c => 
        c.id === activeConversationId 
          ? { 
              ...c,
              title: newTitle,
              messages: updatedMessages,
              lastMessage: message,
              timestamp: formatTime(new Date())
            }
          : c
      )
    );

    try {
      if (useBackend) {
        // Use actual backend API
        const response = await chatService.sendMessage(message, activeConversationId);
        
        const assistantMessage = {
          role: 'assistant',
          content: response.response || response.message
        };

        setConversations(prevConversations => 
          prevConversations.map(c => 
            c.id === activeConversationId 
              ? { 
                  ...c,
                  messages: [...updatedMessages, assistantMessage],
                  lastMessage: assistantMessage.content.substring(0, 50) + '...',
                  timestamp: formatTime(new Date())
                }
              : c
          )
        );
      } else {
        // Simulate API call with mock response
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        const assistantMessage = {
          role: 'assistant',
          content: `This is a simulated response to: "${message}"\n\nTo enable real backend integration:\n1. Set up your FastAPI backend with /api/chat endpoint\n2. Update the REACT_APP_API_URL in .env file\n3. Toggle useBackend to true in App.js\n\nThe frontend is ready to connect to your LLM backend!`
        };

        setConversations(prevConversations => 
          prevConversations.map(c => 
            c.id === activeConversationId 
              ? { 
                  ...c,
                  messages: [...updatedMessages, assistantMessage],
                  lastMessage: assistantMessage.content.substring(0, 50) + '...',
                  timestamp: formatTime(new Date())
                }
              : c
          )
        );
      }
    } catch (error) {
      console.error('Error sending message:', error);
      
      // Add error message
      const errorMessage = {
        role: 'assistant',
        content: '⚠️ Sorry, there was an error processing your request. Please check your backend connection and try again.'
      };

      setConversations(prevConversations => 
        prevConversations.map(c => 
          c.id === activeConversationId 
            ? { 
                ...c,
                messages: [...updatedMessages, errorMessage],
                lastMessage: 'Error occurred',
                timestamp: formatTime(new Date())
              }
            : c
        )
      );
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
      />
      <ConversationDetail
        conversation={activeConversation}
        onSendMessage={handleSendMessage}
      />
    </div>
  );
}

export default App;
