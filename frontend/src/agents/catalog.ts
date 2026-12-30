import type { ImportProfileRequest } from '../types';
import { STARTERS, type Starter } from './starters';
import openai from './bindings/opencode-openai.json';

export type ModelChoice = {
  id: string;
  displayName: string;
  contextLimit: number;
  outputLimit: number;
};

export type ProviderBinding = {
  id: string;
  agentId: string;
  displayName: string;
  providerNamePrefix: string;
  baseUrl: string;
  credentialLabel: string;
  credentialEnv: string;
  protocol: 'openai-chat-completions';
  defaultModelId: string;
  models: ModelChoice[];
  profile: ImportProfileRequest;
  hidden?: string;
};

export type AgentChoice = {
  starter: Starter;
  binding: ProviderBinding;
  model: ModelChoice;
};

export const BINDINGS: ProviderBinding[] = [openai as ProviderBinding];

export const validateCatalog = (
  starters: Starter[],
  bindings: ProviderBinding[],
): string[] => {
  const problems: string[] = [];
  const agentIds = new Set<string>();
  const bindingIds = new Set<string>();
  for (const starter of starters) {
    if (!starter.id || agentIds.has(starter.id))
      problems.push(`duplicate or missing agent ${starter.id}`);
    agentIds.add(starter.id);
    if (starter.launch?.kind !== 'opencode' || !starter.check?.prompt?.length)
      problems.push(`${starter.id}: unknown launch or missing prompt`);
  }
  for (const binding of bindings) {
    if (!binding.id || bindingIds.has(binding.id))
      problems.push(`duplicate or missing binding ${binding.id}`);
    bindingIds.add(binding.id);
    if (!agentIds.has(binding.agentId))
      problems.push(`${binding.id}: unknown agent`);
    if (binding.protocol !== 'openai-chat-completions')
      problems.push(`${binding.id}: unknown verifier protocol`);
    const url = (() => {
      try {
        return new URL(binding.baseUrl);
      } catch {
        return null;
      }
    })();
    if (
      !url ||
      url.protocol !== 'https:' ||
      !binding.profile.networkEndpoints?.some(
        (endpoint) => endpoint.host === url.hostname && endpoint.port === 443,
      )
    )
      problems.push(`${binding.id}: endpoint does not match the profile`);
    if (
      binding.profile.credentials?.length !== 1 ||
      !binding.profile.credentials[0].envVars?.includes(binding.credentialEnv)
    )
      problems.push(`${binding.id}: credential does not match the profile`);
    if (
      !binding.profile.id ||
      !binding.providerNamePrefix ||
      !binding.credentialLabel
    )
      problems.push(`${binding.id}: missing profile or display metadata`);
    const modelIds = new Set<string>();
    for (const model of binding.models ?? []) {
      if (
        !model.id ||
        modelIds.has(model.id) ||
        !Number.isSafeInteger(model.contextLimit) ||
        model.contextLimit <= 0 ||
        !Number.isSafeInteger(model.outputLimit) ||
        model.outputLimit <= 0 ||
        model.outputLimit > model.contextLimit
      )
        problems.push(`${binding.id}: invalid model ${model.id}`);
      modelIds.add(model.id);
    }
    if (!modelIds.has(binding.defaultModelId))
      problems.push(`${binding.id}: missing default model`);
  }
  return problems;
};

export const offeredBindings = (starter: Starter): ProviderBinding[] =>
  BINDINGS.filter(
    (binding) =>
      binding.agentId === starter.id && !binding.hidden && !starter.hidden,
  );

export const resolveChoice = (
  agentId: string,
  bindingId: string,
  modelId: string,
): AgentChoice | undefined => {
  const starter = STARTERS.find((item) => item.id === agentId && !item.hidden);
  const binding = BINDINGS.find(
    (item) => item.id === bindingId && item.agentId === agentId && !item.hidden,
  );
  const model = binding?.models.find((item) => item.id === modelId);
  return starter &&
    binding &&
    model &&
    !validateCatalog([starter], [binding]).length
    ? { starter, binding, model }
    : undefined;
};

export const defaultChoice = (
  starter: Starter,
  binding: ProviderBinding,
): AgentChoice | undefined =>
  resolveChoice(starter.id, binding.id, binding.defaultModelId);
