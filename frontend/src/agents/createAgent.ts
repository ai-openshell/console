import { getSandbox } from '../api/sandboxes';
import {
  createProvider,
  getProvider,
  getProviderProfile,
  importProviderProfiles,
  listProviderProfiles,
} from '../api/providers';
import {
  createSandboxFromTemplate,
  createTemplate,
  getTemplate,
} from '../api/templates';
import type { Sandbox, SandboxTemplate } from '../types';
import { credentialStorageKey } from '../utils/providerCredentials';
import {
  AGENT_ANNOTATIONS,
  SANDBOX_AGENT_LABEL,
  choiceAnnotations,
  isStarterProfile,
  isStarterProvider,
  isStarterTemplate,
  starterTemplate,
} from './agents';
import { agentSandboxPolicy } from './starters';
import type { AgentChoice } from './catalog';

type Progress = 'profile' | 'provider' | 'template' | 'sandbox';

export type AgentAttempt = {
  choiceId: string;
  providerName: string;
  sandboxName: string;
  // Only accept an object with our name after an ambiguous write when that
  // write was actually attempted. A pre-existing object is never adopted.
  providerAttempted?: boolean;
  sandboxAttempted?: boolean;
  sandbox?: Sandbox;
};

export const newAgentAttempt = ({
  starter,
  binding,
  model,
}: AgentChoice): AgentAttempt => {
  const suffix = Math.random().toString(36).slice(2, 8);
  return {
    choiceId: `${starter.id}/${binding.id}/${model.id}`,
    providerName: `${binding.providerNamePrefix}-${suffix}`,
    sandboxName: `${starter.id}-${suffix}`,
  };
};

const readIfExists = async <T>(
  read: () => Promise<T>,
): Promise<T | undefined> => {
  try {
    return await read();
  } catch (error) {
    if ((error as { status?: number }).status === 404) return undefined;
    throw error;
  }
};

export type CreateAgentOptions = {
  workspace: string;
  choice: AgentChoice;
  template?: SandboxTemplate;
  providerName?: string;
  key?: string;
  attempt: AgentAttempt;
  onProgress?: (step: Progress) => void;
};

export const saveAgentProvider = async ({
  workspace,
  choice,
  providerName,
  key,
  attempt,
  onProgress,
}: CreateAgentOptions): Promise<string> => {
  const { binding } = choice;
  const profileId = binding.profile.id;
  if (
    attempt.choiceId !== `${choice.starter.id}/${binding.id}/${choice.model.id}`
  )
    throw new Error('Agent choice changed; start a new attempt.');
  onProgress?.('profile');
  let profiles = await listProviderProfiles(workspace);
  let profile = profiles.find(
    (item) => item.id === profileId && item.scope === 'workspace',
  );
  if (profile && !isStarterProfile(profile, binding)) {
    throw new Error(
      `Profile ${profileId} differs from the checked starter; it will not be replaced.`,
    );
  }
  if (!profile) {
    const imported = await importProviderProfiles(workspace, [binding.profile]);
    if (!imported.imported)
      throw new Error(`Profile ${profileId} could not be imported.`);
    profile = await getProviderProfile(workspace, profileId);
    if (!isStarterProfile(profile, binding))
      throw new Error(
        `Imported profile ${profileId} does not match the starter.`,
      );
    profiles = await listProviderProfiles(workspace);
  }

  onProgress?.('provider');
  const selectedProvider = providerName ?? attempt.providerName;
  if (providerName) {
    const provider = await getProvider(workspace, selectedProvider);
    if (!isStarterProvider(provider, profiles, binding, workspace)) {
      throw new Error(
        `Provider ${selectedProvider} is not compatible with the checked ${binding.displayName} profile.`,
      );
    }
  } else {
    const existing = await readIfExists(() =>
      getProvider(workspace, selectedProvider),
    );
    if (existing && !attempt.providerAttempted) {
      throw new Error(
        `Provider ${selectedProvider} already exists; choose another name.`,
      );
    }
    if (
      existing &&
      !isStarterProvider(existing, profiles, binding, workspace)
    ) {
      throw new Error(
        `Provider ${selectedProvider} is not compatible with the checked starter.`,
      );
    }
    if (!existing) {
      if (!key)
        throw new Error(
          `Enter the ${binding.credentialLabel} to resume provider creation.`,
        );
      const credential = profile.credentials.find((item) =>
        item.envVars?.includes(binding.credentialEnv),
      );
      if (!credential)
        throw new Error(
          `The ${binding.displayName} profile has no required credential.`,
        );
      attempt.providerAttempted = true;
      await createProvider(workspace, {
        name: selectedProvider,
        type: profileId,
        profileWorkspace: workspace,
        credentials: { [credentialStorageKey(credential)]: key },
      });
    }
  }
  return selectedProvider;
};

export const createAgent = async (
  options: CreateAgentOptions,
): Promise<Sandbox> => {
  const { workspace, choice, template, attempt, onProgress } = options;
  const { starter } = choice;
  const selectedProvider = await saveAgentProvider(options);

  onProgress?.('template');
  const templateName = template?.metadata.name ?? starter.id;
  const existingTemplate = await readIfExists(() =>
    getTemplate(workspace, templateName),
  );
  if (existingTemplate) {
    if (!isStarterTemplate(existingTemplate, starter)) {
      throw new Error(
        `Template ${templateName} differs from the checked starter; it will not be replaced.`,
      );
    }
  } else if (template) {
    throw new Error(
      `Template ${templateName} was removed. Select another template.`,
    );
  } else {
    await createTemplate(workspace, starterTemplate(starter));
  }

  onProgress?.('sandbox');
  if (attempt.sandbox) return attempt.sandbox;
  const existingSandbox = await readIfExists(() =>
    getSandbox(workspace, attempt.sandboxName),
  );
  if (existingSandbox) {
    if (
      !attempt.sandboxAttempted ||
      existingSandbox.metadata.labels?.[SANDBOX_AGENT_LABEL] !== templateName ||
      Object.entries(choiceAnnotations(choice)).some(
        ([key, value]) => existingSandbox.metadata.annotations?.[key] !== value,
      ) ||
      existingSandbox.spec.providers?.length !== 1 ||
      existingSandbox.spec.providers[0] !== selectedProvider
    ) {
      throw new Error(
        `Sandbox ${attempt.sandboxName} already exists; it will not be replaced.`,
      );
    }
    attempt.sandbox = existingSandbox;
    return existingSandbox;
  }
  attempt.sandboxAttempted = true;
  attempt.sandbox = await createSandboxFromTemplate(workspace, {
    name: attempt.sandboxName,
    templateName,
    providers: [selectedProvider],
    policy: agentSandboxPolicy(starter),
    labels: { [SANDBOX_AGENT_LABEL]: templateName },
    annotations: {
      [AGENT_ANNOTATIONS.displayName]:
        template?.metadata.annotations?.[AGENT_ANNOTATIONS.displayName] ??
        starter.displayName,
      [AGENT_ANNOTATIONS.command]: JSON.stringify(starter.command),
      ...choiceAnnotations(choice),
    },
  });
  return attempt.sandbox;
};
