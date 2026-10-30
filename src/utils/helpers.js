// Utility functions for the application

/**
 * Format a timestamp to a readable time string
 * @param {Date|string} timestamp - The timestamp to format
 * @returns {string} - Formatted time string
 */
export const formatTime = (timestamp) => {
  if (!timestamp) return 'Just now';
  
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  
  return date.toLocaleDateString();
};

/**
 * Truncate a string to a maximum length
 * @param {string} str - The string to truncate
 * @param {number} maxLength - Maximum length
 * @returns {string} - Truncated string
 */
export const truncate = (str, maxLength = 50) => {
  if (!str) return '';
  if (str.length <= maxLength) return str;
  return str.substring(0, maxLength) + '...';
};

/**
 * Generate a unique ID
 * @returns {string} - Unique ID
 */
export const generateId = () => {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
};

/**
 * Get the first line of a message for preview
 * @param {string} message - The message
 * @returns {string} - First line of the message
 */
export const getMessagePreview = (message) => {
  if (!message) return 'No messages yet';
  const firstLine = message.split('\n')[0];
  return truncate(firstLine, 60);
};

/**
 * Validate message content
 * @param {string} message - The message to validate
 * @param {number} maxLength - Maximum allowed length
 * @returns {object} - Validation result
 */
export const validateMessage = (message, maxLength = 4000) => {
  if (!message || message.trim() === '') {
    return { valid: false, error: 'Message cannot be empty' };
  }
  if (message.length > maxLength) {
    return { valid: false, error: `Message exceeds maximum length of ${maxLength} characters` };
  }
  return { valid: true };
};

/**
 * Generate a conversation title from the first message
 * @param {string} message - The first message
 * @returns {string} - Generated title
 */
export const generateConversationTitle = (message) => {
  if (!message) return 'New Conversation';
  const cleanMessage = message.trim().split('\n')[0];
  return truncate(cleanMessage, 50);
};
