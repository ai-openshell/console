// What New agent does once the person presses Create, as one sequence of
// ordinary gateway calls: import the agent's provider profile into the
// workspace and add its template (a starter the workspace does not have yet),
// create the provider that holds the credential, create the sandbox from the
// template, and wait for it to be ready. Each step is its own call, so a step
// that fails can be tried again without doing the ones before it twice.

import { initialPolicy } from '../components/policy/policyBuilder';
import type {
  CreateProviderRequest,
  CreateSandboxFromTemplateRequest,
  CreateSandboxTemplateRequest,
  ImportProfileRequest,
  ImportProfilesResponse,
  Provider,
  Sandbox,
  SandboxTemplate,
} from '../types';
import { AGENT_ANNOTATIONS, SANDBOX_AGENT_LABEL, type Agent } from './agents';

export type AgentStep =
  'profile' | 'template' | 'provider' | 'sandbox' | 'ready';

export type AgentPlan = {
  workspace: string;
  agent: Agent;
  // Present when the workspace does not see the agent's profile yet.
  profile?: ImportProfileRequest;
  // Present when the agent's template is not in the workspace yet.
  template?: CreateSandboxTemplateRequest;
  // Present when a credential was typed in: the provider that holds it.
  provider?: CreateProviderRequest;
  // Providers that already exist, to attach as well.
  existingProviders: string[];
  sandboxName?: string;
};

export type AgentApi = {
  importProfiles: (
    workspace: string,
    profiles: ImportProfileRequest[],
  ) => Promise<ImportProfilesResponse>;
  createTemplate: (
    workspace: string,
    body: CreateSandboxTemplateRequest,
  ) => Promise<SandboxTemplate>;
  createProvider: (
    workspace: string,
    body: CreateProviderRequest,
  ) => Promise<Provider>;
  createSandbox: (
    workspace: string,
    body: CreateSandboxFromTemplateRequest,
  ) => Promise<Sandbox>;
  getSandbox: (workspace: string, name: string) => Promise<Sandbox>;
  wait: (ms: number) => Promise<void>;
};

// What has been done, so that a second try starts where the first stopped.
export type AgentProgress = {
  done: AgentStep[];
  sandboxName?: string;
};

export class AgentStepError extends Error {
  constructor(
    readonly step: AgentStep,
    message: string,
  ) {
    super(message);
  }
}

// The steps a plan takes, in order.
export const stepsOf = (plan: AgentPlan): AgentStep[] => [
  ...(plan.profile ? (['profile'] as const) : []),
  ...(plan.template ? (['template'] as const) : []),
  ...(plan.provider ? (['provider'] as const) : []),
  'sandbox',
  'ready',
];

// The sandbox request: from the agent's template, with the console's default
// policy. A sandbox cannot be left to its image's policy: the community images
// ship one that gateway 0.1.9 refuses (`tls: terminate`), and such a sandbox
// never becomes ready (measured 2026-12-03). The attached providers add their
// own endpoints to it, and anything else the agent tries is blocked and
// proposed.
export const sandboxRequestOf = (
  plan: AgentPlan,
): CreateSandboxFromTemplateRequest => {
  const providers = [
    ...(plan.provider ? [plan.provider.name] : []),
    ...plan.existingProviders,
  ];
  return {
    name: plan.sandboxName || undefined,
    templateName: plan.agent.templateName,
    providers: providers.length > 0 ? providers : undefined,
    labels: { [SANDBOX_AGENT_LABEL]: plan.agent.templateName },
    annotations: {
      [AGENT_ANNOTATIONS.displayName]: plan.agent.displayName,
      ...(plan.agent.command.length > 0
        ? { [AGENT_ANNOTATIONS.command]: JSON.stringify(plan.agent.command) }
        : {}),
    },
    policy: initialPolicy(),
  };
};

const READY_TIMEOUT_MS = 10 * 60 * 1000;
const READY_POLL_MS = 2000;

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export const runAgentPlan = async (
  plan: AgentPlan,
  api: AgentApi,
  from: AgentProgress,
  onProgress: (progress: AgentProgress, running?: AgentStep) => void,
): Promise<AgentProgress> => {
  let progress = { ...from, done: [...from.done] };
  const run = async (step: AgentStep, action: () => Promise<void>) => {
    if (progress.done.includes(step)) return;
    onProgress(progress, step);
    try {
      await action();
    } catch (error) {
      throw error instanceof AgentStepError
        ? error
        : new AgentStepError(step, messageOf(error));
    }
    progress = { ...progress, done: [...progress.done, step] };
    onProgress(progress);
  };

  if (plan.profile) {
    const profile = plan.profile;
    await run('profile', async () => {
      const answer = await api.importProfiles(plan.workspace, [profile]);
      if (!answer.imported) {
        const why = (answer.diagnostics ?? [])
          .map((d) => (d.field ? `${d.field}: ${d.message}` : d.message))
          .join('; ');
        throw new Error(why || "The gateway didn't take the profile.");
      }
    });
  }
  if (plan.template) {
    const template = plan.template;
    await run('template', async () => {
      await api.createTemplate(plan.workspace, template);
    });
  }
  if (plan.provider) {
    const provider = plan.provider;
    await run('provider', async () => {
      await api.createProvider(plan.workspace, provider);
    });
  }
  await run('sandbox', async () => {
    const sandbox = await api.createSandbox(
      plan.workspace,
      sandboxRequestOf(plan),
    );
    progress = { ...progress, sandboxName: sandbox.metadata.name };
  });
  await run('ready', async () => {
    const name = progress.sandboxName;
    if (!name) throw new Error('The sandbox has no name.');
    const deadline = Date.now() + READY_TIMEOUT_MS;
    for (;;) {
      const sandbox = await api.getSandbox(plan.workspace, name);
      const phase = sandbox.status?.phase;
      if (phase === 'READY') return;
      // A configuration the sandbox cannot activate keeps it provisioning
      // for good, so it is a failure as soon as it is reported.
      const invalid = (sandbox.status?.conditions ?? []).find(
        (condition) => condition.reason === 'ConfigurationInvalid',
      );
      if (invalid) {
        throw new Error(invalid.message || 'The sandbox policy is invalid.');
      }
      if (phase === 'ERROR') {
        const reason = (sandbox.status?.conditions ?? []).find(
          (condition) => condition.status === 'False' && condition.message,
        )?.message;
        throw new Error(reason ?? 'The sandbox failed to start.');
      }
      if (Date.now() > deadline) {
        throw new Error("The sandbox isn't ready after 10 minutes.");
      }
      await api.wait(READY_POLL_MS);
    }
  });
  return progress;
};
