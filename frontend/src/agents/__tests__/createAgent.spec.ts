import { agentFromStarter, starterFor, templateForStarter } from '../agents';
import {
  runAgentPlan,
  sandboxRequestOf,
  stepsOf,
  type AgentApi,
  type AgentPlan,
  type AgentProgress,
} from '../createAgent';
import type { Sandbox } from '../../types';

const claude = starterFor('claude-code')!;

const plan = (overrides: Partial<AgentPlan> = {}): AgentPlan => ({
  workspace: 'team-a',
  agent: agentFromStarter(claude),
  profile: {
    id: 'claude-code',
    displayName: 'Claude Code',
    category: 'AGENT',
    inferenceCapable: true,
  },
  template: templateForStarter(claude),
  provider: {
    name: 'claude-code',
    type: 'claude-code',
    profileWorkspace: 'team-a',
    credentials: { ANTHROPIC_API_KEY: 'test-key' },
  },
  existingProviders: [],
  sandboxName: 'my-claude',
  ...overrides,
});

const sandbox = (
  phase: string,
  conditions: Sandbox['status']['conditions'] = [],
): Sandbox =>
  ({
    metadata: { name: 'my-claude' },
    status: { phase, conditions, currentPolicyVersion: 1 },
  }) as unknown as Sandbox;

const api = (
  overrides: Partial<AgentApi> = {},
): AgentApi & {
  calls: string[];
} => {
  const calls: string[] = [];
  return {
    calls,
    importProfiles: jest.fn(async () => {
      calls.push('profile');
      return { imported: true, profiles: [] };
    }),
    createTemplate: jest.fn(async () => {
      calls.push('template');
      return {} as never;
    }),
    createProvider: jest.fn(async () => {
      calls.push('provider');
      return {} as never;
    }),
    createSandbox: jest.fn(async () => {
      calls.push('sandbox');
      return sandbox('PROVISIONING');
    }),
    getSandbox: jest
      .fn()
      .mockResolvedValueOnce(sandbox('PROVISIONING'))
      .mockResolvedValue(sandbox('READY')),
    wait: jest.fn(async () => undefined),
    ...overrides,
  };
};

const start: AgentProgress = { done: [] };

describe('runAgentPlan', () => {
  it('imports the profile, adds the template, saves the credential, then makes the sandbox and waits', async () => {
    const calls = api();
    const done = await runAgentPlan(plan(), calls, start, () => undefined);
    expect(calls.calls).toEqual(['profile', 'template', 'provider', 'sandbox']);
    expect(done).toEqual({
      done: ['profile', 'template', 'provider', 'sandbox', 'ready'],
      sandboxName: 'my-claude',
    });
    expect(calls.wait).toHaveBeenCalledTimes(1);
  });

  it('skips what the workspace already has', async () => {
    const calls = api();
    const reuse = plan({
      profile: undefined,
      template: undefined,
      provider: undefined,
      existingProviders: ['anthropic-team'],
    });
    expect(stepsOf(reuse)).toEqual(['sandbox', 'ready']);
    await runAgentPlan(reuse, calls, start, () => undefined);
    expect(calls.calls).toEqual(['sandbox']);
  });

  it('stops on the step that failed, and a second try starts there', async () => {
    const failing = api({
      createProvider: jest.fn().mockRejectedValue(new Error('refused')),
    });
    let reached: AgentProgress = start;
    await expect(
      runAgentPlan(plan(), failing, start, (progress) => {
        reached = progress;
      }),
    ).rejects.toMatchObject({ step: 'provider', message: 'refused' });
    expect(reached.done).toEqual(['profile', 'template']);

    const again = api();
    await runAgentPlan(plan(), again, reached, () => undefined);
    // The profile and the template are not made twice.
    expect(again.calls).toEqual(['provider', 'sandbox']);
  });

  it('says what the gateway refused in the profile', async () => {
    const refused = api({
      importProfiles: jest.fn().mockResolvedValue({
        imported: false,
        profiles: [],
        diagnostics: [{ field: 'endpoints[0]', message: 'bad host' }],
      }),
    });
    await expect(
      runAgentPlan(plan(), refused, start, () => undefined),
    ).rejects.toMatchObject({
      step: 'profile',
      message: 'endpoints[0]: bad host',
    });
  });

  // A sandbox whose policy cannot be activated stays provisioning for good.
  it('fails the wait as soon as the configuration is refused', async () => {
    const invalid = api({
      getSandbox: jest.fn().mockResolvedValue(
        sandbox('PROVISIONING', [
          {
            type: 'Ready',
            status: 'False',
            reason: 'ConfigurationInvalid',
            message: 'Effective configuration could not be activated',
          },
        ]),
      ),
    });
    await expect(
      runAgentPlan(plan(), invalid, start, () => undefined),
    ).rejects.toMatchObject({
      step: 'ready',
      message: 'Effective configuration could not be activated',
    });
  });
});

describe('sandboxRequestOf', () => {
  it('makes the sandbox from the template, with a policy, the providers and what it runs', () => {
    const request = sandboxRequestOf(plan({ existingProviders: ['github'] }));
    expect(request).toMatchObject({
      name: 'my-claude',
      templateName: 'claude-code',
      providers: ['claude-code', 'github'],
      labels: { 'console.openshell.ai/agent': 'claude-code' },
      annotations: {
        'console.openshell.ai/display-name': 'Claude Code',
        'console.openshell.ai/command': '["claude"]',
      },
    });
    // Always sent: the community images' own policies are refused by
    // gateway 0.1.9, and a sandbox without one never becomes ready.
    expect(request.policy.version).toBe(1);
    expect(request.policy.networkPolicies).toEqual({});
    // The main process stays the login shell; the terminal starts the agent.
    expect(request).not.toHaveProperty('command');
  });
});
