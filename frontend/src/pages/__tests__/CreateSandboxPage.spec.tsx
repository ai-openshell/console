import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

import CreateSandboxPage from '../CreateSandboxPage';
import type {
  CreateSandboxFromTemplateRequest,
  CreateSandboxRequest,
  DefaultSandboxImage,
} from '../../types';

// These drive the real form state (useCreateSandboxForm) through the page, so
// what they assert is the request the gateway is sent, and the policy file
// the person sees beside the form.

// The two create requests, as the gateway answers them. By default an
// answer never comes, as for a create still in flight.
type Answer = { metadata: { name: string } };
const inFlight = () => new Promise<Answer>(() => undefined);
const mockCreate = jest.fn<Promise<Answer>, unknown[]>(inFlight);
const mockCreateFromTemplate = jest.fn<Promise<Answer>, unknown[]>(inFlight);
const mockAddSuccess = jest.fn();
const mockAddAlert = jest.fn();
let mockFlags = { settings: true };
// What the operator stated as the default image, if anything.
let mockDefaultImage: DefaultSandboxImage | undefined;
let mockTemplatesError = false;

// The create goes through the real mutation (the approval mode is written by
// it), down to the request functions.
jest.mock('../../api/sandboxes', () => ({
  createSandbox: (...args: unknown[]) => mockCreate(...args),
}));

// The workspace's templates: one that names its image and says what it is
// for, and one of the default image.
const mockTemplates = [
  {
    metadata: {
      name: 'gpu-notebook',
      id: 't1',
      createdAtMs: 0,
      resourceVersion: 1,
      annotations: { description: 'Jupyter with CUDA, for the ML team.' },
    },
    spec: {
      workload: {
        image: 'registry.example.com/ml/notebook:2',
        environment: { HF_HOME: '/sandbox/hf' },
        resources: { cpu: '4', memory: '16Gi', gpu: { count: 1 } },
      },
    },
  },
  {
    metadata: { name: 'small', id: 't2', createdAtMs: 0, resourceVersion: 1 },
    spec: { workload: { resources: { cpu: '500m' } } },
  },
];

jest.mock('../../api/templates', () => ({
  useTemplates: jest.fn(() =>
    mockTemplatesError
      ? { data: undefined, isError: true }
      : { data: mockTemplates, isError: false },
  ),
  createSandboxFromTemplate: (...args: unknown[]) =>
    mockCreateFromTemplate(...args),
}));

const mockProviders = [
  {
    metadata: { name: 'claude', id: 'p1', createdAtMs: 0, resourceVersion: 1 },
    type: 'claude-code',
    credentialKeys: [],
    configKeys: [],
  },
  {
    metadata: { name: 'gh', id: 'p2', createdAtMs: 0, resourceVersion: 1 },
    type: 'github',
    // Its profile is the workspace's own, which is where it is looked up.
    profileWorkspace: 'team-a',
    credentialKeys: [],
    configKeys: [],
  },
];

const mockProfiles = [
  {
    id: 'claude-code',
    displayName: 'Claude Code',
    scope: 'platform',
    endpoints: ['api.anthropic.com:443'],
    binaries: [{ path: '/usr/local/bin/claude' }],
    inferenceCapable: true,
    resourceVersion: 1,
  },
  {
    id: 'github',
    displayName: 'GitHub',
    scope: 'workspace',
    endpoints: ['api.github.com:443'],
    binaries: [{ path: '/usr/bin/gh' }],
    inferenceCapable: false,
    resourceVersion: 5,
  },
];

jest.mock('../../api/providers', () => ({
  useProviders: jest.fn(() => ({ data: mockProviders })),
  useProviderProfiles: jest.fn(() => ({ data: mockProfiles })),
}));

jest.mock('../../api/auth', () => ({
  useFeatureFlags: jest.fn(() => mockFlags),
  useDefaultSandboxImage: jest.fn(() => mockDefaultImage),
}));

jest.mock('../../api/rbac', () => ({
  useWorkspaceRole: jest.fn(() => ({ isWorkspaceAdmin: true })),
}));

// The approval mode is written through the real settings client, down to the
// HTTP helper.
jest.mock('../../api/client', () => ({
  get: jest.fn(),
  put: jest.fn(),
  del: jest.fn(),
}));

jest.mock('../../app/AlertContext', () => ({
  useAlerts: jest.fn(() => ({
    addAlert: mockAddAlert,
    addSuccess: mockAddSuccess,
    addDanger: jest.fn(),
  })),
}));

// The code editor is a textarea here: what it is given and what it reports.
jest.mock('@patternfly/react-code-editor', () => ({
  Language: { json: 'json', yaml: 'yaml' },
  CodeEditor: ({
    code,
    onCodeChange,
    'data-testid': testId,
  }: {
    code: string;
    onCodeChange?: (value: string) => void;
    'data-testid'?: string;
  }) => (
    <textarea
      data-testid={testId}
      value={code}
      onChange={(event) => onCodeChange?.(event.target.value)}
    />
  ),
}));

import { put } from '../../api/client';
const mockPut = put as jest.Mock;

const onCreated = jest.fn();
const onCancel = jest.fn();

const queryClient = new QueryClient();

const page = () => (
  <QueryClientProvider client={queryClient}>
    <MemoryRouter>
      <CreateSandboxPage
        workspace="team-a"
        onCreated={onCreated}
        onCancel={onCancel}
      />
    </MemoryRouter>
  </QueryClientProvider>
);

const renderPage = () => render(page());

const type = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });

const goTo = (step: string) => {
  const nav = document.querySelector('.pf-v6-c-wizard__nav');
  if (!nav) throw new Error('the wizard has no navigation');
  fireEvent.click(
    within(nav as HTMLElement).getByRole('button', { name: step }),
  );
};

// Adds one value to a list input: typed, then Enter.
const addToList = (testId: string, value: string) => {
  const input = screen.getByTestId(`${testId}-input`);
  fireEvent.change(input, { target: { value } });
  fireEvent.keyDown(input, { key: 'Enter' });
};

const listValues = (testId: string) =>
  Array.from(document.querySelectorAll(`[data-testid^="${testId}-item-"]`)).map(
    (item) => item.textContent,
  );

const openFile = () => {
  if (!screen.queryByTestId('sandbox-policy-panel')) {
    fireEvent.click(screen.getByTestId('sandbox-policy-toggle'));
  }
  return screen.getByTestId('sandbox-policy-input') as HTMLTextAreaElement;
};

// The request the form sent on its one and only submit.
// The mutation sends it a moment after the click.
const sentRequest = async (): Promise<CreateSandboxRequest> => {
  await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
  const [workspace, request] = mockCreate.mock.calls[0] as [
    string,
    CreateSandboxRequest,
  ];
  expect(workspace).toBe('team-a');
  return request;
};

const reviewAndCreate = () => {
  goTo('Review');
  fireEvent.click(screen.getByTestId('create-sandbox-submit'));
};

// Opens the "Start from" field, and chooses from it by the start of an
// entry's name.
const openStartFrom = () =>
  fireEvent.click(screen.getByTestId('sandbox-start-from-toggle'));
const startFrom = (entry: string) => {
  openStartFrom();
  fireEvent.click(
    screen.getByRole('option', { name: new RegExp(`^${entry}`) }),
  );
};

beforeEach(() => {
  jest.clearAllMocks();
  mockCreate.mockImplementation(inFlight);
  mockCreateFromTemplate.mockImplementation(inFlight);
  mockFlags = { settings: true };
  mockDefaultImage = undefined;
  mockTemplatesError = false;
});

describe('CreateSandboxPage basics', () => {
  it('asks for the name first, then what to start from and the providers', () => {
    renderPage();
    const fields = Array.from(
      document.querySelectorAll(
        '[data-testid="sandbox-name-input"], [data-testid="sandbox-start-from"], [data-testid="sandbox-providers-input"]',
      ),
    ).map((field) => field.getAttribute('data-testid'));
    expect(fields).toEqual([
      'sandbox-name-input',
      'sandbox-start-from',
      'sandbox-providers-input',
    ]);
  });

  it('creates from the first step with the defaults: the quick path', async () => {
    renderPage();
    fireEvent.click(screen.getByTestId('create-sandbox-review'));
    fireEvent.click(screen.getByTestId('create-sandbox-submit'));

    const request = await sentRequest();
    expect(request.name).toBeUndefined();
    expect(request.image).toBeUndefined();
    expect(request.policy.version).toBe(1);
    expect(request.policy.filesystem?.readWrite).toEqual([
      '/sandbox',
      '/tmp',
      '/dev/null',
    ]);
  });

  it('attaches the providers chosen in the select', async () => {
    renderPage();
    fireEvent.click(screen.getByTestId('sandbox-providers-input'));
    fireEvent.click(screen.getByText('claude (claude-code)'));
    expect(
      screen.getByTestId('sandbox-provider-chip-claude'),
    ).toBeInTheDocument();
    reviewAndCreate();
    expect((await sentRequest()).providers).toEqual(['claude']);
  });
});

describe('CreateSandboxPage policy: the form and the file are one policy', () => {
  it('writes a host added in the form into the file and the request', async () => {
    renderPage();
    goTo('Network access');
    fireEvent.click(screen.getByTestId('sandbox-add-host'));
    type('add-host-host', 'pypi.org');
    addToList('add-host-programs', '/usr/bin/pip');
    fireEvent.click(screen.getByTestId('add-host-submit'));

    expect(screen.getByTestId('sandbox-allowed-table')).toHaveTextContent(
      'pypi.org:443, read-only',
    );
    expect(openFile().value).toContain('host: pypi.org');
    reviewAndCreate();
    const [rule] = Object.values(
      (await sentRequest()).policy.networkPolicies ?? {},
    );
    expect(rule?.binaries).toEqual([
      { path: '/usr/bin/curl' },
      { path: '/usr/bin/pip' },
    ]);
    expect(rule?.endpoints?.[0]).toMatchObject({
      host: 'pypi.org',
      port: 443,
      access: 'NETWORK_ACCESS_PRESET_READ_ONLY',
    });
  });

  it('keeps an edit the form has no field for, names it, and sends it', async () => {
    renderPage();
    const file = openFile();
    fireEvent.change(file, {
      target: {
        value: file.value.replace(
          'include_workdir: true',
          'include_workdir: false',
        ),
      },
    });
    goTo('Files');
    expect(screen.getByTestId('sandbox-policy-extras')).toHaveTextContent(
      'the working directory is not writable',
    );

    // A change made in the form afterwards leaves the edit in place.
    addToList('sandbox-fs-rw', '/data');
    expect(listValues('sandbox-fs-rw')).toContain('/data');
    expect(openFile().value).toContain('include_workdir: false');
    expect(openFile().value).toContain('- /data');

    reviewAndCreate();
    const { filesystem } = (await sentRequest()).policy;
    expect(filesystem?.includeWorkdir).toBeFalsy();
    expect(filesystem?.readWrite).toContain('/data');
  });

  it('shows a host written in the file in the form', () => {
    renderPage();
    const file = openFile();
    fireEvent.change(file, {
      target: {
        value: `${file.value.replace(/network_policies: \{\}\n?/, '')}network_policies:
  docs:
    name: docs
    endpoints:
      - host: docs.example.com
        port: 443
    binaries:
      - path: /usr/bin/curl
`,
      },
    });
    goTo('Network access');
    expect(screen.getByTestId('sandbox-rule-docs')).toHaveTextContent(
      'docs.example.com:443',
    );
  });

  it('locks the form and refuses to create while the file is not a policy', () => {
    renderPage();
    fireEvent.change(openFile(), { target: { value: 'version: 2\n' } });
    expect(screen.getByTestId('sandbox-policy-error')).toHaveTextContent(
      'unsupported policy version 2',
    );
    goTo('Network access');
    expect(
      screen.getByTestId('sandbox-policy-file-broken'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('sandbox-add-host')).toBeDisabled();
    goTo('Review');
    expect(screen.getByTestId('create-sandbox-submit')).toBeDisabled();
  });

  it('removes a path with its label, and the file follows', () => {
    renderPage();
    goTo('Files');
    fireEvent.click(screen.getByRole('button', { name: 'Remove /tmp' }));
    expect(listValues('sandbox-fs-rw')).toEqual(['/sandbox', '/dev/null']);
    expect(openFile().value).not.toContain('- /tmp');
  });

  it('marks a path that is not absolute', () => {
    renderPage();
    goTo('Files');
    addToList('sandbox-fs-ro', 'opt');
    expect(screen.getByTestId('sandbox-fs-help')).toHaveTextContent(
      'Enter a full path, starting with /.',
    );
  });

  it('blocks the create for a path that is not absolute, and leads back to Files', () => {
    renderPage();
    goTo('Files');
    addToList('sandbox-fs-ro', 'opt');
    goTo('Review');
    expect(screen.getByTestId('review-files-error')).toBeInTheDocument();
    expect(screen.getByTestId('create-sandbox-submit')).toBeDisabled();
    fireEvent.click(screen.getByTestId('review-go-to-files'));
    expect(screen.getByTestId('sandbox-fs-help')).toBeInTheDocument();
  });

  it('lists the read-only paths on the review, not only their number', () => {
    renderPage();
    goTo('Review');
    const files = screen.getByTestId('review-files');
    expect(files).toHaveTextContent('Read-write: /sandbox, /tmp');
    expect(files).toHaveTextContent('Read-only: /bin, /usr, /lib');
  });
});

// The network step says what is allowed before it asks for anything: one
// table of the providers' hosts and the hosts added here.
describe('CreateSandboxPage network access: what the sandbox can reach', () => {
  const pickProvider = (label: string) => {
    fireEvent.click(screen.getByTestId('sandbox-providers-input'));
    fireEvent.click(screen.getByText(label));
  };

  it('says nothing is allowed, and that nothing is required, to start with', () => {
    renderPage();
    goTo('Network access');
    expect(screen.getByTestId('sandbox-network-intro')).toHaveTextContent(
      'Optional. The sandbox can reach only the endpoints below.',
    );
    expect(screen.getByTestId('sandbox-allowed-empty')).toHaveTextContent(
      'None. The sandbox starts with no network access.',
    );
    expect(
      screen.queryByTestId('sandbox-allowed-table'),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('sandbox-add-host')).toBeEnabled();
  });

  it('lists the hosts of the chosen providers with their programs, and who allows them', async () => {
    renderPage();
    pickProvider('claude (claude-code)');
    pickProvider('gh (github)');
    goTo('Network access');
    const rows = within(screen.getByTestId('sandbox-allowed-table'))
      .getAllByRole('row')
      .slice(1)
      .map((row) =>
        within(row)
          .getAllByRole('cell')
          .slice(0, 3)
          .map((cell) => cell.textContent),
      );
    expect(rows).toEqual([
      ['api.anthropic.com:443', '/usr/local/bin/claude', 'Provider claude'],
      ['api.github.com:443', '/usr/bin/gh', 'Provider gh'],
    ]);
    // They are the profiles', not the policy file's: nothing to edit here.
    expect(
      within(screen.getByTestId('sandbox-allowed-provider-claude')).queryByRole(
        'button',
      ),
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId('sandbox-allowed-provider-help'),
    ).toHaveTextContent('remove the provider on Basics');
    // And they are not sent as policy.
    reviewAndCreate();
    expect((await sentRequest()).policy.networkPolicies).toBeUndefined();
  });
});

describe('CreateSandboxPage run and resources', () => {
  it('sends none of the options when they are left alone', async () => {
    renderPage();
    reviewAndCreate();
    const request = await sentRequest();
    for (const option of [
      'environment',
      'annotations',
      'labels',
      'logLevel',
      'command',
      'tty',
      'runtimeClassName',
      'driverConfig',
      'serviceExposures',
      'cpu',
      'memory',
      'gpuCount',
    ] as const) {
      expect(request[option]).toBeUndefined();
    }
  });

  it('sends the command as an argv with its terminal, and the environment', async () => {
    renderPage();
    goTo('Run');
    type('sandbox-command-input', 'sh\n-c\nexec sleep infinity');
    fireEvent.click(screen.getByTestId('sandbox-tty'));
    fireEvent.click(screen.getByTestId('sandbox-env-add'));
    type('sandbox-env-key-0', 'MODE');
    type('sandbox-env-value-0', 'test');
    reviewAndCreate();

    const request = await sentRequest();
    expect(request.command).toEqual(['sh', '-c', 'exec sleep infinity']);
    expect(request.tty).toBe(true);
    expect(request.environment).toEqual({ MODE: 'test' });
  });

  it('marks Run and blocks the create for a value without a name', () => {
    renderPage();
    goTo('Run');
    fireEvent.click(screen.getByTestId('sandbox-env-add'));
    type('sandbox-env-value-0', 'orphan');
    expect(screen.getByTestId('sandbox-env-help')).toHaveTextContent(
      'Every value needs a name',
    );
    goTo('Review');
    expect(screen.getByText('Fix a field on the Run step')).toBeInTheDocument();
    expect(screen.getByTestId('create-sandbox-submit')).toBeDisabled();
  });

  it('sends resources, labels and the platform options', async () => {
    renderPage();
    goTo('Resources');
    type('sandbox-cpu-input', '2');
    type('sandbox-memory-input', '4Gi');
    type('sandbox-gpu-input', '1');
    fireEvent.click(
      screen.getByText('Labels, annotations and platform options'),
    );
    fireEvent.click(screen.getByTestId('sandbox-label-add'));
    type('sandbox-label-key-0', 'team');
    type('sandbox-label-value-0', 'ml');
    type('sandbox-log-level-select', 'debug');
    type('sandbox-runtime-class-input', ' kata ');
    type(
      'sandbox-driver-config-input',
      '{"kubernetes": {"pod": {"node_selector": {"pool": "gpu"}}}}',
    );
    reviewAndCreate();

    const request = await sentRequest();
    expect(request).toMatchObject({
      cpu: '2',
      memory: '4Gi',
      gpuCount: 1,
      labels: { team: 'ml' },
      logLevel: 'debug',
      runtimeClassName: 'kata',
      driverConfig: { kubernetes: { pod: { node_selector: { pool: 'gpu' } } } },
    });
  });

  it('opens the advanced options by itself around a value to correct', () => {
    renderPage();
    goTo('Resources');
    fireEvent.click(
      screen.getByText('Labels, annotations and platform options'),
    );
    type('sandbox-driver-config-input', '{not json');
    // Folding the section does not hide the field that needs correcting.
    fireEvent.click(
      screen.getByText('Labels, annotations and platform options'),
    );
    expect(screen.getByTestId('sandbox-driver-config-help')).toHaveTextContent(
      /^Invalid JSON: /,
    );
  });
});

describe('CreateSandboxPage approval mode and the create itself', () => {
  const created = { metadata: { name: 'brave-otter' } };
  const settingsPath =
    '/api/v1/workspaces/team-a/sandboxes/brave-otter/settings';

  beforeEach(() => {
    // The gateway accepts the create and answers with the sandbox, whose name
    // it generated.
    mockCreate.mockResolvedValue(created);
  });

  it('writes nothing for manual, the default, and goes to the sandbox', async () => {
    renderPage();
    reviewAndCreate();
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('brave-otter'));
    expect(mockPut).not.toHaveBeenCalled();
    expect(mockAddSuccess).toHaveBeenCalledWith('Sandbox created');
  });

  it('sets auto on the created sandbox once it exists', async () => {
    mockPut.mockResolvedValue({ updated: true, settingsRevision: 1 });
    renderPage();
    goTo('Run');
    type('sandbox-approval-mode', 'auto');
    reviewAndCreate();
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('brave-otter'));
    expect(mockPut).toHaveBeenCalledWith(settingsPath, {
      key: 'proposal_approval_mode',
      value: 'auto',
    });
    expect(await sentRequest()).not.toHaveProperty('approvalMode');
  });

  it('keeps the sandbox and says so when the setting is refused', async () => {
    mockPut.mockRejectedValue(new Error('managed globally'));
    renderPage();
    goTo('Run');
    type('sandbox-approval-mode', 'auto');
    reviewAndCreate();

    const notice = await screen.findByTestId('approval-mode-failure');
    expect(notice).toHaveTextContent(
      'Sandbox "brave-otter" was created, but its approval mode was not set',
    );
    expect(onCreated).not.toHaveBeenCalled();
    // The form is gone: submitting again would create a second sandbox.
    expect(
      screen.queryByTestId('create-sandbox-submit'),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('create-sandbox-done'));
    expect(onCreated).toHaveBeenCalledWith('brave-otter');
  });

  // The sidebar stays usable while the create is in flight, and TanStack
  // Query drops the callbacks given to mutate once the page has unmounted. The
  // approval mode is written by the mutation itself, so it does not depend on
  // the page still being open, and a toast tells the outcome.
  describe('when the page is left before the create finishes', () => {
    const leaveThenAnswer = async () => {
      let answer: (sandbox: Answer) => void = () => undefined;
      mockCreate.mockImplementation(
        () =>
          new Promise<Answer>((resolve) => {
            answer = resolve;
          }),
      );
      const { unmount } = renderPage();
      goTo('Run');
      type('sandbox-approval-mode', 'auto');
      reviewAndCreate();
      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
      unmount();
      await act(async () => answer(created));
    };

    it('still sets the approval mode, and says the sandbox was created', async () => {
      mockPut.mockResolvedValue({ updated: true, settingsRevision: 1 });
      await leaveThenAnswer();

      await waitFor(() =>
        expect(mockPut).toHaveBeenCalledWith(settingsPath, {
          key: 'proposal_approval_mode',
          value: 'auto',
        }),
      );
      await waitFor(() =>
        expect(mockAddSuccess).toHaveBeenCalledWith(
          'Sandbox "brave-otter" created',
        ),
      );
      // The page that was left does not take the person back to it.
      expect(onCreated).not.toHaveBeenCalled();
    });

    it('says so when the approval mode was refused', async () => {
      mockPut.mockRejectedValue(new Error('managed globally'));
      await leaveThenAnswer();

      await waitFor(() =>
        expect(mockAddAlert).toHaveBeenCalledWith(
          'Sandbox "brave-otter" was created, but its approval mode was not set. Set proposal_approval_mode to auto on its Settings tab.',
          'warning',
        ),
      );
      expect(mockAddSuccess).not.toHaveBeenCalled();
      expect(onCreated).not.toHaveBeenCalled();
    });
  });

  describe.each(['image', 'template'] as const)('%s create failure', (from) => {
    const startCreate = async () => {
      let rejectCreate: (reason: Error) => void = () => undefined;
      const createRequest =
        from === 'image' ? mockCreate : mockCreateFromTemplate;
      createRequest.mockImplementation(
        () =>
          new Promise<Answer>((_resolve, reject) => {
            rejectCreate = reject;
          }),
      );
      const view = renderPage();
      if (from === 'template') startFrom('gpu-notebook');
      reviewAndCreate();
      await waitFor(() => expect(createRequest).toHaveBeenCalledTimes(1));
      return { ...view, rejectCreate };
    };

    it('reports the gateway error after the wizard unmounts', async () => {
      const { unmount, rejectCreate } = await startCreate();
      unmount();
      await act(async () => rejectCreate(new Error('gateway rejected policy')));

      await waitFor(() =>
        expect(mockAddAlert).toHaveBeenCalledWith(
          "Couldn't create the sandbox: gateway rejected policy",
          'danger',
        ),
      );
      expect(mockAddAlert).toHaveBeenCalledTimes(1);
      expect(mockAddSuccess).not.toHaveBeenCalled();
      expect(mockPut).not.toHaveBeenCalled();
      expect(onCreated).not.toHaveBeenCalled();
    });

    it('shows only the inline error while the wizard stays open', async () => {
      const { rejectCreate } = await startCreate();
      await act(async () => rejectCreate(new Error('gateway rejected policy')));

      expect(
        await screen.findByTestId('create-sandbox-error'),
      ).toHaveTextContent('gateway rejected policy');
      expect(mockAddAlert).not.toHaveBeenCalled();
      expect(mockAddSuccess).not.toHaveBeenCalled();
      expect(mockPut).not.toHaveBeenCalled();
      expect(onCreated).not.toHaveBeenCalled();
    });
  });

  it('cannot be left while the create is in flight', async () => {
    mockCreate.mockImplementation(inFlight);
    renderPage();
    reviewAndCreate();

    await waitFor(() =>
      expect(screen.getByTestId('create-sandbox-submit')).toBeDisabled(),
    );
    expect(
      screen.queryByRole('button', { name: 'Cancel' }),
    ).not.toBeInTheDocument();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('is left with Cancel when nothing is in flight', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

// What a sandbox starts from is the first choice: the default image, one of
// the workspace's templates, or an image the person names. The form offers
// what the gateway and the workspace hold, and no list of its own.
describe('CreateSandboxPage: start from', () => {
  const created = { metadata: { name: 'brave-otter' } };
  const sentFromTemplate =
    async (): Promise<CreateSandboxFromTemplateRequest> => {
      await waitFor(() =>
        expect(mockCreateFromTemplate).toHaveBeenCalledTimes(1),
      );
      return mockCreateFromTemplate.mock
        .calls[0][1] as CreateSandboxFromTemplateRequest;
    };

  it('starts from the default, and says what is known when the operator stated none', async () => {
    renderPage();
    expect(screen.getByTestId('sandbox-start-from-toggle')).toHaveTextContent(
      'The default image',
    );
    expect(screen.getByTestId('start-from-default-unknown')).toHaveTextContent(
      'Set on the gateway.',
    );
    expect(
      screen.queryByTestId('start-from-default-image'),
    ).not.toBeInTheDocument();
    // What OpenShell's own default is, is behind the help icon.
    expect(screen.queryByText(/nvcr\.io/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('start-from-help'));
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'OpenShell uses nvcr.io/nvidia/base/ubuntu:24.04',
    );
    // No image field until a custom image is asked for.
    expect(screen.queryByTestId('sandbox-image-input')).not.toBeInTheDocument();
    reviewAndCreate();
    expect((await sentRequest()).image).toBeUndefined();
  });

  it('names the default image the operator stated, says what it holds, and sends it', async () => {
    mockDefaultImage = {
      image: 'registry.example.com/sandboxes/base:1.2',
      description: 'Ubuntu with git and Python.',
    };
    renderPage();
    expect(screen.getByTestId('start-from-default-image')).toHaveTextContent(
      'registry.example.com/sandboxes/base:1.2',
    );
    expect(
      screen.getByTestId('start-from-default-description'),
    ).toHaveTextContent('Ubuntu with git and Python.');
    goTo('Review');
    expect(screen.getByTestId('review-starts-from')).toHaveTextContent(
      'registry.example.com/sandboxes/base:1.2',
    );
    fireEvent.click(screen.getByTestId('create-sandbox-submit'));
    // What the card showed is what the sandbox runs, whatever the gateway's
    // own default is.
    expect((await sentRequest()).image).toBe(
      'registry.example.com/sandboxes/base:1.2',
    );
  });

  it('shows a pinned image by a short digest, and sends the whole of it', async () => {
    const digest = 'a'.repeat(64);
    mockDefaultImage = {
      image: `registry.example.com/base:1@sha256:${digest}`,
    };
    renderPage();
    const shown = screen.getByTestId('start-from-default-image');
    expect(shown).toHaveTextContent(
      'registry.example.com/base:1@sha256:aaaaaaaaaaaa…',
    );
    expect(shown).toHaveAttribute(
      'title',
      `registry.example.com/base:1@sha256:${digest}`,
    );
    reviewAndCreate();
    expect((await sentRequest()).image).toBe(
      `registry.example.com/base:1@sha256:${digest}`,
    );
  });

  it('is one field: the choices are listed when it is opened, each with what it is', () => {
    renderPage();
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    openStartFrom();
    const entries = screen
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(entries).toEqual([
      'The default imageSet on the gateway',
      'gpu-notebookJupyter with CUDA, for the ML team.',
      // A template without a description is known by its image, and one
      // without an image is one of the default image.
      'smallThe default image',
      expect.stringMatching(/^A custom image/),
    ]);
  });

  it('says under the field what the chosen template is and sets', () => {
    renderPage();
    startFrom('gpu-notebook');
    expect(screen.getByTestId('sandbox-start-from-toggle')).toHaveTextContent(
      'gpu-notebook (template)',
    );
    const details = screen.getByTestId('start-from-template-details');
    expect(details).toHaveTextContent('Jupyter with CUDA, for the ML team.');
    expect(details).toHaveTextContent(
      'Image registry.example.com/ml/notebook:2 · CPU 4, memory 16Gi, 1 GPU, sets HF_HOME',
    );
    startFrom('small');
    expect(screen.getByTestId('start-from-template-details')).toHaveTextContent(
      'Image the default image · CPU 500m',
    );
  });

  it('creates from a template with what a template does not hold, and nothing it does', async () => {
    mockCreateFromTemplate.mockResolvedValue(created);
    renderPage();
    type('sandbox-name-input', 'nb-1');
    startFrom('gpu-notebook');
    expect(screen.getByTestId('start-from-template-help')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sandbox-providers-input'));
    fireEvent.click(screen.getByText('claude (claude-code)'));

    // The environment and the resources are the template's: the form has no
    // fields for them.
    goTo('Run');
    expect(screen.getByTestId('sandbox-env-from-template')).toBeInTheDocument();
    type('sandbox-command-input', 'jupyter\nlab');
    goTo('Resources');
    expect(
      screen.getByTestId('sandbox-resources-from-template'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('sandbox-cpu-input')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('sandbox-log-level-select'),
    ).not.toBeInTheDocument();

    goTo('Review');
    expect(screen.getByTestId('review-starts-from')).toHaveTextContent(
      'Template gpu-notebook',
    );
    fireEvent.click(screen.getByTestId('create-sandbox-submit'));

    const request = await sentFromTemplate();
    expect(request).toMatchObject({
      name: 'nb-1',
      templateName: 'gpu-notebook',
      providers: ['claude'],
      command: ['jupyter', 'lab'],
    });
    expect(request.policy.version).toBe(1);
    expect(request).not.toHaveProperty('image');
    expect(request).not.toHaveProperty('cpu');
    expect(request).not.toHaveProperty('environment');
    expect(mockCreate).not.toHaveBeenCalled();
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('brave-otter'));
  });

  it('takes an image of one’s own, and resolves a community name', async () => {
    renderPage();
    startFrom('A custom image');
    type('sandbox-image-input', 'python');
    expect(screen.getByTestId('sandbox-image-help')).toHaveTextContent(
      'ghcr.io/nvidia/openshell-community/sandboxes/python:latest',
    );
    reviewAndCreate();
    expect((await sentRequest()).image).toBe(
      'ghcr.io/nvidia/openshell-community/sandboxes/python:latest',
    );
  });

  it('does not create from an image of one’s own that is not named', async () => {
    renderPage();
    startFrom('A custom image');
    type('sandbox-image-input', '   ');
    goTo('Review');
    expect(screen.getByTestId('review-image-error')).toHaveTextContent(
      'Enter an image',
    );
    expect(screen.getByTestId('create-sandbox-submit')).toBeDisabled();
    // Going back to the default is the way out, and what was typed is not sent.
    goTo('Basics');
    startFrom('The default image');
    reviewAndCreate();
    expect((await sentRequest()).image).toBeUndefined();
  });

  it('still offers the default and an image when the templates cannot be read', () => {
    mockTemplatesError = true;
    renderPage();
    expect(
      screen.getByTestId('start-from-templates-unavailable'),
    ).toBeInTheDocument();
    openStartFrom();
    expect(
      screen.getAllByRole('option').map((option) => option.textContent),
    ).toEqual([
      expect.stringMatching(/^The default image/),
      expect.stringMatching(/^A custom image/),
    ]);
  });

  it('has no list of agents, and nothing follows the create but the sandbox', async () => {
    mockCreate.mockResolvedValue(created);
    renderPage();
    expect(screen.queryByTestId('sandbox-preset')).not.toBeInTheDocument();
    reviewAndCreate();
    expect((await sentRequest()).labels).toBeUndefined();
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('brave-otter'));
    expect(onCreated).toHaveBeenCalledTimes(1);
  });
});
