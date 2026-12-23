import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SandboxDetailPage from '../SandboxDetailPage';
import type {
  DraftPolicy,
  EffectivePolicy,
  Sandbox,
  SandboxPhase,
} from '../../types';

// Which tab a sandbox's page opens on, the count on its Proposals tab, and
// the summary above its tabs.

jest.mock('../../api/auth', () => ({
  useFeatureFlags: jest.fn(() => ({
    terminal: false,
    fileTransfer: false,
    settings: false,
    globalPolicy: true,
    credentialRefresh: true,
    services: false,
    draftPolicy: true,
  })),
}));

jest.mock('../../api/sandboxes', () => ({
  useSandbox: jest.fn(),
  useStartSandbox: jest.fn(() => ({ mutate: jest.fn(), isPending: false })),
  useSuspendSandbox: jest.fn(() => ({ mutate: jest.fn(), isPending: false })),
  useResumeSandbox: jest.fn(() => ({ mutate: jest.fn(), isPending: false })),
  useStopSandbox: jest.fn(() => ({ mutate: jest.fn(), isPending: false })),
  useDeleteSandbox: jest.fn(() => ({
    mutate: jest.fn(),
    reset: jest.fn(),
    isPending: false,
    isError: false,
  })),
}));

let mockDrafts: DraftPolicy | undefined;
let mockEffective: Partial<EffectivePolicy> | undefined;
jest.mock('../../api/policy', () => ({
  useDraftPolicy: jest.fn(() => ({ data: mockDrafts })),
  useSandboxPolicy: jest.fn(() => ({ data: undefined })),
  useEffectiveSandboxPolicy: jest.fn(() => ({ data: mockEffective })),
}));

jest.mock('../../api/providers', () => ({
  useProviderExpiry: jest.fn(() => ({})),
}));

jest.mock('../../app/AlertContext', () => ({
  useAlerts: jest.fn(() => ({
    addAlert: jest.fn(),
    addSuccess: jest.fn(),
    addDanger: jest.fn(),
  })),
}));

// The tabs and the banner have specs of their own.
jest.mock('../../components/sandbox/SandboxAttention', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../components/sandbox/SandboxLogsTab', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../components/sandbox/SandboxProvidersTab', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../components/PolicyRuleEditor', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../components/SandboxDraftsTab', () => ({
  __esModule: true,
  default: () => null,
}));

import { useSandbox } from '../../api/sandboxes';
const mockUseSandbox = useSandbox as jest.Mock;

const makeSandbox = (
  phase: SandboxPhase,
  providers: string[] = [],
): Sandbox => ({
  metadata: {
    id: 'sb-1',
    name: 'agent-1',
    workspace: 'team-a',
    createdAtMs: Date.now() - 60_000,
    resourceVersion: 2,
  },
  spec: { image: 'base', providers },
  status: { phase, currentPolicyVersion: 3 },
});

const pendingChunk = (id: string, securityNotes?: string) => ({
  id,
  status: 'pending',
  confidence: 0.6,
  createdAtMs: 1,
  hitCount: 4,
  securityNotes,
});

const renderPage = (sandbox: Sandbox, path = '/x') => {
  mockUseSandbox.mockReturnValue({
    isLoading: false,
    isError: false,
    data: sandbox,
  });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SandboxDetailPage workspace="team-a" sandboxName="agent-1" />
    </MemoryRouter>,
  );
};

const selectedTab = () =>
  screen
    .getAllByRole('tab')
    .find((tab) => tab.getAttribute('aria-selected') === 'true');

beforeEach(() => {
  window.localStorage.clear();
  mockDrafts = undefined;
  mockEffective = { policySource: 'SANDBOX' };
});

describe('the tab a sandbox opens on', () => {
  it('is Logs the first time for a running sandbox', () => {
    renderPage(makeSandbox('READY'));
    expect(selectedTab()).toHaveTextContent('Logs');
  });

  it('is Details the first time for a sandbox that is not running', () => {
    renderPage(makeSandbox('PROVISIONING'));
    expect(selectedTab()).toHaveTextContent('Details');
  });

  it('is the tab used last, when the sandbox is opened again', () => {
    const first = renderPage(makeSandbox('READY'));
    fireEvent.click(screen.getByTestId('tab-policy'));
    expect(selectedTab()).toHaveTextContent('Policy');
    first.unmount();

    renderPage(makeSandbox('READY'));
    expect(selectedTab()).toHaveTextContent('Policy');
  });

  it('remembers Details too, rather than going back to Logs', () => {
    const first = renderPage(makeSandbox('READY'));
    fireEvent.click(screen.getByTestId('tab-details'));
    first.unmount();

    renderPage(makeSandbox('READY'));
    expect(selectedTab()).toHaveTextContent('Details');
  });

  it('is the tab the address names, whatever was used last', () => {
    window.localStorage.setItem(
      'openshell.console.sandboxTab:team-a/agent-1',
      'policy',
    );
    renderPage(makeSandbox('READY'), '/x?tab=proposals');
    expect(selectedTab()).toHaveTextContent('Proposals');
  });

  it('ignores a remembered tab the page no longer has', () => {
    window.localStorage.setItem(
      'openshell.console.sandboxTab:team-a/agent-1',
      'terminal',
    );
    renderPage(makeSandbox('READY'));
    expect(selectedTab()).toHaveTextContent('Logs');
  });
});

describe('the Proposals tab', () => {
  it('counts the proposals waiting for a decision', () => {
    mockDrafts = {
      draftVersion: 1,
      chunks: [
        pendingChunk('a'),
        pendingChunk('b'),
        { ...pendingChunk('c'), status: 'approved' },
      ],
    } as DraftPolicy;
    renderPage(makeSandbox('READY'));
    expect(screen.getByTestId('tab-proposals-count')).toHaveTextContent('2');
  });

  it('has no count when nothing is waiting', () => {
    mockDrafts = { draftVersion: 1, chunks: [] } as unknown as DraftPolicy;
    renderPage(makeSandbox('READY'));
    expect(screen.queryByTestId('tab-proposals-count')).not.toBeInTheDocument();
  });
});

describe('the summary above the tabs', () => {
  it('names the attached providers, the policy in force and what is waiting', () => {
    mockDrafts = {
      draftVersion: 1,
      chunks: [pendingChunk('a', 'wildcard host')],
    } as DraftPolicy;
    renderPage(makeSandbox('READY', ['github', 'anthropic']));
    const summary = screen.getByTestId('sandbox-summary');
    expect(
      within(summary).getByTestId('sandbox-summary-providers'),
    ).toHaveTextContent('githubanthropic');
    expect(
      within(summary).getByTestId('sandbox-summary-policy'),
    ).toHaveTextContent('Its own, revision 3');
    expect(
      within(summary).getByTestId('sandbox-summary-proposals'),
    ).toHaveTextContent('1 pending, with findings');
  });

  it('says when a gateway-global policy is what the sandbox enforces', () => {
    mockEffective = { policySource: 'GLOBAL', globalPolicyVersion: 7 };
    renderPage(makeSandbox('READY'));
    expect(screen.getByTestId('sandbox-summary-policy')).toHaveTextContent(
      'Gateway-global, revision 7',
    );
  });

  it('leads to the tab that says more', () => {
    mockDrafts = {
      draftVersion: 1,
      chunks: [pendingChunk('a')],
    } as DraftPolicy;
    renderPage(makeSandbox('READY'));
    expect(screen.getByTestId('sandbox-summary-providers')).toHaveTextContent(
      'None attached',
    );
    fireEvent.click(
      within(screen.getByTestId('sandbox-summary-pending-agent-1')).getByRole(
        'button',
      ),
    );
    expect(selectedTab()).toHaveTextContent('Proposals');
    fireEvent.click(screen.getByTestId('sandbox-summary-policy-link'));
    expect(selectedTab()).toHaveTextContent('Policy');
    fireEvent.click(screen.getByTestId('sandbox-summary-providers-link'));
    expect(selectedTab()).toHaveTextContent('Providers');
  });
});
