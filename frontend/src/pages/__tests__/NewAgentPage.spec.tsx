import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import NewAgentPage from '../NewAgentPage';
import type { Provider, ProviderProfile, SandboxTemplate } from '../../types';

// The page drives the real create sequence (agents/createAgent.ts) against
// these API doubles, so what it asserts is what the gateway is sent.

const mockImport = jest.fn();
const mockCreateTemplate = jest.fn();
const mockCreateProvider = jest.fn();
const mockCreateSandbox = jest.fn();
const mockGetSandbox = jest.fn();
let mockTemplates: SandboxTemplate[] = [];
let mockProviders: Provider[] = [];
let mockProfiles: ProviderProfile[] = [];
let mockAdmin = true;

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock('../../api/templates', () => ({
  useTemplates: jest.fn(() => ({ data: mockTemplates, isError: false })),
  createTemplate: (...args: unknown[]) => mockCreateTemplate(...args),
  createSandboxFromTemplate: (...args: unknown[]) => mockCreateSandbox(...args),
}));
jest.mock('../../api/providers', () => ({
  useProviders: jest.fn(() => ({ data: mockProviders })),
  useProviderProfiles: jest.fn(() => ({ data: mockProfiles })),
  importProviderProfiles: (...args: unknown[]) => mockImport(...args),
  createProvider: (...args: unknown[]) => mockCreateProvider(...args),
}));
jest.mock('../../api/sandboxes', () => ({
  getSandbox: (...args: unknown[]) => mockGetSandbox(...args),
}));
jest.mock('../../api/rbac', () => ({
  useWorkspaceRole: jest.fn(() => ({ isWorkspaceAdmin: mockAdmin })),
}));
jest.mock('../../app/AlertContext', () => ({
  useAlerts: jest.fn(() => ({ addSuccess: jest.fn() })),
}));

const onCreated = jest.fn();

const renderPage = () =>
  render(
    <MemoryRouter>
      <NewAgentPage workspace="team-a" onCreated={onCreated} />
    </MemoryRouter>,
  );

const pick = (agent: string) =>
  fireEvent.click(screen.getByTestId(`agent-${agent}-input`));
const type = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });

const hermes: SandboxTemplate = {
  metadata: {
    id: 't1',
    name: 'hermes',
    createdAtMs: 0,
    resourceVersion: 1,
    labels: { 'console.openshell.ai/kind': 'agent' },
    annotations: {
      'console.openshell.ai/display-name': 'Hermes',
      description: 'Our Hermes agent image.',
      'console.openshell.ai/command': '["hermes","chat"]',
    },
  },
  spec: { workload: { image: 'registry.example.com/hermes:1' } },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockTemplates = [];
  mockProviders = [];
  mockProfiles = [];
  mockAdmin = true;
  mockImport.mockResolvedValue({ imported: true, profiles: [] });
  mockCreateTemplate.mockResolvedValue({});
  mockCreateProvider.mockResolvedValue({});
  mockCreateSandbox.mockResolvedValue({ metadata: { name: 'calm-otter' } });
  mockGetSandbox.mockResolvedValue({
    metadata: { name: 'calm-otter' },
    status: { phase: 'READY', conditions: [] },
  });
});

describe('NewAgentPage', () => {
  it("offers the workspace's agents first, then the starters it doesn't have", () => {
    mockTemplates = [
      hermes,
      { ...hermes, metadata: { ...hermes.metadata, name: 'codex' } },
    ];
    renderPage();
    const tiles = Array.from(
      document.querySelectorAll(
        '[data-testid="new-agent-gallery"] .pf-v6-c-card',
      ),
    ).map((tile) => tile.id);
    // A template named like a starter takes its place.
    expect(tiles).toEqual([
      'agent-hermes',
      'agent-codex',
      'agent-claude-code',
      'agent-copilot',
      'agent-opencode',
    ]);
  });

  it('makes Claude Code from its starter in one go, and opens it running', async () => {
    renderPage();
    pick('claude-code');
    type('new-agent-credential-api_key', 'test-key');
    fireEvent.click(screen.getByTestId('new-agent-submit'));

    await waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith('calm-otter', ['claude']),
    );
    // Upstream's profile, imported into the workspace.
    expect(mockImport.mock.calls[0][0]).toBe('team-a');
    expect(mockImport.mock.calls[0][1][0]).toMatchObject({
      id: 'claude-code',
      category: 'AGENT',
    });
    expect(mockCreateTemplate.mock.calls[0][1]).toMatchObject({
      name: 'claude-code',
      labels: { 'console.openshell.ai/kind': 'agent' },
    });
    // The key is stored under the env var the profile declares first.
    expect(mockCreateProvider).toHaveBeenCalledWith('team-a', {
      name: 'claude-code',
      type: 'claude-code',
      profileWorkspace: 'team-a',
      credentials: { ANTHROPIC_API_KEY: 'test-key' },
    });
    expect(mockCreateSandbox.mock.calls[0][1]).toMatchObject({
      templateName: 'claude-code',
      providers: ['claude-code'],
    });
  });

  it('uses a provider the workspace already has, and adds nothing it has', async () => {
    mockTemplates = [
      {
        ...hermes,
        metadata: {
          ...hermes.metadata,
          name: 'claude-code',
          annotations: {
            'console.openshell.ai/command': '["claude"]',
            'console.openshell.ai/profiles': 'claude-code',
          },
        },
      },
    ];
    mockProfiles = [
      {
        id: 'claude-code',
        displayName: 'Claude Code',
        category: 'AGENT',
        credentials: [
          { name: 'api_key', envVars: ['ANTHROPIC_API_KEY'], required: true },
        ],
        inferenceCapable: true,
        scope: 'platform',
        resourceVersion: 1,
      } as ProviderProfile,
    ];
    mockProviders = [
      {
        metadata: { name: 'anthropic-team' },
        type: 'claude-code',
      } as Provider,
    ];
    renderPage();
    expect(
      screen.getByTestId('new-agent-existing-anthropic-team'),
    ).toBeChecked();
    fireEvent.click(screen.getByTestId('new-agent-submit'));

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(mockImport).not.toHaveBeenCalled();
    expect(mockCreateTemplate).not.toHaveBeenCalled();
    expect(mockCreateProvider).not.toHaveBeenCalled();
    expect(mockCreateSandbox.mock.calls[0][1].providers).toEqual([
      'anthropic-team',
    ]);
  });

  it('waits for a required credential before it creates', () => {
    renderPage();
    pick('codex');
    expect(screen.getByTestId('new-agent-submit')).toBeDisabled();
    fireEvent.click(screen.getByTestId('new-agent-no-credential'));
    expect(screen.getByTestId('new-agent-submit')).toBeEnabled();
  });

  it("doesn't let someone who isn't a workspace admin add a starter", () => {
    mockAdmin = false;
    renderPage();
    pick('claude-code');
    expect(screen.getByTestId('new-agent-admin-only')).toBeInTheDocument();
    expect(screen.getByTestId('new-agent-submit')).toBeDisabled();
    expect(
      screen.queryByTestId('new-agent-add-credential'),
    ).not.toBeInTheDocument();
  });

  it('shows the same steps as openshell commands', () => {
    renderPage();
    pick('claude-code');
    type('new-agent-name', 'my-claude');
    const cli = screen.getByTestId('new-agent-cli').textContent ?? '';
    expect(cli).toContain(
      'openshell profile import --workspace team-a \\\n  --url https://raw.githubusercontent.com/NVIDIA/OpenShell/v0.1.9/providers/claude-code.yaml',
    );
    expect(cli).toContain(
      '--annotation \'console.openshell.ai/command=["claude"]\'',
    );
    expect(cli).toContain('--credential ANTHROPIC_API_KEY=$ANTHROPIC_API_KEY');
    expect(cli).toContain(
      'openshell sandbox exec --workspace team-a -n my-claude --tty -- claude',
    );
    // No value typed into the form ever reaches the commands.
    type('new-agent-credential-api_key', 'test-key');
    expect(screen.getByTestId('new-agent-cli').textContent).not.toContain(
      'test-key',
    );
  });

  it('says which step failed, and tries it again from there', async () => {
    mockCreateProvider
      .mockRejectedValueOnce(new Error('credential store is down'))
      .mockResolvedValue({});
    renderPage();
    pick('claude-code');
    type('new-agent-credential-api_key', 'test-key');
    fireEvent.click(screen.getByTestId('new-agent-submit'));

    expect(await screen.findByTestId('new-agent-failure')).toHaveTextContent(
      'credential store is down',
    );
    fireEvent.click(screen.getByTestId('new-agent-retry'));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(mockImport).toHaveBeenCalledTimes(1);
    expect(mockCreateTemplate).toHaveBeenCalledTimes(1);
    expect(mockCreateProvider).toHaveBeenCalledTimes(2);
  });
});
