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
  providerProfilesLink: 'Provider profiles',
  templateConflict:
    'The workspace has a different template named opencode. Rename or remove it in Templates before using the built-in starter.',
  adminSetupTitle: 'Ask a workspace admin to finish setup',
  adminSetupRequired:
    'An admin must add the verified starter template and a compatible model provider before you can create this agent.',
  existingProviderHelp:
    'Choose a compatible model provider already in this workspace.',
  selectVerified: 'Select a verified agent and provider.',
  choiceChanged: 'Agent choice changed; start a new attempt.',
  profileDiffers:
    'Profile {{name}} differs from the checked starter; it will not be replaced.',
  profileImportFailed: 'Profile {{name}} could not be imported.',
  importedProfileMismatch:
    'Imported profile {{name}} does not match the starter.',
  providerIncompatibleProfile:
    'Provider {{name}} is not compatible with the checked {{profile}} profile.',
  providerExists: 'Provider {{name}} already exists; choose another name.',
  providerIncompatibleStarter:
    'Provider {{name}} is not compatible with the checked starter.',
  keyRequired: 'Enter the {{label}} to resume provider creation.',
  requiredCredentialMissing:
    'The {{profile}} profile has no required credential.',
  templateDiffers:
    'Template {{name}} differs from the checked starter; it will not be replaced.',
  templateRemoved: 'Template {{name}} was removed. Select another template.',
  sandboxExists: 'Sandbox {{name}} already exists; it will not be replaced.',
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
  apiKeyHelp:
    'Required to create an agent or save its provider for Advanced settings.',
  startFromAgent: 'Start from {{agent}}',
  create: 'Create agent',
  advanced: 'Advanced settings',
  cancel: 'Cancel',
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
  templateSource: 'Template source',
  blankTemplate: 'Blank template',
  displayName: 'Display name',
  templateDescription: 'Description',
  verifiedTemplateHelp:
    'Only the name and description can change while keeping the checked OpenCode setup. For other settings, use a blank template.',
} as const;
