import React from 'react';
import { render, screen } from '@testing-library/react';
import AgentRunPanel from './components/AgentRunPanel';

test('renders the agent run status and goal', () => {
  render(
    <AgentRunPanel
      run={{
        id: 'run-1',
        goal: 'Research the release notes',
        status: 'running',
        step_count: 2,
        input_tokens: 10,
        output_tokens: 5,
        cost_usd: 0.001,
      }}
      events={[{ seq: 1, type: 'tool.call', payload: { tool_call_id: 'c1', name: 'web_search', arguments: { query: 'fastapi' }, risk: 0 } }]}
      draftText=""
      pendingApproval={null}
      onCancel={() => {}}
      onApproval={() => {}}
      onResume={() => {}}
      onDismiss={() => {}}
    />
  );
  expect(screen.getByText(/Agent run/i)).toBeInTheDocument();
  expect(screen.getByText(/Research the release notes/i)).toBeInTheDocument();
  expect(screen.getByText(/web_search/i)).toBeInTheDocument();
});
