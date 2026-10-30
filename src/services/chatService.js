// API service for communicating with the FastAPI backend

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';

class ChatService {
  /**
   * Send a message to the LLM backend with streaming
   * @param {string} message - The user's message
   * @param {string} conversationId - The conversation ID
   * @param {function} onChunk - Callback for each chunk received
   * @param {AbortSignal} signal - Optional abort signal for cancellation
   * @returns {Promise<string>} - The complete response
   */
  async sendMessageStream(message, conversationId, onChunk, signal = null) {
    const controller = signal ? null : new AbortController();
    const abortSignal = signal || controller.signal;
    
    try {
      const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: message,
          conversation_id: conversationId
        }),
        signal: abortSignal
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let fullResponse = '';
      let buffer = ''; // Buffer for incomplete SSE messages

      try {
        while (true) {
          const { done, value } = await reader.read();
          
          if (done) break;

          // Decode the chunk and add to buffer
          buffer += decoder.decode(value, { stream: true });
          
          // Split into lines (matching both \r\n and \n)
          const lines = buffer.split(/\r?\n/);
          
          // Keep the last line in the buffer because it might be incomplete
          buffer = lines.pop() || '';
          
          // Process complete lines
          for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine) continue; // Skip empty lines
            
            if (trimmedLine.startsWith('data: ')) {
              try {
                const jsonStr = trimmedLine.slice(6).trim();
                const data = JSON.parse(jsonStr);
                
                if (data.error) {
                  throw new Error(data.error);
                }
                
                if (data.chunk !== undefined && data.chunk !== null && !data.done) {
                  fullResponse += data.chunk;
                  if (onChunk) {
                    onChunk(data.chunk);
                    // Introduce a small delay to allow React to render this chunk and create a smooth typewriter effect
                    await new Promise(resolve => setTimeout(resolve, 25));
                  }
                }
                
                if (data.done) {
                  console.log('Stream done signal received, returning response');
                  return fullResponse;
                }
              } catch (e) {
                console.error('Error parsing SSE data:', e, line);
              }
            }
          }
        }
        
        // Process any remaining buffer
        if (buffer.trim()) {
          const trimmedLine = buffer.trim();
          if (trimmedLine.startsWith('data: ')) {
            try {
              const jsonStr = trimmedLine.slice(6).trim();
              const data = JSON.parse(jsonStr);
              if (data.chunk !== undefined && data.chunk !== null && !data.done) {
                fullResponse += data.chunk;
                if (onChunk) {
                  onChunk(data.chunk);
                  await new Promise(resolve => setTimeout(resolve, 25));
                }
              }
              if (data.done) {
                console.log('Stream done signal in final buffer');
                return fullResponse;
              }
            } catch (e) {
              console.error('Error parsing final buffer:', e);
            }
          }
        }

        console.log('Stream ended naturally, returning response');
        return fullResponse;
      } finally {
        // Always release the reader lock
        reader.releaseLock();
      }
    } catch (error) {
      if (error.name === 'AbortError') {
        console.log('Stream aborted');
        throw new Error('Stream cancelled');
      }
      console.error('Error streaming message:', error);
      throw error;
    }
  }

  /**
   * Send a message to the LLM backend (non-streaming fallback)
   * @param {string} message - The user's message
   * @param {string} conversationId - The conversation ID
   * @returns {Promise<object>} - The response from the backend
   */
  async sendMessage(message, conversationId) {
    try {
      const response = await fetch(`${API_BASE_URL}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: message,
          conversation_id: conversationId
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error sending message:', error);
      throw error;
    }
  }

  /**
   * Get all conversations
   * @returns {Promise<Array>} - List of conversations
   */
  async getConversations() {
    try {
      const response = await fetch(`${API_BASE_URL}/api/conversations`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error fetching conversations:', error);
      throw error;
    }
  }

  /**
   * Get a specific conversation with messages
   * @param {string} conversationId - The conversation ID
   * @returns {Promise<object>} - The conversation with messages
   */
  async getConversation(conversationId) {
    try {
      const response = await fetch(`${API_BASE_URL}/api/conversations/${conversationId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error fetching conversation:', error);
      throw error;
    }
  }

  /**
   * Create a new conversation
   * @param {string} title - The conversation title
   * @returns {Promise<object>} - The new conversation
   */
  async createConversation(title) {
    try {
      const response = await fetch(`${API_BASE_URL}/api/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: title
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error creating conversation:', error);
      throw error;
    }
  }

  /**
   * Delete a conversation
   * @param {string} conversationId - The conversation ID
   * @returns {Promise<object>} - Success response
   */
  async deleteConversation(conversationId) {
    try {
      const response = await fetch(`${API_BASE_URL}/api/conversations/${conversationId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error deleting conversation:', error);
      throw error;
    }
  }
}

export default new ChatService();
