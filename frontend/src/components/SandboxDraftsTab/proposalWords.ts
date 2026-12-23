import { describeEndpoint } from '../policy/policyBuilder';
import type {
  NetworkEndpoint,
  NetworkPolicyRule,
  PolicyChunk,
  SandboxPolicy,
} from '../../types';

// A proposal as the person whose agent was blocked reads it: which program
// was stopped from reaching where, and what allowing it would let through.
// Everything here is read from the structured chunk the gateway returns
// (`binary`, `proposed_rule`, the current and candidate effective policies),
// never from the text of a log line, whose wording is not an interface. The
// words around these values are in the `sandboxes` catalog.

const programName = (path: string): string =>
  path.split('/').filter(Boolean).pop() ?? path;

const endpointTarget = (endpoint: NetworkEndpoint): string => {
  const ports = endpoint.ports?.length
    ? endpoint.ports
    : endpoint.port
      ? [endpoint.port]
      : [];
  return `${endpoint.host ?? '?'}${ports.length ? `:${ports.join(',')}` : ''}`;
};

export type ProposalHeadline = {
  // `curl`, or undefined when the proposal names no program.
  program?: string;
  // The full path, for the details.
  programPath?: string;
  // `pypi.org:443`, the first endpoint the rule names.
  target?: string;
  // How many more endpoints the rule names after the first.
  moreTargets: number;
  // The gateway saw the request denied (it counted hits), as opposed to a
  // proposal an agent in the sandbox submitted on its own.
  wasBlocked: boolean;
};

export const proposalHeadline = (chunk: PolicyChunk): ProposalHeadline => {
  const rule = chunk.proposedRule;
  const programPath =
    chunk.binary || (rule?.binaries ?? []).find((b) => b.path)?.path;
  const endpoints = (rule?.endpoints ?? []).filter((e) => e.host);
  return {
    program: programPath ? programName(programPath) : undefined,
    programPath,
    target: endpoints.length ? endpointTarget(endpoints[0]) : undefined,
    moreTargets: Math.max(0, endpoints.length - 1),
    wasBlocked: chunk.hitCount > 0,
  };
};

// What approving lets through: the programs the rule names and where they
// may go, each endpoint as the policy pages describe it. A rule that names
// no program admits nothing, since the gateway only admits a binary a rule
// names, and `programs` is then empty.
export type ProposalScope = { programs: string[]; where: string };

export const proposalScope = (
  chunk: PolicyChunk,
): ProposalScope | undefined => {
  const rule = chunk.proposedRule;
  const endpoints = rule?.endpoints ?? [];
  if (endpoints.length === 0) return undefined;
  return {
    programs: (rule?.binaries ?? []).map((b) => b.path ?? '').filter(Boolean),
    where: endpoints.map(describeEndpoint).join('; '),
  };
};

export type PolicyChange = {
  kind: 'adds' | 'changes' | 'removes';
  name: string;
  endpoints: string[];
  programs: string[];
};

const ruleSummary = (
  kind: PolicyChange['kind'],
  name: string,
  rule: NetworkPolicyRule,
): PolicyChange => ({
  kind,
  name: rule.name || name,
  endpoints: (rule.endpoints ?? []).map(describeEndpoint),
  programs: (rule.binaries ?? []).map((b) => b.path ?? '').filter(Boolean),
});

// The difference between what the sandbox enforces now and what it would
// enforce once the proposal is approved, rule by rule. The gateway sends
// both whole policies with each chunk; when it does not, the proposed rule
// is all that can be said.
export const proposalChanges = (chunk: PolicyChunk): PolicyChange[] => {
  const current: SandboxPolicy['networkPolicies'] =
    chunk.currentEffectivePolicy?.networkPolicies ?? {};
  const candidate = chunk.candidateEffectivePolicy?.networkPolicies;
  if (!candidate) {
    return chunk.proposedRule
      ? [ruleSummary('adds', chunk.ruleName ?? '', chunk.proposedRule)]
      : [];
  }
  const changes: PolicyChange[] = [];
  Object.entries(candidate).forEach(([name, rule]) => {
    const before = current?.[name];
    if (!before) changes.push(ruleSummary('adds', name, rule));
    else if (JSON.stringify(before) !== JSON.stringify(rule))
      changes.push(ruleSummary('changes', name, rule));
  });
  Object.entries(current ?? {}).forEach(([name, rule]) => {
    if (!candidate[name]) changes.push(ruleSummary('removes', name, rule));
  });
  return changes;
};

// Whether the host form (the one the create-sandbox wizard uses) can show
// this rule and save it back without losing anything: one endpoint, given as
// plain TCP or as REST with a read-only or read-write preset and no rules of
// its own. Anything else is edited as JSON.
export const isSimpleRule = (rule?: NetworkPolicyRule): boolean => {
  const endpoints = rule?.endpoints ?? [];
  if (endpoints.length !== 1) return false;
  const [endpoint] = endpoints;
  if (endpoint.rules?.length || endpoint.denyRules?.length) return false;
  if (!endpoint.protocol || endpoint.protocol === 'tcp') return true;
  return (
    endpoint.protocol === 'rest' &&
    (endpoint.access === 'NETWORK_ACCESS_PRESET_READ_ONLY' ||
      endpoint.access === 'NETWORK_ACCESS_PRESET_READ_WRITE')
  );
};
