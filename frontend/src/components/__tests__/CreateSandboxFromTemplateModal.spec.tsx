import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CreateSandboxFromTemplateModal from '../CreateSandboxFromTemplateModal';
import { STARTER_AGENTS, templateForStarter } from '../../agents/agents';
import type {
  CreateSandboxFromTemplateRequest,
  SandboxTemplate,
} from '../../types';

const mockMutate = jest.fn();
// The template being launched, as the gateway returns it.
let mockTemplate: SandboxTemplate | undefined;
const mockAddSuccess = jest.fn();
let mockRole = { isWorkspaceAdmin: true };

jest.mock('../../api/templates', () => ({
  useTemplate: jest.fn(() => ({ data: mockTemplate })),
  useCreateSandboxFromTemplate: jest.fn(() => ({
    mutate: mockMutate,
    reset: jest.fn(),
    isPending: false,
    isError: false,
    error: null,
  })),
}));

jest.mock('../../api/providers', () => ({
  useProviders: jest.fn(() => ({ data: [] })),
}));

jest.mock('../../api/auth', () => ({
  useFeatureFlags: jest.fn(() => ({ settings: true })),
}));

jest.mock('../../api/rbac', () => ({
  useWorkspaceRole: jest.fn(() => mockRole),
}));

jest.mock('../../api/client', () => ({
  get: jest.fn(),
  put: jest.fn(),
  del: jest.fn(),
}));

jest.mock('../../app/AlertContext', () => ({
  useAlerts: jest.fn(() => ({
    addAlert: jest.fn(),
    addSuccess: mockAddSuccess,
    addDanger: jest.fn(),
  })),
}));

import { put } from '../../api/client';
const mockPut = put as jest.Mock;

const onClose = jest.fn();

const renderModal = () =>
  render(
    <CreateSandboxFromTemplateModal
      workspace="team-a"
      templateName="claude-harness"
      isOpen
      onClose={onClose}
    />,
  );

const type = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });

const submit = () =>
  fireEvent.click(screen.getByTestId('create-from-template-submit'));

// The request the form sent on its one and only submit.
const sentRequest = (): CreateSandboxFromTemplateRequest => {
  expect(mockMutate).toHaveBeenCalledTimes(1);
  return mockMutate.mock.calls[0][0] as CreateSandboxFromTemplateRequest;
};

describe('CreateSandboxFromTemplateModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTemplate = undefined;
    mockRole = { isWorkspaceAdmin: true };
  });

  it('sends the template, a policy and nothing else when the rest is left alone', () => {
    renderModal();
    submit();

    const request = sentRequest();
    expect(request.templateName).toBe('claude-harness');
    expect(request.policy).toBeDefined();
    for (const option of [
      'name',
      'labels',
      'annotations',
      'providers',
      'command',
      'tty',
      'serviceExposures',
    ] as const) {
      expect(request[option]).toBeUndefined();
    }
  });

  it('sends the labels and annotations of the sandbox', () => {
    renderModal();
    type('from-template-labels-input', 'team=ml, kind=agent');
    fireEvent.click(screen.getByTestId('from-template-annotation-add'));
    type('from-template-annotation-key-0', 'owner');
    type('from-template-annotation-value-0', 'ml-team');
    submit();

    const request = sentRequest();
    expect(request.labels).toEqual({ team: 'ml', kind: 'agent' });
    expect(request.annotations).toEqual({ owner: 'ml-team' });
  });

  // The name and the labels are what the gateway fills in for a form that
  // leaves them alone, so the form opens on the policy and the providers and
  // keeps those two a fold below.
  it('keeps the generated fields folded away until they are asked for', () => {
    renderModal();
    expect(
      screen.getByTestId('from-template-policy-template-select'),
    ).toBeVisible();
    expect(screen.getByTestId('from-template-name-input')).not.toBeVisible();

    fireEvent.click(screen.getByText('Name and labels'));
    expect(screen.getByTestId('from-template-name-input')).toBeVisible();
    expect(
      screen.getByText('Optional. Leave it empty to get a generated name.'),
    ).toBeInTheDocument();
  });

  // What the section holds is sent, so folding it would hide a value that
  // still goes to the gateway.
  it('keeps the section open while a field in it holds a value', () => {
    renderModal();
    fireEvent.click(screen.getByText('Name and labels'));
    type('from-template-name-input', 'my-sandbox');
    fireEvent.click(screen.getByText('Name and labels'));
    expect(screen.getByTestId('from-template-name-input')).toBeVisible();

    type('from-template-name-input', '');
    type('from-template-labels-input', 'team=ml');
    fireEvent.click(screen.getByText('Name and labels'));
    expect(screen.getByTestId('from-template-labels-input')).toBeVisible();

    // Emptied, and already folded by the reader, it folds.
    type('from-template-labels-input', '');
    expect(screen.getByTestId('from-template-name-input')).not.toBeVisible();
  });

  it('refuses labels that are not key=value pairs', () => {
    renderModal();
    type('from-template-labels-input', 'team');

    // Otherwise the form is blocked from a field nobody can see.
    expect(screen.getByTestId('from-template-labels-input')).toBeVisible();
    expect(
      screen.getByText('Enter comma-separated key=value pairs.'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('create-from-template-submit')).toBeDisabled();
    submit();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('sends the command and the services to expose, which a template does not hold', () => {
    renderModal();
    type('from-template-command-input', 'claude\n--print');
    fireEvent.click(screen.getByTestId('from-template-tty'));
    fireEvent.click(screen.getByTestId('from-template-expose-add'));
    type('from-template-expose-port-0', '8080');
    submit();

    const request = sentRequest();
    expect(request.command).toEqual(['claude', '--print']);
    expect(request.tty).toBe(true);
    expect(request.serviceExposures).toEqual([{ targetPort: 8080 }]);
    // Nothing of the workload: the gateway refuses it beside a template.
    expect(request).not.toHaveProperty('image');
    expect(request).not.toHaveProperty('environment');
  });

  it('sets the approval mode on the created sandbox, and reports a refusal', async () => {
    const refusal = 'caller is not a workspace admin';
    mockMutate.mockImplementation((_request, options) =>
      options.onSuccess({ metadata: { name: 'agent-7' } }),
    );
    mockPut.mockRejectedValue(new Error(refusal));
    renderModal();
    type('from-template-approval-mode', 'auto');
    submit();

    const notice = await screen.findByTestId('approval-mode-failure');
    expect(mockPut).toHaveBeenCalledWith(
      '/api/v1/workspaces/team-a/sandboxes/agent-7/settings',
      { key: 'proposal_approval_mode', value: 'auto' },
    );
    expect(notice).toHaveTextContent(
      'Sandbox "agent-7" was created, but its approval mode was not set',
    );
    expect(notice).toHaveTextContent(refusal);
    expect(mockAddSuccess).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('create-from-template-done'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes with a success once the approval mode is set', async () => {
    mockMutate.mockImplementation((_request, options) =>
      options.onSuccess({ metadata: { name: 'agent-7' } }),
    );
    mockPut.mockResolvedValue({ updated: true, settingsRevision: 1 });
    renderModal();
    type('from-template-approval-mode', 'auto');
    submit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockAddSuccess).toHaveBeenCalledWith(
      'Sandbox created from template "claude-harness"',
    );
  });

  it('does not offer the approval mode to someone the gateway would refuse', () => {
    mockRole = { isWorkspaceAdmin: false };
    renderModal();
    expect(
      screen.queryByTestId('from-template-approval-mode'),
    ).not.toBeInTheDocument();
  });
});

// console#160: launching from an agent template says what it runs and what
// it needs, and creates no provider or credential.
describe('CreateSandboxFromTemplateModal for an agent template', () => {
  const opencode = STARTER_AGENTS.find((starter) => starter.id === 'opencode')!;
  const asTemplate = (): SandboxTemplate => {
    const request = templateForStarter(opencode);
    return {
      metadata: {
        id: 't',
        name: request.name,
        labels: request.labels,
        annotations: request.annotations,
        createdAtMs: 0,
        resourceVersion: 1,
      },
      spec: request.spec,
    };
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('says the command, the tested prerequisites and where it was verified', () => {
    mockTemplate = asTemplate();
    renderModal();
    const note = screen.getByTestId('from-template-agent');
    expect(note).toHaveTextContent(
      "OpenCode: start it from the sandbox's terminal with opencode",
    );
    expect(note).toHaveTextContent('/usr/lib/node_modules/opencode-ai/**');
    expect(
      screen.getByTestId('from-template-agent-verified'),
    ).toHaveTextContent('Tested on gateway 0.1.12 with the docker driver');
    expect(note).toHaveTextContent('Nothing here creates a provider');
  });

  it('marks the sandbox as the agent, so that its page offers to start it', () => {
    mockTemplate = asTemplate();
    renderModal();
    submit();
    expect(sentRequest()).toMatchObject({
      labels: { 'console.openshell.ai/agent': 'opencode' },
      annotations: {
        'console.openshell.ai/display-name': 'OpenCode',
        'console.openshell.ai/command': '["opencode"]',
      },
    });
  });

  it('says nothing for a template that is not an agent', () => {
    mockTemplate = {
      metadata: { id: 't', name: 'gpu', createdAtMs: 0, resourceVersion: 1 },
      spec: { workload: { image: 'img' } },
    };
    renderModal();
    expect(screen.queryByTestId('from-template-agent')).toBeNull();
    submit();
    expect(sentRequest().labels).toBeUndefined();
    expect(sentRequest().annotations).toBeUndefined();
  });
});
