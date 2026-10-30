// Configuration file for the application

export const config = {
  apiUrl: process.env.REACT_APP_API_URL || 'http://localhost:8000',
  apiTimeout: 30000, // 30 seconds
  maxMessageLength: 4000,
  conversationTitleMaxLength: 50,
};

export default config;
