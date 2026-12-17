// The policy of a sandbox about to be created, and the parts of it the
// create form edits: the network rules the sandbox gets on top of its
// providers, and the paths it may read and write. The policy itself is the
// one thing the form holds (as the text of its file, useCreateSandboxForm):
// each field reads its part of it and writes that part back, and leaves
// everything else as it was. A field the form has no input for, set in the
// file, therefore stays set, and policyExtras names it so it is not hidden.
//
// The starting point is upstream's restrictive default (basePolicy), which
// the gateway would not otherwise apply: a sandbox created without a policy
// falls back to the policy its image ships, and the community base image's is
// refused by gateway 0.1.6.

import { basePolicy } from './policyTemplates';
import type {
  NetworkEndpoint,
  NetworkPolicyRule,
  SandboxPolicy,
} from '../../types';

export const initialPolicy = (): SandboxPolicy => ({
  ...structuredCloneSafe(basePolicy),
  networkPolicies: {},
});

// basePolicy is shared; a policy that is edited gets its own copy.
const structuredCloneSafe = <T>(value: T): T =>
  JSON.parse(JSON.stringify(value)) as T;

export const rulesOf = (
  policy: SandboxPolicy,
): Record<string, NetworkPolicyRule> => policy.networkPolicies ?? {};

export const withRules = (
  policy: SandboxPolicy,
  rules: Record<string, NetworkPolicyRule>,
): SandboxPolicy => ({ ...policy, networkPolicies: rules });

// A name for a rule that no other rule of the policy has: `pypi_org`, then
// `pypi_org_2`.
export const freeRuleName = (
  rules: Record<string, NetworkPolicyRule>,
  name: string,
): string => {
  let key = name;
  for (let n = 2; rules[key]; n += 1) key = `${name}_${n}`;
  return key;
};

export type PathAccess = 'readOnly' | 'readWrite';

export const pathsOf = (policy: SandboxPolicy, access: PathAccess): string[] =>
  policy.filesystem?.[access] ?? [];

export const withPaths = (
  policy: SandboxPolicy,
  access: PathAccess,
  paths: string[],
): SandboxPolicy => ({
  ...policy,
  filesystem: { ...policy.filesystem, [access]: paths },
});

const sameJson = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// The fields of a policy that the form edits, and those it shows as they
// are. Anything else at the top of a policy is named by its key.
const FORM_FIELDS = new Set(['networkPolicies', 'filesystem']);
const NAMED_FIELDS = new Set(['version', 'process', 'landlock']);

// What the policy sets that the form has no input for, in words: the things
// a person edited in the file, or a file they imported, which the form keeps
// as they are. Empty for a policy the form could have built.
export const policyExtras = (policy: SandboxPolicy): string[] => {
  const extras: string[] = [];
  if (policy.version !== undefined && policy.version !== basePolicy.version) {
    extras.push(`policy version ${policy.version}`);
  }
  if (!sameJson(policy.process, basePolicy.process)) {
    const user = policy.process?.runAsUser || 'the image default user';
    const group = policy.process?.runAsGroup;
    extras.push(`runs as ${user}${group ? ` (group ${group})` : ''}`);
  }
  if (!sameJson(policy.landlock, basePolicy.landlock)) {
    extras.push(`Landlock ${policy.landlock?.compatibility ?? 'not set'}`);
  }
  // A false include_workdir is the proto default, so it reads as absent.
  if (policy.filesystem && !policy.filesystem.includeWorkdir) {
    extras.push('the working directory is not writable');
  }
  Object.keys(policy).forEach((key) => {
    if (FORM_FIELDS.has(key) || NAMED_FIELDS.has(key)) return;
    const value = (policy as Record<string, unknown>)[key];
    if (value === undefined || value === null) return;
    if (typeof value === 'object' && Object.keys(value as object).length === 0)
      return;
    if (key === 'networkMiddlewares') {
      const count = Object.keys(value as object).length;
      extras.push(`${count} network middleware${count === 1 ? '' : 's'}`);
      return;
    }
    extras.push(key);
  });
  return extras;
};

const accessWords: Record<string, string> = {
  NETWORK_ACCESS_PRESET_READ_ONLY: 'read-only',
  NETWORK_ACCESS_PRESET_READ_WRITE: 'read-write',
  NETWORK_ACCESS_PRESET_FULL: 'full',
};

// One endpoint as a person reads it: `github.com:443, read-only`, or the
// methods its rules allow when it spells them out.
export const describeEndpoint = (endpoint: NetworkEndpoint): string => {
  const ports = endpoint.ports?.length
    ? endpoint.ports
    : endpoint.port
      ? [endpoint.port]
      : [];
  const where = `${endpoint.host ?? '?'}${ports.length ? `:${ports.join(',')}` : ''}${endpoint.path ?? ''}`;
  if (!endpoint.protocol || endpoint.protocol === 'tcp') {
    return `${where}, any TCP traffic (not inspected)`;
  }
  if (endpoint.rules?.length) {
    // `GET, HEAD on any path; POST /**/git-upload-pack`.
    const anyPath: string[] = [];
    const scoped: string[] = [];
    endpoint.rules.forEach((rule) => {
      const method = rule.allow?.method ?? '*';
      const path = rule.allow?.path;
      if (!path || path === '**' || path === '/**') {
        anyPath.push(method);
      } else {
        scoped.push(`${method} ${path}`);
      }
    });
    const parts = [
      ...(anyPath.length ? [`${anyPath.join(', ')} on any path`] : []),
      ...scoped,
    ];
    return withAuditNote(endpoint, `${where}: ${parts.join('; ')}`);
  }
  const access = accessWords[String(endpoint.access ?? '')];
  return withAuditNote(endpoint, access ? `${where}, ${access}` : where);
};

// In audit mode the gateway logs a request the rules or the preset would
// block and lets it through, so what the description names is not a limit.
const withAuditNote = (endpoint: NetworkEndpoint, described: string): string =>
  isAuditEndpoint(endpoint)
    ? `${described}, audit only: other requests are logged and allowed`
    : described;

// An endpoint whose requests are inspected but not enforced.
export const isAuditEndpoint = (endpoint: NetworkEndpoint): boolean =>
  Boolean(endpoint.protocol) &&
  endpoint.protocol !== 'tcp' &&
  endpoint.enforcement === 'NETWORK_ENFORCEMENT_MODE_AUDIT';

// Why a host the gateway would refuse is refused, in the words of its own
// checks (`host_wildcard_shape_invalid` and the TLD wildcard check in
// openshell-policy at v0.1.12): a bare `*` or `**`, a wildcard right above a
// top-level domain, a `*` that is part of a label after the first, and a `**`
// that is not the whole first label.
export const hostInvalidReason = (host: string): string | undefined => {
  if (/\s/.test(host)) return 'A host has no spaces.';
  if (host === '*' || host === '**') {
    return "A bare * isn't allowed; use *.example.com.";
  }
  if (!host.includes('*')) return undefined;
  const labels = host.split('.');
  if ((labels[0] === '*' || labels[0] === '**') && labels.length <= 2) {
    return `${host} matches a whole top-level domain, which the gateway refuses; use *.example.com.`;
  }
  if (labels[0].includes('**') && labels[0] !== '**') {
    return '** must be the whole first label, as in **.example.com.';
  }
  if (
    labels
      .slice(1)
      .some(
        (label) =>
          label.includes('**') || (label.includes('*') && label !== '*'),
      )
  ) {
    return 'After the first label, a * must be a whole label, as in api.*.example.com.';
  }
  return undefined;
};

// The ports of a field that may list several: `443`, or `80, 443`. Undefined
// when any is not a whole number from 1 to 65535, or there is none.
export const parsePorts = (text: string): number[] | undefined => {
  const parts = text.split(/[\s,]+/).filter(Boolean);
  if (parts.length === 0) return undefined;
  const ports = parts.map((part) =>
    /^[0-9]+$/.test(part) ? Number(part) : NaN,
  );
  if (ports.some((port) => !(port >= 1 && port <= 65535))) return undefined;
  return [...new Set(ports)];
};

// A filesystem path the policy can hold.
export const pathInvalidReason = (path: string): string | undefined =>
  path.startsWith('/') ? undefined : 'must start with /';

// Whether the host form can show this rule and save it back without
// losing anything: one endpoint, given as plain TCP or as REST with a
// read-only or read-write preset and nothing more specific. Anything else
// is edited as JSON.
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
