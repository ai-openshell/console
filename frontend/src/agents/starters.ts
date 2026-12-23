// The agent starters the console ships: each is one JSON file in
// ./starters, read by New agent (#169) and by the check that runs every
// starter on the gateway release the branch pins
// (scripts/starters/verify.mjs). What each field means, and how a starter
// is checked, is in docs/agent-starters.md.
//
// A starter is offered in New agent only when it is not hidden, and a
// starter that is not hidden is checked. So one that fails the check is
// either fixed or hidden, with the reason, before its change can merge.

import type { NetworkPolicyRule, SandboxPolicy } from '../types';
import agentSandboxPolicyJson from './agentSandboxPolicy.json';
import opencode from './starters/opencode.json';

export type Starter = {
  id: string;
  displayName: string;
  description: string;
  image: string;
  // The command that starts the agent in its sandbox's terminal.
  command: string[];
  launch: { kind: 'opencode'; environment: Record<string, string> };
  // Network rules the agent needs beyond its model endpoint, added to the
  // console's default agent policy.
  networkPolicies?: Record<string, NetworkPolicyRule>;
  check: { prompt: string[] };
  // Why New agent does not offer it, when it does not. A hidden starter is
  // not checked.
  hidden?: string;
};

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
