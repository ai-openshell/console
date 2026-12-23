export default {
  title: 'New agent',
  description:
    'Choose a verified agent and a model provider. Console creates the required resources and opens the agent when its sandbox is ready.',
  noStarters: 'No verified agent starters are available.',
  loading: 'Loading agent choices',
  loadFailed: "Couldn't load agent choices",
  conflict: 'Existing resource conflict',
  profileConflict:
    'The workspace has a changed OpenCode profile. Resolve it in Provider profiles before creating an agent.',
  templateConflict:
    'The workspace has a different template named opencode. Rename or remove it in Templates before using the built-in starter.',
  agent: 'Agent',
  chooseAgent: 'Choose an agent',
  provider: 'Model provider',
  chooseProvider: 'Choose a model provider',
  selectAgentFirst: 'Select an agent first',
  providerBeforeAgentHelp: 'Choose an agent to see compatible model providers.',
  providerHelp: 'Choose an existing provider or add a new API key.',
  providerType: 'Provider service',
  model: 'Model',
  default: 'default',
  defaultModel: 'Default model',
  newProviderFor: 'Add a new {{provider}} API key',
  newProvider: 'Add an OpenAI API key',
  apiKey: 'OpenAI API key',
  create: 'Create agent',
  advanced: 'Advanced settings',
  cancel: 'Cancel',
  enterKeyFirst:
    'Enter an OpenAI API key before saving a provider for Advanced settings.',
  saveProviderFirst:
    'Save the provider explicitly before opening Advanced settings.',
  saveProvider: 'Save provider for Advanced settings',
  createFailed: "Couldn't create agent",
  sandboxCreated:
    'Sandbox created. If startup failed, open it to inspect or start the agent.',
  retryOpening: 'Retry opening existing sandbox',
  readinessFailed: 'Sandbox stopped before it was ready ({{phase}}).',
  readinessTimeout:
    'The sandbox did not become ready within ten minutes. Open it to inspect its status.',
  step: {
    profile: 'Checking OpenCode provider profile…',
    provider: 'Checking or adding provider…',
    template: 'Checking or adding template…',
    sandbox: 'Creating sandbox…',
    ready: 'Waiting for sandbox to be ready…',
  },
  startAgent: 'Start {{agent}}',
  startingAgent: 'Starting {{agent}}…',
  newAgentSession: 'New {{agent}} session',
  sandboxMustRun: 'The sandbox must be running before you can start {{agent}}.',
  agentUnavailable:
    'The recorded agent, model or provider no longer matches a verified choice. Check the attached provider and profile before starting it.',
  terminalUnavailable: 'Start the sandbox to open a terminal.',
  replaceSessionTitle: 'Replace terminal session?',
  replaceSessionBody:
    'This closes the current terminal session and starts a new OpenCode session. Unsaved work in the current session may be lost.',
  confirmNewSession: 'Start new session',
  cancelReplace: 'Cancel',
  startAgentHelp:
    'Automatic launch instructions do not survive a page refresh. Start a new OpenCode session explicitly.',
  templateSource: 'Template source',
  blankTemplate: 'Blank template',
  starterTemplate: 'Start from OpenCode',
  displayName: 'Display name',
  templateDescription: 'Description',
  verifiedTemplateHelp:
    'Only the name and description can change while keeping the checked OpenCode setup. For other settings, use a blank template.',
} as const;
