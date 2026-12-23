import type {
  Provider,
  ProviderProfile,
  Sandbox,
  SandboxTemplate,
} from '../../types';
import {
  AGENT_ANNOTATIONS,
  choiceAnnotations,
  isStarterProfile,
  isStarterProvider,
  isStarterTemplate,
  matchesAgentSandbox,
  recordedChoice,
  starterEnvironment,
  starterTemplate,
} from '../agents';
import { BINDINGS, offeredBindings, resolveChoice } from '../catalog';
import { STARTERS } from '../starters';
import launchContract from './launch-contract.json';

const starter = STARTERS[0];
const binding = BINDINGS[0];
const choice = resolveChoice(starter.id, binding.id, binding.defaultModelId)!;
const profile: ProviderProfile = {
  ...binding.profile,
  endpoints: undefined,
  credentials: binding.profile.credentials ?? [],
  scope: 'workspace',
  resourceVersion: 1,
};
const provider: Provider = {
  metadata: {
    id: 'p',
    name: 'my-provider',
    workspace: 'team-a',
    resourceVersion: 1,
    createdAtMs: 0,
  },
  type: binding.profile.id,
  profileWorkspace: 'team-a',
  credentialNames: [binding.credentialEnv],
};

describe('verified agent resources', () => {
  it('launches every offered pairing with the verifier contract', () => {
    const offered = STARTERS.filter((item) => !item.hidden).flatMap((item) =>
      offeredBindings(item).flatMap((providerBinding) =>
        providerBinding.models.map((model) => ({
          id: `${item.id}/${providerBinding.id}/${model.id}`,
          choice: { starter: item, binding: providerBinding, model },
        })),
      ),
    );
    expect(offered.map(({ id }) => id).sort()).toEqual(
      Object.keys(launchContract).sort(),
    );
    for (const { id, choice: offeredChoice } of offered) {
      const { OPENCODE_CONFIG_CONTENT, ...environment } =
        starterEnvironment(offeredChoice);
      expect({
        ...environment,
        OPENCODE_CONFIG_CONTENT: JSON.parse(OPENCODE_CONFIG_CONTENT),
      }).toEqual(launchContract[id as keyof typeof launchContract]);
    }
  });

  it('accepts cosmetic template changes but not workload or command changes', () => {
    const request = starterTemplate(starter, 'team-agent', 'Team agent');
    const template: SandboxTemplate = {
      metadata: {
        id: 't',
        name: request.name,
        labels: request.labels,
        annotations: request.annotations,
        resourceVersion: 1,
        createdAtMs: 0,
      },
      spec: request.spec,
    };
    expect(isStarterTemplate(template, starter)).toBe(true);
    template.metadata.annotations![AGENT_ANNOTATIONS.description] =
      'Custom description';
    expect(isStarterTemplate(template, starter)).toBe(true);
    template.spec.workload!.resources = { cpu: '4' };
    expect(isStarterTemplate(template, starter)).toBe(false);
    template.spec.workload!.resources = undefined;
    template.metadata.annotations![AGENT_ANNOTATIONS.command] = '["bash"]';
    expect(isStarterTemplate(template, starter)).toBe(false);
  });

  it('requires the checked workspace profile, binaries, endpoint and credential', () => {
    expect(isStarterProfile(profile, binding)).toBe(true);
    expect(isStarterProvider(provider, [profile], binding, 'team-a')).toBe(
      true,
    );
    expect(
      isStarterProvider(
        { ...provider, credentialNames: [] },
        [profile],
        binding,
        'team-a',
      ),
    ).toBe(false);
    expect(isStarterProfile({ ...profile, binaries: [] }, binding)).toBe(false);
    expect(
      isStarterProfile({ ...profile, networkEndpoints: [] }, binding),
    ).toBe(false);
    expect(isStarterProfile({ ...profile, scope: 'platform' }, binding)).toBe(
      false,
    );
    for (const change of [
      { ports: [8443] },
      { tls: 'NETWORK_TLS_PASSTHROUGH' },
      { credentialSigning: 'sigv4' },
      { mcp: {} },
    ]) {
      expect(
        isStarterProfile(
          {
            ...profile,
            networkEndpoints: [{ ...profile.networkEndpoints![0], ...change }],
          },
          binding,
        ),
      ).toBe(false);
    }
  });

  it('renders the selected model and limits without a secret', () => {
    const environment = starterEnvironment(choice);
    const config = JSON.parse(environment.OPENCODE_CONFIG_CONTENT);
    expect(config.provider.openshell.options).toEqual({
      baseURL: binding.baseUrl,
      apiKey: `{env:${binding.credentialEnv}}`,
    });
    expect(config.model).toBe(`openshell/${choice.model.id}`);
    expect(config.small_model).toBe(config.model);
    expect(config.provider.openshell.models[choice.model.id].limit).toEqual({
      context: choice.model.contextLimit,
      output: choice.model.outputLimit,
    });
    const alternate = starterEnvironment({
      ...choice,
      model: { ...choice.model, id: 'other"\\model', outputLimit: 4000 },
    });
    expect(
      JSON.parse(alternate.OPENCODE_CONFIG_CONTENT).provider.openshell.models[
        'other"\\model'
      ].limit.output,
    ).toBe(4000);
    expect(JSON.stringify(environment)).not.toContain('sk-');
  });

  it('starts recorded choices only with the correct attached provider', () => {
    const sandbox: Sandbox = {
      metadata: {
        id: 's',
        name: 'agent',
        workspace: 'team-a',
        resourceVersion: 1,
        createdAtMs: 0,
        annotations: {
          ...choiceAnnotations(choice),
          [AGENT_ANNOTATIONS.command]: JSON.stringify(starter.command),
        },
      },
      spec: { image: starter.image, providers: [provider.metadata.name] },
      status: { phase: 'READY', currentPolicyVersion: 1 },
    };
    expect(recordedChoice(sandbox)).toEqual(choice);
    expect(
      matchesAgentSandbox(sandbox, choice, [provider], [profile], 'team-a'),
    ).toBe(true);
    expect(
      matchesAgentSandbox(
        sandbox,
        choice,
        [{ ...provider, credentialNames: [] }],
        [profile],
        'team-a',
      ),
    ).toBe(false);
    const otherProvider = {
      ...provider,
      metadata: { ...provider.metadata, name: 'git-token' },
      credentialNames: [],
    };
    const withOtherProvider = {
      ...sandbox,
      spec: {
        ...sandbox.spec,
        providers: ['git-token', provider.metadata.name],
      },
    };
    expect(
      matchesAgentSandbox(
        withOtherProvider,
        choice,
        [otherProvider, provider],
        [profile],
        'team-a',
      ),
    ).toBe(true);
    expect(
      matchesAgentSandbox(
        withOtherProvider,
        choice,
        [otherProvider],
        [profile],
        'team-a',
      ),
    ).toBe(false);
    expect(
      matchesAgentSandbox(
        { ...sandbox, spec: { ...sandbox.spec, providers: ['git-token'] } },
        choice,
        [provider],
        [profile],
        'team-a',
      ),
    ).toBe(false);
    expect(
      recordedChoice({
        ...sandbox,
        metadata: { ...sandbox.metadata, annotations: {} },
      }),
    ).toBeUndefined();
  });
});
