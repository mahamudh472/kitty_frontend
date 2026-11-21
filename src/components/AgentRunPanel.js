import React, { useMemo } from 'react';
import chatService from '../services/chatService';

const STATUS_LABELS = {
  queued: 'Queued',
  running: 'Working',
  waiting_approval: 'Waiting for approval',
  paused: 'Paused',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

const STATUS_STYLES = {
  queued: 'bg-muted text-text-muted',
  running: 'bg-accent-bg text-accent',
  waiting_approval: 'bg-amber-50 text-amber-700',
  paused: 'bg-muted text-text-muted',
  completed: 'bg-emerald-50 text-emerald-700',
  failed: 'bg-danger-bg text-danger',
  cancelled: 'bg-muted text-text-muted',
};

const RISK_LABELS = {
  0: 'read',
  1: 'write',
  2: 'danger',
};

const pretty = (value) => {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch (error) {
      return value;
    }
  }
  return JSON.stringify(value, null, 2);
};

const buildTimeline = (events) => {
  const items = [];
  const toolItems = new Map();
  for (const event of events) {
    const payload = event.payload || {};
    if (event.type === 'tool.call') {
      const item = {
        key: `tool-${payload.step_id || payload.tool_call_id || items.length}`,
        type: 'tool',
        name: payload.name,
        args: payload.arguments,
        risk: payload.risk,
        requiresApproval: payload.requires_approval,
        status: 'running',
        result: null,
      };
      toolItems.set(payload.tool_call_id, item);
      items.push(item);
    } else if (event.type === 'tool.result') {
      const item = toolItems.get(payload.tool_call_id);
      const result = {
        ok: payload.ok,
        summary: payload.summary,
        preview: payload.output_preview,
        artifactId: payload.artifact_id,
      };
      if (item) {
        item.result = result;
        item.status = payload.ok ? 'done' : 'failed';
      } else {
        items.push({
          key: `result-${event.seq}`,
          type: 'tool',
          name: payload.name,
          status: payload.ok ? 'done' : 'failed',
          result,
        });
      }
    } else if (event.type === 'assistant.message' && payload.hidden && payload.content) {
      items.push({
        key: `thought-${event.seq}`,
        type: 'thought',
        content: payload.content,
      });
    } else if (event.type === 'memory.saved') {
      items.push({
        key: `memory-${event.seq}`,
        type: 'memory',
        content: payload.text || 'Saved to memory',
      });
    } else if (event.type === 'run.failed') {
      items.push({
        key: `error-${event.seq}`,
        type: 'error',
        content: payload.error || 'Run failed',
      });
    }
  }
  return items;
};

const AgentRunPanel = ({
  run,
  events,
  draftText,
  pendingApproval,
  onCancel,
  onApproval,
  onResume,
  onDismiss,
}) => {
  const timeline = useMemo(() => buildTimeline(events), [events]);
  if (!run) return null;

  const isActive = ['queued', 'running', 'waiting_approval', 'paused'].includes(run.status);
  const isFinished = ['completed', 'failed', 'cancelled'].includes(run.status);
  const status = run.status || 'queued';
  const eventStepCount = events.filter((event) => event.type === 'step.started').length;
  const stepCount = eventStepCount || run.step_count || 0;

  return (
    <div className="w-full max-w-4xl mx-auto mb-4 rounded-xl border border-border bg-panel shadow-base overflow-hidden animate-fade-in">
      <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-border bg-app">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-heading">Agent run</span>
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-[999px] ${STATUS_STYLES[status] || STATUS_STYLES.queued}`}>
              {STATUS_LABELS[status] || status}
            </span>
          </div>
          <p className="text-[12px] text-text-muted truncate mt-1">{run.goal}</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {isActive && (
            <button
              onClick={onCancel}
              className="text-[11px] font-semibold px-3 py-1.5 rounded-lg border border-border bg-panel text-text-muted hover:text-danger hover:border-danger/40 transition-colors"
            >
              Cancel
            </button>
          )}
          {(status === 'failed' || status === 'cancelled') && (
            <button
              onClick={onResume}
              className="text-[11px] font-semibold px-3 py-1.5 rounded-lg border border-border bg-panel text-text-muted hover:text-accent hover:border-accent/40 transition-colors"
            >
              Resume
            </button>
          )}
          {isFinished && (
            <button
              onClick={onDismiss}
              className="text-[11px] font-semibold px-3 py-1.5 rounded-lg border border-border bg-panel text-text-muted hover:text-heading transition-colors"
            >
              Dismiss
            </button>
          )}
        </div>
      </div>

      <div className="px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-text-caption border-b border-border">
        <span>{stepCount} steps</span>
        <span>{(run.input_tokens || 0) + (run.output_tokens || 0)} tokens</span>
        <span>${(run.cost_usd || 0).toFixed(4)}</span>
        {run.model && <span className="truncate max-w-[220px]">{run.model}</span>}
      </div>

      {pendingApproval && (
        <div className="mx-4 mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[12px] font-semibold text-amber-800">
                Approval required: {pendingApproval.tool_name}
              </p>
              <p className="text-[11px] text-amber-700 mt-0.5">
                This tool can change files or run commands. Review the arguments before allowing it.
              </p>
            </div>
            <div className="flex gap-2 flex-shrink-0">
              <button
                onClick={() => onApproval('deny')}
                className="text-[11px] font-semibold px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-800 hover:bg-amber-100 transition-colors"
              >
                Deny
              </button>
              <button
                onClick={() => onApproval('approve')}
                className="text-[11px] font-semibold px-3 py-1.5 rounded-lg bg-amber-600 text-white hover:bg-amber-700 transition-colors"
              >
                Approve
              </button>
            </div>
          </div>
          <pre className="mt-2 max-h-40 overflow-auto rounded-md bg-white/70 p-2 text-[11px] text-amber-900 whitespace-pre-wrap break-words">
            {pretty(pendingApproval.arguments)}
          </pre>
        </div>
      )}

      <div className="px-4 py-3 max-h-80 overflow-y-auto custom-scrollbar space-y-2">
        {timeline.length === 0 && !draftText && (
          <p className="text-[12px] text-text-muted">
            {status === 'queued' ? 'Waiting for a worker...' : 'Thinking...'}
          </p>
        )}
        {timeline.map((item) => (
          <div key={item.key} className="rounded-lg border border-border bg-app px-3 py-2">
            {item.type === 'tool' && (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[12px] font-semibold text-heading">
                    {item.status === 'running' ? '⚙️' : item.result?.ok ? '✅' : '⚠️'} {item.name}
                  </span>
                  {item.risk !== undefined && item.risk !== null && (
                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                      item.risk >= 2
                        ? 'bg-danger-bg text-danger'
                        : item.risk === 1
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-muted text-text-muted'
                    }`}>
                      {RISK_LABELS[item.risk] || 'read'}
                    </span>
                  )}
                  {item.requiresApproval && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">
                      approval
                    </span>
                  )}
                </div>
                {item.args && (
                  <pre className="mt-1.5 max-h-32 overflow-auto text-[11px] text-text-muted whitespace-pre-wrap break-words">
                    {pretty(item.args)}
                  </pre>
                )}
                {item.result && (
                  <div className="mt-1.5 flex items-center gap-3 flex-wrap">
                    <p className={`text-[11px] ${item.result.ok ? 'text-text-muted' : 'text-danger'}`}>
                      {item.result.summary || (item.result.ok ? 'Completed' : 'Failed')}
                    </p>
                    {item.result.artifactId && (
                      <button
                        onClick={() =>
                          chatService
                            .downloadArtifact(item.result.artifactId, `${item.name}-output.txt`)
                            .catch((error) => console.error('Could not download artifact:', error))
                        }
                        className="text-[11px] font-semibold text-accent hover:text-accent-hover hover:underline"
                      >
                        Open full output
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
            {item.type === 'thought' && (
              <p className="text-[12px] text-text-muted whitespace-pre-wrap break-words">
                {item.content}
              </p>
            )}
            {item.type === 'memory' && (
              <p className="text-[11px] text-text-muted">🧠 {item.content}</p>
            )}
            {item.type === 'error' && (
              <p className="text-[11px] text-danger">⚠️ {item.content}</p>
            )}
          </div>
        ))}
        {draftText && (
          <div className="rounded-lg border border-accent/20 bg-accent-bg px-3 py-2">
            <p className="text-[12px] text-body whitespace-pre-wrap break-words">
              {draftText}
              <span className="ml-0.5 inline-block animate-blink text-accent">▋</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default AgentRunPanel;
