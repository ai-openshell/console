import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import AgentBlockedPanel from '../sandbox/AgentBlockedPanel';
import type { PolicyChunk } from '../../types';

const mockApprove = jest.fn();

jest.mock('../../api/policy', () => ({
  useApproveDraftChunk: jest.fn(() => ({
    mutate: mockApprove,
    isPending: false,
    isError: false,
  })),
}));

const chunk = (overrides: Partial<PolicyChunk>): PolicyChunk => ({
  id: 'c1',
  status: 'pending',
  confidence: 1,
  createdAtMs: 0,
  hitCount: 3,
  binary: '/usr/local/bin/claude',
  reviewToken: 'tok-1',
  validationResult: 'prover: no new findings',
  proposedRule: {
    name: 'allow_platform_claude_com_443',
    endpoints: [{ host: 'platform.claude.com', port: 443 }],
    binaries: [{ path: '/usr/local/bin/claude' }],
  },
  ...overrides,
});

const renderPanel = (chunks: PolicyChunk[]) =>
  render(
    <MemoryRouter>
      <AgentBlockedPanel
        workspace="team-a"
        sandboxName="claude-demo"
        agentName="Claude Code"
        chunks={chunks}
      />
    </MemoryRouter>,
  );

describe('AgentBlockedPanel', () => {
  // Measured on gateway 0.1.9: Claude Code 2.1.156 reaches platform.claude.com,
  // which upstream's claude-code profile does not name, and the gateway
  // proposes it.
  it('says what the agent was blocked from, and allows a clean proposal with its token', () => {
    renderPanel([chunk({})]);
    expect(screen.getByTestId('agent-blocked')).toHaveTextContent(
      'Claude Code was blocked from an endpoint',
    );
    expect(screen.getByTestId('agent-blocked')).toHaveTextContent(
      'claude → platform.claude.com:443',
    );
    fireEvent.click(screen.getByTestId('agent-blocked-allow-c1'));
    expect(mockApprove).toHaveBeenCalledWith({
      chunkId: 'c1',
      reviewToken: 'tok-1',
    });
  });

  it('sends a proposal with findings or notes to the Proposals tab instead', () => {
    renderPanel([
      chunk({ id: 'c2', validationResult: 'prover: 1 new finding' }),
      chunk({ id: 'c3', securityNotes: 'reaches a paste site' }),
    ]);
    expect(screen.queryByTestId('agent-blocked-allow-c2')).toBeNull();
    expect(screen.getByTestId('agent-blocked-review-c2')).toHaveAttribute(
      'href',
      '/workspaces/team-a/sandboxes/claude-demo?tab=proposals',
    );
    expect(screen.getByTestId('agent-blocked-review-c3')).toBeInTheDocument();
  });

  it('shows nothing once nothing is pending', () => {
    renderPanel([chunk({ status: 'approved' })]);
    expect(screen.queryByTestId('agent-blocked')).toBeNull();
  });
});
