// API service for communicating with the FastAPI backend.

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';
const API_TOKEN = process.env.REACT_APP_API_TOKEN || '';

const TERMINAL_EVENTS = new Set(['run.completed', 'run.failed', 'run.cancelled']);

const authHeaders = () => {
  const headers = { 'Content-Type': 'application/json' };
  if (API_TOKEN) {
    headers.Authorization = `Bearer ${API_TOKEN}`;
  }
  return headers;
};

const parseSseBlock = (block) => {
  const lines = block.split('\n');
  let id = null;
  let eventName = null;
  const dataLines = [];
  for (const rawLine of lines) {
    const line = rawLine.replace(/\r$/, '');
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('id:')) {
      id = line.slice(3).trim();
    } else if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).replace(/^ /, ''));
    }
  }
  if (!dataLines.length) return null;
  const raw = dataLines.join('\n');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    console.error('Could not parse SSE payload:', raw);
    return null;
  }
  return {
    ...parsed,
    seq: parsed.seq ?? (id ? Number(id) : undefined),
    type: parsed.type || eventName,
  };
};

class ChatService {
  async request(path, options = {}) {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: { ...authHeaders(), ...(options.headers || {}) },
    });
    if (!response.ok) {
      let detail = `HTTP error ${response.status}`;
      try {
        const body = await response.json();
        detail = body.detail || detail;
      } catch (error) {
        // ignore non-JSON errors
      }
      throw new Error(detail);
    }
    if (response.status === 204) return null;
    return response.json();
  }

  // ------------------------------------------------------------------
  // Conversations
  // ------------------------------------------------------------------
  async getConversations() {
    return this.request('/api/conversations');
  }

  async getConversation(conversationId) {
    return this.request(`/api/conversations/${conversationId}`);
  }

  async createConversation(title) {
    return this.request('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ title }),
    });
  }

  async deleteConversation(conversationId) {
    return this.request(`/api/conversations/${conversationId}`, { method: 'DELETE' });
  }

  // ------------------------------------------------------------------
  // Agent runs
  // ------------------------------------------------------------------
  async createRun(conversationId, goal, options = {}) {
    return this.request('/api/runs', {
      method: 'POST',
      body: JSON.stringify({
        conversation_id: conversationId,
        goal,
        mode: 'agent',
        model: options.model,
        budget: options.budget,
      }),
    });
  }

  async getRun(runId) {
    return this.request(`/api/runs/${runId}`);
  }

  async listRuns(conversationId, status) {
    const params = new URLSearchParams();
    if (conversationId) params.set('conversation_id', conversationId);
    if (status) params.set('status', status);
    return this.request(`/api/runs?${params.toString()}`);
  }

  async cancelRun(runId) {
    return this.request(`/api/runs/${runId}/cancel`, { method: 'POST' });
  }

  async approveRun(runId, approvalId, decision, note = null) {
    return this.request(`/api/runs/${runId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ approval_id: approvalId, decision, note }),
    });
  }

  async resumeRun(runId) {
    return this.request(`/api/runs/${runId}/resume`, { method: 'POST' });
  }

  async downloadArtifact(artifactId, filename = 'artifact.txt') {
    const response = await fetch(`${API_BASE_URL}/api/runs/artifacts/${artifactId}`, {
      headers: API_TOKEN ? { Authorization: `Bearer ${API_TOKEN}` } : {},
    });
    if (!response.ok) {
      throw new Error(`Could not download artifact (HTTP ${response.status})`);
    }
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.URL.revokeObjectURL(url);
  }

  /**
   * Subscribe to a run's resumable SSE event stream.
   * Returns a promise that resolves when the run reaches a terminal event or
   * the stream is aborted.
   */
  async subscribeToRun(runId, { after = 0, onEvent, signal } = {}) {
    const response = await fetch(
      `${API_BASE_URL}/api/runs/${runId}/events?after=${after}`,
      {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          ...(API_TOKEN ? { Authorization: `Bearer ${API_TOKEN}` } : {}),
        },
        signal,
      }
    );
    if (!response.ok) {
      throw new Error(`Could not subscribe to run events (HTTP ${response.status})`);
    }
    if (!response.body) {
      throw new Error('Streaming is not supported by this browser');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let terminal = false;

    try {
      while (!terminal) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, '\n');
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() || '';
        for (const block of blocks) {
          const event = parseSseBlock(block);
          if (!event) continue;
          if (onEvent) onEvent(event);
          if (TERMINAL_EVENTS.has(event.type)) {
            terminal = true;
            break;
          }
        }
      }
      if (buffer.trim()) {
        const event = parseSseBlock(buffer);
        if (event && onEvent) onEvent(event);
      }
    } finally {
      reader.releaseLock();
    }
  }

  // ------------------------------------------------------------------
  // Classic chat (short conversational turns)
  // ------------------------------------------------------------------
  async sendMessageStream(message, conversationId, onChunk, signal = null) {
    const controller = signal ? null : new AbortController();
    const abortSignal = signal || controller.signal;
    const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ message, conversation_id: conversationId }),
      signal: abortSignal,
    });
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullResponse = '';
    let buffer = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data: ')) continue;
          const data = JSON.parse(trimmed.slice(6));
          if (data.error) throw new Error(data.error);
          if (data.chunk && !data.done) {
            fullResponse += data.chunk;
            if (onChunk) onChunk(data.chunk);
          }
          if (data.done) return fullResponse;
        }
      }
      return fullResponse;
    } finally {
      reader.releaseLock();
    }
  }

  async sendMessage(message, conversationId) {
    return this.request('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ message, conversation_id: conversationId }),
    });
  }
}

export { API_BASE_URL, TERMINAL_EVENTS };
const chatService = new ChatService();
export default chatService;
