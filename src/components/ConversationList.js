import React from 'react';

const ConversationList = ({ conversations, activeConversationId, onSelectConversation, onNewConversation, onDeleteConversation }) => {
  return (
    <div className="w-80 bg-sidebar border-r border-border flex flex-col h-screen overflow-hidden">
      <div className="px-6 pt-6 pb-4 border-b border-border bg-sidebar flex-shrink-0">
        <h2 className="text-sm font-semibold text-heading mb-5 tracking-tight">
          Conversations
        </h2>
        <button
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-accent text-white border border-transparent rounded-lg text-sm font-semibold cursor-pointer transition-all hover:bg-accent-hover hover:shadow-base active:scale-[0.98]"
          onClick={onNewConversation}
        >
          + New Chat
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-0 py-2 custom-scrollbar">
        {conversations.map((conversation) => (
          <div
            key={conversation.id}
            className={`flex items-center justify-between px-5 py-3 cursor-pointer border-l-3 border-transparent transition-all bg-transparent hover:bg-muted relative group ${activeConversationId === conversation.id ? 'bg-accent-bg border-l-accent' : ''}`}
            onClick={() => onSelectConversation(conversation.id)}
          >
            <div className="flex-1 min-w-0 pr-2">
              <div className="font-semibold text-sm text-heading mb-[2px] truncate tracking-tight">
                {conversation.title}
              </div>
              <div className="text-[12px] text-text-muted truncate leading-[1.4] mb-[2px]">
                {conversation.lastMessage}
              </div>
              <div className="text-[11px] text-text-caption whitespace-nowrap">
                {conversation.timestamp}
              </div>
            </div>
            <button
              className="p-1.5 text-[14px] opacity-0 transition-all bg-danger-bg text-danger rounded-sm flex items-center justify-center ml-2 group-hover:opacity-100 group-hover:bg-danger-bg group-hover:text-danger hover:bg-danger hover:text-white hover:scale-[1.05]"
              onClick={(e) => {
                e.stopPropagation();
                if (window.confirm('Are you sure you want to delete this conversation?')) {
                  onDeleteConversation(conversation.id);
                }
              }}
              title="Delete conversation"
            >
              🗑️
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ConversationList;
