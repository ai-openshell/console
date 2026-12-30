import {
  createProvider,
  getProvider,
  getProviderProfile,
  importProviderProfiles,
  listProviderProfiles,
} from '../../api/providers';
import { getSandbox } from '../../api/sandboxes';
import {
  createSandboxFromTemplate,
  createTemplate,
  getTemplate,
} from '../../api/templates';
import type { ProviderProfile, Sandbox } from '../../types';
import { choiceAnnotations, starterTemplate } from '../agents';
import { BINDINGS, resolveChoice } from '../catalog';
import { createAgent, newAgentAttempt } from '../createAgent';
import { STARTERS } from '../starters';

jest.mock('../../api/providers', () => ({
  createProvider: jest.fn(),
  getProvider: jest.fn(),
  getProviderProfile: jest.fn(),
  importProviderProfiles: jest.fn(),
  listProviderProfiles: jest.fn(),
}));
jest.mock('../../api/templates', () => ({
  createTemplate: jest.fn(),
  getTemplate: jest.fn(),
  createSandboxFromTemplate: jest.fn(),
}));
jest.mock('../../api/sandboxes', () => ({ getSandbox: jest.fn() }));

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
const notFound = { status: 404 };

describe('agent provisioning', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (listProviderProfiles as jest.Mock).mockResolvedValue([profile]);
    (getProviderProfile as jest.Mock).mockResolvedValue(profile);
    (getProvider as jest.Mock).mockRejectedValue(notFound);
    (getTemplate as jest.Mock).mockRejectedValue(notFound);
    (getSandbox as jest.Mock).mockRejectedValue(notFound);
    (createProvider as jest.Mock).mockResolvedValue({});
    (createTemplate as jest.Mock).mockResolvedValue({});
    (createSandboxFromTemplate as jest.Mock).mockImplementation(
      (_workspace, request) =>
        ({
          metadata: {
            id: 's',
            name: request.name,
            workspace: 'team-a',
            resourceVersion: 1,
            createdAtMs: 0,
            labels: request.labels,
            annotations: request.annotations,
          },
          spec: { image: starter.image, providers: request.providers },
          status: { phase: 'PROVISIONING', currentPolicyVersion: 1 },
        }) as Sandbox,
    );
  });

  it('uses binding and agent prefixes, and records only nonsecret choice IDs', async () => {
    const attempt = newAgentAttempt(choice);
    expect(attempt.providerName).toMatch(/^openai-[a-z0-9]{6}$/);
    expect(attempt.sandboxName).toMatch(/^opencode-[a-z0-9]{6}$/);
    await createAgent({
      workspace: 'team-a',
      choice,
      key: 'test-secret',
      attempt,
    });
    expect(createProvider).toHaveBeenCalledWith(
      'team-a',
      expect.objectContaining({
        type: binding.profile.id,
        credentials: { OPENAI_API_KEY: 'test-secret' },
      }),
    );
    const request = (createSandboxFromTemplate as jest.Mock).mock.calls[0][1];
    expect(request.annotations).toEqual(
      expect.objectContaining(choiceAnnotations(choice)),
    );
    expect(JSON.stringify(request)).not.toContain('test-secret');
    expect(createTemplate).toHaveBeenCalledWith(
      'team-a',
      starterTemplate(starter),
    );
  });

  it('imports the profile when missing and refuses a conflicting one', async () => {
    (listProviderProfiles as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValue([profile]);
    (importProviderProfiles as jest.Mock).mockResolvedValue({ imported: true });
    await createAgent({
      workspace: 'team-a',
      choice,
      key: 'test',
      attempt: newAgentAttempt(choice),
    });
    expect(importProviderProfiles).toHaveBeenCalledWith('team-a', [
      binding.profile,
    ]);
    (listProviderProfiles as jest.Mock).mockResolvedValue([
      { ...profile, binaries: [] },
    ]);
    await expect(
      createAgent({
        workspace: 'team-a',
        choice,
        key: 'test',
        attempt: newAgentAttempt(choice),
      }),
    ).rejects.toThrow('differs');
  });

  it('does not adopt an unrelated sandbox or retry with a different model', async () => {
    const attempt = newAgentAttempt(choice);
    (getSandbox as jest.Mock).mockResolvedValue({
      metadata: { name: attempt.sandboxName },
    });
    await expect(
      createAgent({ workspace: 'team-a', choice, key: 'test', attempt }),
    ).rejects.toThrow('already exists');
    expect(createSandboxFromTemplate).not.toHaveBeenCalled();
    await expect(
      createAgent({
        workspace: 'team-a',
        choice: { ...choice, model: { ...choice.model, id: 'changed' } },
        key: 'test',
        attempt,
      }),
    ).rejects.toThrow('choice changed');
  });
});
