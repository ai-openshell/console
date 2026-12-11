// An agent, as the console makes one: a sandbox workload template that says
// it is one. The gateway has no Agent object (ADR 0003), and a template holds
// only an image, an environment and resources, so what else an agent needs is
// kept on the template as a label and annotations, which the gateway stores
// and returns as they are:
//
// - the label AGENT_LABEL=agent marks the template as an agent, so that
//   ListSandboxTemplates finds the agents of a workspace by a label selector;
// - annotations name it, describe it, give the command that starts it and
//   the provider profiles it uses.
//
// The keys are this console's. Upstream has no convention for them yet; a
// `command` and `providers` on the template itself would replace the two that
// matter (see docs/ux-sweep-2026-11/making-agents.md).
//
// Starter agents are what the console ships: a few definitions a workspace
// admin adds to a workspace with a click, which imports the profile and
// creates the template. After that they are ordinary gateway objects.

import { TEMPLATE_DESCRIPTION_ANNOTATION } from '../components/sandbox/StartFromField';
import type {
  CreateSandboxTemplateRequest,
  ProfileCredential,
  SandboxTemplate,
} from '../types';
import {
  UPSTREAM_PROFILES,
  UPSTREAM_PROFILE_RELEASE,
} from './upstreamProfiles';

export const AGENT_LABEL = 'console.openshell.ai/kind';
export const AGENT_LABEL_VALUE = 'agent';
export const AGENT_SELECTOR = `${AGENT_LABEL}=${AGENT_LABEL_VALUE}`;

export const AGENT_ANNOTATIONS = {
  displayName: 'console.openshell.ai/display-name',
  // The command that starts the agent, as a JSON array of arguments.
  command: 'console.openshell.ai/command',
  // The ids of the provider profiles the agent uses, comma-separated.
  profiles: 'console.openshell.ai/profiles',
  // The starter a template was made from.
  starter: 'console.openshell.ai/starter',
} as const;

// The label a sandbox made by New agent carries: the template it is an agent
// of. Labels categorize sandboxes, so the list can be filtered by agent.
export const SANDBOX_AGENT_LABEL = 'console.openshell.ai/agent';

export type Agent = {
  // The template it is, and what a sandbox is created from.
  templateName: string;
  displayName: string;
  description?: string;
  // Absent for a template of the gateway's default image.
  image?: string;
  command: string[];
  profiles: string[];
  starterId?: string;
};

const readCommand = (raw: string | undefined): string[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) &&
      parsed.every((arg): arg is string => typeof arg === 'string')
      ? parsed
      : [];
  } catch {
    return [];
  }
};

const readList = (raw: string | undefined): string[] =>
  (raw ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

// The agent a sandbox was made to run, from the annotations New agent gives
// it: a name and a command for the terminal to offer. None for a sandbox of
// any other kind.
export const agentCommandOf = (
  annotations: Record<string, string> | undefined,
): { name: string; command: string[] } | undefined => {
  const command = readCommand(annotations?.[AGENT_ANNOTATIONS.command]);
  if (command.length === 0) return undefined;
  return {
    name: annotations?.[AGENT_ANNOTATIONS.displayName] || command[0],
    command,
  };
};

export const isAgentTemplate = (template: SandboxTemplate): boolean =>
  template.metadata.labels?.[AGENT_LABEL] === AGENT_LABEL_VALUE;

// The agent a template describes, or none for a template that is not one.
export const agentFromTemplate = (
  template: SandboxTemplate,
): Agent | undefined => {
  if (!isAgentTemplate(template)) return undefined;
  const annotations = template.metadata.annotations ?? {};
  return {
    templateName: template.metadata.name,
    displayName:
      annotations[AGENT_ANNOTATIONS.displayName] || template.metadata.name,
    description: annotations[TEMPLATE_DESCRIPTION_ANNOTATION] || undefined,
    image: template.spec.workload?.image || undefined,
    command: readCommand(annotations[AGENT_ANNOTATIONS.command]),
    profiles: readList(annotations[AGENT_ANNOTATIONS.profiles]),
    starterId: annotations[AGENT_ANNOTATIONS.starter] || undefined,
  };
};

export type StarterAgent = {
  id: string;
  displayName: string;
  description: string;
  image: string;
  command: string[];
  // The id of the upstream profile it uses, in UPSTREAM_PROFILES. None for an
  // agent that works with any model provider.
  profile?: string;
  // Where to find the credential, said under its fields.
  credentialHint?: string;
  // What a person must have or do for the agent to work, said where the
  // agent is launched. Tested, not supposed.
  prerequisites: string[];
  // Where the starter was run end to end, a request to its model included.
  // A starter without one is offered as not verified (console#160: do not
  // label an unverified starter as ready to use).
  verified?: { gateway: string; drivers: string[]; date: string };
  // Why it cannot be offered at all yet, if it cannot.
  blocked?: string;
};

// OpenShell's community base image. It holds Claude Code, Codex, Copilot and
// OpenCode at the paths upstream's profiles name (measured for Claude Code,
// Codex and OpenCode on gateway 0.1.6, 2026-11-20).
const COMMUNITY_BASE =
  'ghcr.io/nvidia/openshell-community/sandboxes/base:latest';

export const STARTER_AGENTS: StarterAgent[] = [
  {
    id: 'claude-code',
    displayName: 'Claude Code',
    description: "Anthropic's coding agent, in a terminal.",
    image: COMMUNITY_BASE,
    command: ['claude'],
    profile: 'claude-code',
    credentialHint: 'An Anthropic API key, from console.anthropic.com.',
    prerequisites: [
      'Requires a provider of the claude-code profile.',
      "Claude Code 2.1.156 also connects to platform.claude.com, which the profile doesn't include. Approve the proposal the first time it's blocked.",
    ],
    verified: { gateway: '0.1.9', drivers: ['docker'], date: '2026-12-03' },
  },
  {
    id: 'codex',
    displayName: 'Codex',
    description: "OpenAI's coding agent, signed in with your ChatGPT account.",
    image: COMMUNITY_BASE,
    command: ['codex'],
    profile: 'codex',
    credentialHint:
      'Copy the values from ~/.codex/auth.json after running codex login.',
    prerequisites: [
      'Requires a provider of the codex profile, with the sign-in values from ~/.codex/auth.json.',
    ],
  },
  {
    id: 'copilot',
    displayName: 'GitHub Copilot',
    description: "GitHub's coding agent, with your GitHub token.",
    image: COMMUNITY_BASE,
    command: ['copilot'],
    profile: 'copilot',
    credentialHint: 'A GitHub token with Copilot access.',
    prerequisites: [
      'Requires a provider of the copilot profile, with a GitHub token that has Copilot access.',
    ],
  },
  {
    id: 'opencode',
    displayName: 'OpenCode',
    description:
      'The open-source coding agent. Works with any model provider, including one you host.',
    image: COMMUNITY_BASE,
    command: ['opencode'],
    prerequisites: [
      "Requires a provider whose profile allows /usr/bin/opencode and /usr/lib/node_modules/opencode-ai/**. OpenShell's openai and anthropic example profiles allow only curl.",
      'For a self-hosted endpoint, set it in /sandbox/.config/opencode/opencode.json with apiKey "{env:<variable>}". The gateway substitutes the key.',
      'OpenCode also contacts models.dev, which stays blocked. It works without it.',
    ],
    verified: { gateway: '0.1.12', drivers: ['docker'], date: '2026-12-10' },
  },
  {
    id: 'hermes-agent',
    displayName: 'Hermes Agent',
    description: "Nous Research's agent framework.",
    image: '',
    command: ['hermes'],
    prerequisites: [],
    blocked:
      "No sandbox image yet: Nous Research publishes no Hermes image (its Dockerfile builds an s6 service image, not a CLI for a sandbox), and upstream's example profile is still a proposal (openshell#5229). A Podman permission error has been reported there.",
  },
];

// The starters that can be offered: those not blocked.
export const offeredStarters = (): StarterAgent[] =>
  STARTER_AGENTS.filter((starter) => !starter.blocked);

export const starterFor = (id: string | undefined): StarterAgent | undefined =>
  STARTER_AGENTS.find((starter) => starter.id === id);

export const upstreamProfileText = (id: string): string | undefined =>
  UPSTREAM_PROFILES[id];

// Where the CLI imports the same profile from.
export const upstreamProfileUrl = (id: string): string =>
  `https://raw.githubusercontent.com/NVIDIA/OpenShell/${UPSTREAM_PROFILE_RELEASE}/providers/${id}.yaml`;

// The agent a starter becomes once it is added to a workspace.
export const agentFromStarter = (starter: StarterAgent): Agent => ({
  templateName: starter.id,
  displayName: starter.displayName,
  description: starter.description,
  image: starter.image,
  command: starter.command,
  profiles: starter.profile ? [starter.profile] : [],
  starterId: starter.id,
});

// The template a starter is added to a workspace as.
export const templateForStarter = (
  starter: StarterAgent,
): CreateSandboxTemplateRequest => ({
  name: starter.id,
  labels: { [AGENT_LABEL]: AGENT_LABEL_VALUE },
  annotations: {
    [AGENT_ANNOTATIONS.displayName]: starter.displayName,
    [TEMPLATE_DESCRIPTION_ANNOTATION]: starter.description,
    [AGENT_ANNOTATIONS.command]: JSON.stringify(starter.command),
    ...(starter.profile
      ? { [AGENT_ANNOTATIONS.profiles]: starter.profile }
      : {}),
    [AGENT_ANNOTATIONS.starter]: starter.id,
  },
  // A template always carries a workload, as the CLI sends it.
  spec: { workload: { image: starter.image } },
});

// A command as a shell would take it back: each argument quoted when it has
// to be.
export const shellWords = (args: string[]): string =>
  args
    .map((arg) =>
      /^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`,
    )
    .join(' ');

// The env var a credential is stored under, as `--credential` takes it.
export const credentialEnvVar = (credential: ProfileCredential): string =>
  credential.envVars?.[0] ?? credential.name;
