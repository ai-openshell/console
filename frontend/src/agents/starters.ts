// The agent starters the console ships: each is one JSON file in
// ./starters, read by New agent (#169) and by the check that runs every
// starter on the gateway release the branch pins
// (scripts/starters/verify.mjs, .github/workflows/starters.yml). What each
// field means, and how a starter is checked, is in docs/agent-starters.md.
//
// A starter is offered in New agent only when it is not hidden, and a
// starter that is not hidden is checked. So one that fails the check is
// either fixed or hidden, with the reason, before its change can merge.

import type {
  ImportProfileRequest,
  NetworkPolicyRule,
  SandboxPolicy,
} from '../types';
import agentSandboxPolicyJson from './agentSandboxPolicy.json';
import opencode from './starters/opencode.json';

export type StarterCheck = {
  // The API the agent calls its model with. The stand-in model speaks the
  // OpenAI chat completions API, so that is the one value there is.
  api: 'openai';
  // One non-interactive prompt, run as a command in the sandbox.
  prompt: string[];
};

export type Starter = {
  id: string;
  displayName: string;
  description: string;
  image: string;
  // The command that starts the agent in its sandbox's terminal.
  command: string[];
  // What the terminal sets when it starts the agent. A value may hold
  // {{baseUrl}}, {{model}} and {{credentialEnv}}, which New agent fills from
  // the chosen provider (see STARTER_PLACEHOLDERS).
  environment?: Record<string, string>;
  // Network rules the agent needs beyond its model endpoint, added to the
  // console's default agent policy.
  networkPolicies?: Record<string, NetworkPolicyRule>;
  // The provider profile the starter bundles: imported into the workspace,
  // and the type of the provider that holds the model key.
  profile: ImportProfileRequest;
  check: StarterCheck;
  // Why New agent does not offer it, when it does not. A hidden starter is
  // not checked.
  hidden?: string;
};

// The placeholders a starter's environment may hold.
export const STARTER_PLACEHOLDERS = [
  'baseUrl',
  'model',
  'credentialEnv',
] as const;

// JSON imports are typed loosely (a string where the profile wants one of
// its categories); the shape is held by agents/__tests__/starters.spec.ts.
export const STARTERS: Starter[] = [opencode as Starter];

// The starters New agent offers.
export const offeredStarters = (): Starter[] =>
  STARTERS.filter((starter) => !starter.hidden);

// The policy an agent's sandbox is created with: the console's default for a
// new sandbox (policyTemplates' "Locked down"), kept as JSON so that the
// starter check sends the same one.
export const agentSandboxPolicy = (starter?: Starter): SandboxPolicy => {
  const base = JSON.parse(
    JSON.stringify(agentSandboxPolicyJson),
  ) as SandboxPolicy;
  return {
    ...base,
    networkPolicies: {
      ...(base.networkPolicies ?? {}),
      ...(starter?.networkPolicies ?? {}),
    },
  };
};
