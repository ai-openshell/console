import type {
  CreateSandboxTemplateRequest,
  Provider,
  ProviderProfile,
  Sandbox,
  SandboxTemplate,
} from '../types';
import { profileForProvider } from '../utils/providerProfiles';
import {
  resolveChoice,
  type AgentChoice,
  type ProviderBinding,
} from './catalog';
import type { Starter } from './starters';

export const AGENT_LABEL = 'console.openshell.ai/kind';
export const SANDBOX_AGENT_LABEL = 'console.openshell.ai/agent';
export const AGENT_ANNOTATIONS = {
  displayName: 'console.openshell.ai/display-name',
  description: 'description',
  command: 'console.openshell.ai/command',
  starter: 'console.openshell.ai/starter',
  agentId: 'console.openshell.ai/agent-id',
  bindingId: 'console.openshell.ai/binding-id',
  modelId: 'console.openshell.ai/model-id',
} as const;

export const starterTemplate = (
  starter: Starter,
  name: string = starter.id,
  displayName: string = starter.displayName,
  description: string = starter.description,
): CreateSandboxTemplateRequest => ({
  name,
  labels: { [AGENT_LABEL]: 'agent' },
  annotations: {
    [AGENT_ANNOTATIONS.displayName]: displayName,
    [AGENT_ANNOTATIONS.description]: description,
    [AGENT_ANNOTATIONS.command]: JSON.stringify(starter.command),
    [AGENT_ANNOTATIONS.starter]: starter.id,
  },
  spec: { workload: { image: starter.image } },
});

export const isStarterTemplate = (
  template: SandboxTemplate,
  starter: Starter,
): boolean =>
  !starter.hidden &&
  template.metadata.labels?.[AGENT_LABEL] === 'agent' &&
  template.metadata.annotations?.[AGENT_ANNOTATIONS.starter] === starter.id &&
  template.metadata.annotations?.[AGENT_ANNOTATIONS.command] ===
    JSON.stringify(starter.command) &&
  JSON.stringify(template.spec) ===
    JSON.stringify(starterTemplate(starter).spec);

// A provider must use the same workspace-scoped profile and grant the same
// executable paths and endpoint, not merely advertise a compatible name.
export const isStarterProfile = (
  profile: ProviderProfile | undefined,
  binding: ProviderBinding,
): boolean => {
  const expected = binding.profile;
  if (!profile || profile.scope !== 'workspace' || profile.id !== expected.id)
    return false;
  const credential = profile.credentials.find((item) =>
    item.envVars?.includes(binding.credentialEnv),
  );
  return (
    profile.category === expected.category &&
    profile.inferenceCapable === expected.inferenceCapable &&
    !profile.files?.length &&
    !profile.discovery &&
    profile.credentials.length === expected.credentials?.length &&
    credential?.name === expected.credentials?.[0]?.name &&
    credential.required === true &&
    credential.authStyle === expected.credentials?.[0]?.authStyle &&
    credential.headerName === expected.credentials?.[0]?.headerName &&
    !credential.refresh &&
    !credential.tokenGrant &&
    !credential.queryParam &&
    !credential.pathTemplate &&
    JSON.stringify(credential.envVars) ===
      JSON.stringify(expected.credentials?.[0]?.envVars) &&
    JSON.stringify(profile.binaries?.map((b) => b.path).sort()) ===
      JSON.stringify(expected.binaries?.map((b) => b.path).sort()) &&
    profile.networkEndpoints?.length === expected.networkEndpoints?.length &&
    profile.networkEndpoints?.every((endpoint, index) => {
      const rule = expected.networkEndpoints?.[index];
      return (
        endpoint.host === rule?.host &&
        endpoint.port === rule?.port &&
        endpoint.protocol === rule?.protocol &&
        endpoint.access === rule?.access &&
        endpoint.enforcement === rule?.enforcement &&
        !endpoint.rules?.length &&
        !endpoint.denyRules?.length &&
        !endpoint.allowedIps?.length &&
        !endpoint.allowUninspectedCredentials &&
        !endpoint.requestBodyCredentialRewrite &&
        !endpoint.websocketCredentialRewrite &&
        !endpoint.path
      );
    }) === true
  );
};

export const isStarterProvider = (
  provider: Provider,
  profiles: ProviderProfile[],
  binding: ProviderBinding,
  workspace: string,
): boolean =>
  provider.profileWorkspace === workspace &&
  isStarterProfile(profileForProvider(profiles, provider), binding) &&
  (provider.credentialNames ?? []).includes(binding.credentialEnv) &&
  !Object.keys(provider.config ?? {}).length;

export const choiceAnnotations = ({
  starter,
  binding,
  model,
}: AgentChoice) => ({
  [AGENT_ANNOTATIONS.agentId]: starter.id,
  [AGENT_ANNOTATIONS.bindingId]: binding.id,
  [AGENT_ANNOTATIONS.modelId]: model.id,
});

export const recordedChoice = (sandbox: Sandbox): AgentChoice | undefined => {
  const annotations = sandbox.metadata.annotations ?? {};
  if (
    !annotations[AGENT_ANNOTATIONS.agentId] ||
    !annotations[AGENT_ANNOTATIONS.bindingId] ||
    !annotations[AGENT_ANNOTATIONS.modelId]
  )
    return undefined;
  return resolveChoice(
    annotations[AGENT_ANNOTATIONS.agentId],
    annotations[AGENT_ANNOTATIONS.bindingId],
    annotations[AGENT_ANNOTATIONS.modelId],
  );
};

export const matchesAgentSandbox = (
  sandbox: Sandbox,
  choice: AgentChoice,
  provider: Provider | undefined,
  profiles: ProviderProfile[],
  workspace: string,
): boolean =>
  sandbox.spec.image === choice.starter.image &&
  sandbox.metadata.annotations?.[AGENT_ANNOTATIONS.command] ===
    JSON.stringify(choice.starter.command) &&
  sandbox.spec.providers?.length === 1 &&
  !!provider &&
  sandbox.spec.providers[0] === provider.metadata.name &&
  isStarterProvider(provider, profiles, choice.binding, workspace);

export const starterEnvironment = ({
  starter,
  binding,
  model,
}: AgentChoice): Record<string, string> => {
  if (
    starter.launch.kind !== 'opencode' ||
    binding.protocol !== 'openai-chat-completions'
  )
    throw new Error('Unsupported agent launch configuration');
  const config = {
    $schema: 'https://opencode.ai/config.json',
    autoupdate: false,
    share: 'disabled',
    provider: {
      openshell: {
        npm: '@ai-sdk/openai-compatible',
        name: 'OpenShell provider',
        options: {
          baseURL: binding.baseUrl,
          apiKey: `{env:${binding.credentialEnv}}`,
        },
        models: {
          [model.id]: {
            name: model.id,
            limit: { context: model.contextLimit, output: model.outputLimit },
          },
        },
      },
    },
    model: `openshell/${model.id}`,
    small_model: `openshell/${model.id}`,
  };
  return {
    ...starter.launch.environment,
    OPENCODE_CONFIG_CONTENT: JSON.stringify(config),
  };
};
