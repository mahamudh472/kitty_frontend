# 🎨 Kitty Frontend: Chat + Agent Timeline

React interface for Project Kitty. It supports both short chat turns and durable, long-running agent runs.

---

## ✨ Features

- ChatGPT-like conversation sidebar and message thread.
- Markdown + GFM rendering with syntax highlighting and copy buttons.
- **Agent mode** toggle (default on):
  - Creates a durable run on the backend.
  - Streams progress over resumable SSE.
  - Shows a live timeline of tool calls and results.
  - Shows an approval card for file writes and shell commands.
  - Supports cancel, resume, and dismiss.
- Classic streaming chat mode for quick conversational turns.
- Reconnects to active runs after page reloads or network drops.

---

## 🏗️ Components

```
src/
├── App.js                          # State, conversations, run subscriptions
├── components/
│   ├── ConversationList.js         # Sidebar
│   ├── ConversationDetail.js       # Messages, composer, agent toggle
│   └── AgentRunPanel.js            # Run status, timeline, approvals
├── services/
│   └── chatService.js              # HTTP + resumable SSE client
├── utils/helpers.js
├── config.js
└── index.js
```

### `App.js`

- Loads conversations and the active conversation's messages.
- Creates a temporary conversation locally, then persists it on first send.
- In agent mode, calls `POST /api/runs` and subscribes to `/api/runs/{id}/events`.
- Restores active runs when switching conversations or reloading.
- Handles `assistant.delta`, `tool.call`, `tool.result`, `approval.required`, `usage.updated`, and terminal events.

### `AgentRunPanel.js`

Builds a timeline from the run event log:

- Tool calls with risk badges and arguments.
- Tool results with success/failure summaries.
- Hidden assistant "thoughts".
- Memory saves.
- Pending approval with Approve/Deny buttons.
- Streaming draft text with a cursor.

---

## 🔌 API Usage

The frontend talks to the FastAPI backend at `REACT_APP_API_URL` (default `http://localhost:8000`).

Main calls:

```
POST /api/conversations
GET  /api/conversations
GET  /api/conversations/{id}
POST /api/chat/stream          # classic chat
POST /api/runs                 # agent run
GET  /api/runs/{id}
GET  /api/runs/{id}/events     # SSE with replay + live updates
POST /api/runs/{id}/cancel
POST /api/runs/{id}/approve
POST /api/runs/{id}/resume
```

The SSE client parses `id:`, `event:`, and `data:` lines and reconnects using `after=<last_seq>`.

---

## ⚙️ Configuration

Create `.env` in this repository:

```env
REACT_APP_API_URL=http://localhost:8000
# Optional, only if the backend sets API_AUTH_TOKEN
# REACT_APP_API_TOKEN=change-me
```

---

## ▶️ Run

```bash
npm install
npm start
```

The app opens at <http://localhost:3000>.

Production build:

```bash
npm run build
```

---

## 🧪 Tests

```bash
CI=true npm test -- --watchAll=false
```

The test suite includes a smoke test for the agent run panel.
