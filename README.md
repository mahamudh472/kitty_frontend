# 🎨 React LLM Chat Interface

A modern, responsive React-based chat application designed to interact with the LLM backend. The interface is inspired by ChatGPT, featuring smooth transitions, real-time message streaming, and full markdown rendering.

---

## 🏗️ Architecture & Component Design

The frontend is structured to maintain a clean separation of concerns, separating visual presentation, state management, and service calls:

```
                      +-----------------------------+
                      |           App.js            |
                      |      (State & API Sync)     |
                      +------+---------------+------+
                             |               |
             +---------------+               +---------------+
             v                               v
+------------------------+      +------------------------+
|    ConversationList    |      |   ConversationDetail   |
|   (Sidebar & Chats)    |      | (Message Thread & Inp) |
+------------------------+      +------------------------+
```

### 1. Root State Container (`src/App.js`)
- Manages the primary states: `conversations` array and the `activeConversationId`.
- Orchestrates asynchronous API syncs (fetching chats, starting new conversations, and deleting chats).
- Controls AbortController references to safely terminate streaming connections when a user changes conversations or sends a new prompt mid-generation.

### 2. Sidebar Navigation (`src/components/ConversationList.js`)
- Displays conversation items sorted by most recent activity.
- Handles highlighting of active conversations.
- Displays truncated previews of the last message and dynamically formatted time indicators.
- Emits action callbacks for selecting and creating conversations.

### 3. Chat Thread & Input (`src/components/ConversationDetail.js`)
- Visualizes the message history bubble list (different background colors for user vs. assistant).
- Implements auto-scrolling to keep the latest generated text in view using `React.useRef`.
- Integrates the rich text Markdown rendering layer.
- Handles standard keyboard inputs (e.g., `Enter` to send, `Shift + Enter` for new lines).

### 4. Service Layer (`src/services/chatService.js`)
- Exposes clean wrapper functions for all backend endpoints.
- Implements **Server-Sent Events (SSE) streaming** via `sendMessageStream`. It uses the `fetch` API and a `ReadableStream` reader to decode the incoming raw text stream chunk-by-chunk and triggers a callback on each update to provide a smooth, incremental typing effect in the UI.

---

## 📝 Markdown & Syntax Highlighting

To display AI responses professionally, the frontend supports rich formatting:
- **Core Parser**: `react-markdown` parses the raw assistant responses.
- **GFM Extension**: `remark-gfm` adds support for GitHub Flavored Markdown features (e.g., tables, task lists, strikethroughs).
- **Syntax Highlighter**: `react-syntax-highlighter` (using the VS Code Dark Plus theme) highlights code snippets with appropriate line numbering and programming language labels.

---

## 📁 File Structure

```
src/
├── components/
│   ├── ConversationDetail.css  # Styles for message bubbles, input area, and typing indicators
│   ├── ConversationDetail.js   # Chat window logic and markdown/code highlighting
│   ├── ConversationList.css    # Sidebar styles
│   └── ConversationList.js     # Sidebar list logic
├── services/
│   └── chatService.js          # SSE Streaming client and HTTP API fetch service
├── utils/
│   └── helpers.js              # Time formatting, ID generators, and preview helpers
├── App.css                     # Global variables and flex layout structure
├── App.js                      # Primary application controller and state container
├── config.js                   # Application-wide configuration parameters
└── index.js                    # React entry point
```

---

## ⚙️ Configuration & Run Guide

### Environment Variables
Configure the backend connection url using a `.env` file in the frontend root:

```env
REACT_APP_API_URL=http://localhost:8000
```

### Installation & Run

1. Navigate to the React app folder:
   ```bash
   cd /home/mahmud/Projects/kitty/frontend/llm-chat-interface
   ```
2. Install npm packages:
   ```bash
   npm install
   ```
3. Start the local development server:
   ```bash
   npm start
   ```

The application will run locally at **`http://localhost:3000`**.
