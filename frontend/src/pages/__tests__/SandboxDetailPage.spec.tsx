import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SandboxDetailPage from '../SandboxDetailPage';
import type { Sandbox } from '../../types';
import { choiceAnnotations, AGENT_ANNOTATIONS } from '../../agents/agents';
import { BINDINGS, resolveChoice } from '../../agents/catalog';
import { STARTERS } from '../../agents/starters';

let mockFlags = {
  terminal: false,
  fileTransfer: false,
  settings: true,
  globalPolicy: true,
  credentialRefresh: true,
  services: false,
  draftPolicy: false,
};

jest.mock('../../api/auth', () => ({
  useFeatureFlags: jest.fn(() => mockFlags),
}));

jest.mock('../../api/sandboxes', () => ({
  useSandbox: jest.fn(),
  useStartSandbox: jest.fn(() => ({ mutate: jest.fn(), isPending: false })),
  useSuspendSandbox: jest.fn(() => ({ mutate: jest.fn(), isPending: false })),
  useResumeSandbox: jest.fn(() => ({ mutate: jest.fn(), isPending: false })),
  useStopSandbox: jest.fn(() => ({ mutate: jest.fn(), isPending: false })),
  // The header and its actions are covered in SandboxDetailPage.header.spec.tsx.
  useDeleteSandbox: jest.fn(() => ({
    mutate: jest.fn(),
    reset: jest.fn(),
    isPending: false,
    isError: false,
  })),
}));

jest.mock('../../api/policy', () => ({
  useDraftPolicy: jest.fn(() => ({ data: undefined })),
  useSandboxPolicy: jest.fn(() => ({ data: undefined })),
}));

jest.mock('../../api/providers', () => ({
  useProviderExpiry: jest.fn(() => ({ expiring: [], expired: [] })),
  useAgentAttachedProviders: jest.fn(),
  useProviderProfiles: jest.fn(),
}));

const mockTerminalProps: Array<{
  agentChoice?: unknown;
  agentPending?: boolean;
  agentUnavailable?: boolean;
}> = [];
const lastTerminalProps = () => mockTerminalProps[mockTerminalProps.length - 1];
jest.mock('../../components/sandbox/SandboxTerminalTab', () => ({
  __esModule: true,
  default: (props: {
    agentChoice?: unknown;
    agentPending?: boolean;
    agentUnavailable?: boolean;
  }) => {
    mockTerminalProps.push(props);
    return <div data-testid="agent-terminal" />;
  },
}));

jest.mock('../../app/AlertContext', () => ({
  useAlerts: jest.fn(() => ({
    addAlert: jest.fn(),
    addSuccess: jest.fn(),
    addDanger: jest.fn(),
  })),
}));

// The banner has a spec of its own. What this page decides is which of its
// links there is anything behind from the tab that is open.
const mockAttentionProps: { onReviewDrafts?: () => void }[] = [];
const lastAttention = () => mockAttentionProps[mockAttentionProps.length - 1];
jest.mock('../../components/sandbox/SandboxAttention', () => ({
  __esModule: true,
  default: (props: { onReviewDrafts?: () => void }) => {
    mockAttentionProps.push(props);
    return null;
  },
}));

// The tabs have specs of their own. Here each is a marker that says it was
// mounted, which is what this page decides.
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
jest.mock('../../components/sandbox/SandboxSettingsTab', () => ({
  __esModule: true,
  default: ({
    workspace,
    sandboxName,
  }: {
    workspace: string;
    sandboxName: string;
  }) => (
    <div data-testid="settings-tab-content">
      {workspace}/{sandboxName}
    </div>
  ),
}));

import { useSandbox } from '../../api/sandboxes';
import {
  useAgentAttachedProviders,
  useProviderProfiles,
} from '../../api/providers';
const mockUseSandbox = useSandbox as jest.Mock;
const mockUseAgentAttachedProviders = useAgentAttachedProviders as jest.Mock;
const mockUseProviderProfiles = useProviderProfiles as jest.Mock;

const sandbox: Sandbox = {
  metadata: {
    id: 'sb-1',
    name: 'agent-1',
    workspace: 'team-a',
    createdAtMs: Date.now() - 60_000,
    resourceVersion: 2,
  },
  createdFromWorkloadTemplate: { name: 'claude-harness', resourceVersion: '7' },
  spec: {
    image: 'base',
    command: ['sleep', 'infinity'],
    gpu: true,
    gpuCount: 1,
    template: { resources: { limits: { cpu: '500m', memory: '512Mi' } } },
  },
  status: {
    phase: 'READY',
    currentPolicyVersion: 1,
    configurationAdmission: {
      state: 'ACCEPTED',
      policyVersion: 1,
      configRevision: '12',
      providerEnvRevision: '34',
    },
    endpointStatuses: [
      {
        endpointId: 'ep-1',
        host: 'mcp.example.test',
        ports: [443],
        lastResult: 'HTTP_RESPONSE_RECEIVED',
      },
    ],
  },
};

const renderPage = (activeTab?: string) => {
  mockUseSandbox.mockReturnValue({
    isLoading: false,
    isError: false,
    data: sandbox,
  });
  return render(
    <MemoryRouter>
      <SandboxDetailPage
        workspace="team-a"
        sandboxName="agent-1"
        activeTab={activeTab}
      />
    </MemoryRouter>,
  );
};

describe('SandboxDetailPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAttentionProps.length = 0;
    mockTerminalProps.length = 0;
    mockFlags = { ...mockFlags, settings: true };
  });

  it('shows what the sandbox was created with on the Details tab', () => {
    renderPage();
    const details = screen.getByTestId('sandbox-details-card');
    expect(details).toHaveTextContent('CPU limit500m');
    expect(details).toHaveTextContent('Memory limit512Mi');
    expect(screen.getByTestId('sandbox-gpu')).toHaveTextContent('1');
    expect(screen.getByTestId('sandbox-command')).toHaveTextContent(
      'sleep infinity',
    );
    expect(screen.getByTestId('sandbox-workload-template')).toHaveTextContent(
      'claude-harness (revision 7)',
    );
  });

  it('shows the configuration admission and the tool server connections', () => {
    renderPage();
    expect(screen.getByTestId('sandbox-admission-state')).toHaveTextContent(
      'Accepted',
    );
    expect(screen.getByTestId('sandbox-endpoints-card')).toHaveTextContent(
      'mcp.example.test',
    );
  });

  it('has a Settings tab, and reads the settings only while it is open', () => {
    renderPage();
    expect(screen.getByRole('tab', { name: 'Settings' })).toBeInTheDocument();
    expect(
      screen.queryByTestId('settings-tab-content'),
    ).not.toBeInTheDocument();
  });

  it('opens the settings of this sandbox on the Settings tab', () => {
    renderPage('settings');
    expect(screen.getByTestId('settings-tab-content')).toHaveTextContent(
      'team-a/agent-1',
    );
  });

  // The banner sits above the tabs, so it is on screen on every one of them.
  // On the Proposals tab its Review link leads where the reader already is.
  it('offers no Review of the proposals from the Proposals tab', () => {
    renderPage('proposals');
    expect(lastAttention()?.onReviewDrafts).toBeUndefined();
  });

  it('offers it from every other tab', () => {
    renderPage('details');
    expect(lastAttention()?.onReviewDrafts).toBeDefined();
  });

  it('has no Settings tab where the settings feature is off', () => {
    mockFlags = { ...mockFlags, settings: false };
    renderPage('settings');
    expect(
      screen.queryByRole('tab', { name: 'Settings' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('settings-tab-content'),
    ).not.toBeInTheDocument();
  });

  it('verifies a model provider even when another attached provider comes first', async () => {
    mockFlags = { ...mockFlags, terminal: true };
    const starter = STARTERS[0];
    const binding = BINDINGS[0];
    const choice = resolveChoice(
      starter.id,
      binding.id,
      binding.defaultModelId,
    )!;
    const modelProvider = {
      metadata: {
        id: 'model',
        name: 'model-provider',
        workspace: 'team-a',
        resourceVersion: 1,
        createdAtMs: 0,
      },
      type: binding.profile.id,
      profileWorkspace: 'team-a',
      credentialNames: [binding.credentialEnv],
    };
    const agentSandbox: Sandbox = {
      ...sandbox,
      metadata: {
        ...sandbox.metadata,
        annotations: {
          ...choiceAnnotations(choice),
          [AGENT_ANNOTATIONS.command]: JSON.stringify(starter.command),
        },
      },
      spec: {
        ...sandbox.spec,
        image: starter.image,
        providers: ['git-token', modelProvider.metadata.name],
      },
    };
    const otherResult = {
      data: {
        ...modelProvider,
        metadata: { ...modelProvider.metadata, name: 'git-token' },
        credentialNames: [],
      },
      isError: false,
      isFetching: false,
      refetch: jest.fn().mockResolvedValue({
        isError: false,
        data: { metadata: { name: 'git-token' } },
      }),
    };
    const modelResult = {
      data: modelProvider,
      isError: false,
      isFetching: false,
      refetch: jest
        .fn()
        .mockResolvedValue({ isError: false, data: modelProvider }),
    };
    const profileResult = {
      data: [{ ...binding.profile, scope: 'workspace', resourceVersion: 1 }],
      isError: false,
      isFetching: false,
      refetch: jest.fn().mockResolvedValue({
        isError: false,
        data: [{ ...binding.profile, scope: 'workspace' }],
      }),
    };
    mockUseAgentAttachedProviders.mockReturnValue([otherResult, modelResult]);
    mockUseProviderProfiles.mockReturnValue(profileResult);
    mockUseSandbox.mockReturnValue({
      isLoading: false,
      isError: false,
      data: agentSandbox,
    });
    const page = () => (
      <MemoryRouter>
        <SandboxDetailPage
          workspace="team-a"
          sandboxName="agent-1"
          activeTab="terminal"
        />
      </MemoryRouter>
    );
    const view = render(page());
    expect(lastTerminalProps()?.agentChoice).toBeUndefined();
    await waitFor(() =>
      expect(lastTerminalProps()?.agentChoice).toEqual(choice),
    );
    expect(otherResult.refetch).toHaveBeenCalled();
    expect(modelResult.refetch).toHaveBeenCalled();
    expect(profileResult.refetch).toHaveBeenCalled();

    mockUseAgentAttachedProviders.mockReturnValue([
      otherResult,
      { ...modelResult, isFetching: true },
    ]);
    view.rerender(page());
    // A background poll keeps the last verified choice until it finishes, so
    // the agent button and the terminal do not flicker on every poll.
    expect(lastTerminalProps()?.agentPending).toBeFalsy();
    expect(lastTerminalProps()?.agentUnavailable).toBeFalsy();
    expect(lastTerminalProps()?.agentChoice).toEqual(choice);

    mockUseAgentAttachedProviders.mockReturnValue([otherResult]);
    mockUseSandbox.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        ...agentSandbox,
        spec: { ...agentSandbox.spec, providers: ['git-token'] },
      },
    });
    view.rerender(page());
    await waitFor(() =>
      expect(lastTerminalProps()?.agentChoice).toBeUndefined(),
    );
  });

  it.each(['provider', 'profile'] as const)(
    'does not trust cached %s data after a failed fresh read, but accepts a later poll',
    async (failed) => {
      mockFlags = { ...mockFlags, terminal: true };
      const starter = STARTERS[0];
      const binding = BINDINGS[0];
      const choice = resolveChoice(
        starter.id,
        binding.id,
        binding.defaultModelId,
      )!;
      const attached = {
        metadata: {
          id: 'p',
          name: 'model-provider',
          workspace: 'team-a',
          resourceVersion: 1,
          createdAtMs: 0,
        },
        type: binding.profile.id,
        profileWorkspace: 'team-a',
        credentialNames: [binding.credentialEnv],
      };
      mockUseSandbox.mockReturnValue({
        isLoading: false,
        isError: false,
        data: {
          ...sandbox,
          metadata: {
            ...sandbox.metadata,
            annotations: {
              ...choiceAnnotations(choice),
              [AGENT_ANNOTATIONS.command]: JSON.stringify(starter.command),
            },
          },
          spec: {
            ...sandbox.spec,
            image: starter.image,
            providers: ['model-provider'],
          },
        },
      });
      const refetch = jest.fn().mockResolvedValue({
        isError: failed === 'provider',
        data: attached,
      });
      mockUseAgentAttachedProviders.mockReturnValue([
        {
          data: attached,
          dataUpdatedAt: 1,
          isError: false,
          isFetching: false,
          refetch,
        },
      ]);
      mockUseProviderProfiles.mockReturnValue({
        data: [{ ...binding.profile, scope: 'workspace', resourceVersion: 1 }],
        dataUpdatedAt: 1,
        isError: false,
        isFetching: false,
        refetch: jest.fn().mockResolvedValue({
          isError: failed === 'profile',
          data: [{ ...binding.profile, scope: 'workspace' }],
        }),
      });
      const page = () => (
        <MemoryRouter>
          <SandboxDetailPage
            workspace="team-a"
            sandboxName="agent-1"
            activeTab="terminal"
          />
        </MemoryRouter>
      );
      const view = render(page());
      expect(screen.getByTestId('agent-terminal')).toBeInTheDocument();
      await waitFor(() => expect(refetch).toHaveBeenCalled());
      await waitFor(() =>
        expect(lastTerminalProps()?.agentUnavailable).toBe(true),
      );
      expect(lastTerminalProps()?.agentPending).not.toBe(true);
      expect(lastTerminalProps()?.agentChoice).toBeUndefined();
      expect(lastTerminalProps()?.agentUnavailable).toBe(true);

      // Re-rendering cached data alone is not a successful network verification.
      view.rerender(page());
      expect(lastTerminalProps()?.agentChoice).toBeUndefined();
      mockUseAgentAttachedProviders.mockReturnValue([
        {
          data: attached,
          dataUpdatedAt: failed === 'provider' ? 2 : 1,
          isError: false,
          isFetching: false,
          refetch,
        },
      ]);
      mockUseProviderProfiles.mockReturnValue({
        data: [{ ...binding.profile, scope: 'workspace', resourceVersion: 1 }],
        dataUpdatedAt: failed === 'profile' ? 2 : 1,
        isError: false,
        isFetching: false,
        refetch: jest.fn(),
      });
      view.rerender(page());
      expect(lastTerminalProps()?.agentChoice).toEqual(choice);
    },
  );
});
