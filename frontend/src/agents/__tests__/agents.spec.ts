import {
  AGENT_ANNOTATIONS,
  AGENT_LABEL,
  STARTER_AGENTS,
  offeredStarters,
  agentCommandOf,
  agentFromStarter,
  agentFromTemplate,
  shellWords,
  templateForStarter,
  upstreamProfileText,
} from '../agents';
import { parseProfileFile } from '../../utils/profileFile';
import type { SandboxTemplate } from '../../types';

const asTemplate = (
  request: ReturnType<typeof templateForStarter>,
): SandboxTemplate => ({
  metadata: {
    id: 't',
    name: request.name,
    labels: request.labels,
    annotations: request.annotations,
    createdAtMs: 0,
    resourceVersion: 1,
  },
  spec: request.spec,
});

describe('agent templates', () => {
  it('reads back, from the template a starter is added as, the agent it was', () => {
    for (const starter of offeredStarters()) {
      const request = templateForStarter(starter);
      expect(request.labels).toEqual({ [AGENT_LABEL]: 'agent' });
      expect(agentFromTemplate(asTemplate(request))).toEqual(
        agentFromStarter(starter),
      );
    }
  });

  it('is not an agent without the label, and survives a bad command annotation', () => {
    const plain: SandboxTemplate = {
      metadata: { id: 't', name: 'gpu', createdAtMs: 0, resourceVersion: 1 },
      spec: { workload: { image: 'img' } },
    };
    expect(agentFromTemplate(plain)).toBeUndefined();
    const hermes = agentFromTemplate({
      ...plain,
      metadata: {
        ...plain.metadata,
        name: 'hermes',
        labels: { [AGENT_LABEL]: 'agent' },
        annotations: { [AGENT_ANNOTATIONS.command]: 'not json' },
      },
    });
    expect(hermes).toMatchObject({
      templateName: 'hermes',
      displayName: 'hermes',
      command: [],
      profiles: [],
    });
  });

  it('gives a sandbox made as an agent its name and command back', () => {
    expect(
      agentCommandOf({
        [AGENT_ANNOTATIONS.command]: '["claude","--verbose"]',
        [AGENT_ANNOTATIONS.displayName]: 'Claude Code',
      }),
    ).toEqual({ name: 'Claude Code', command: ['claude', '--verbose'] });
    expect(agentCommandOf({ team: 'ml' })).toBeUndefined();
    expect(agentCommandOf(undefined)).toBeUndefined();
  });

  it('quotes a command for a shell only where it has to', () => {
    expect(shellWords(['opencode', '-m', 'a/b:c'])).toBe('opencode -m a/b:c');
    expect(shellWords(['sh', '-c', "echo 'hi' && ls"])).toBe(
      `sh -c 'echo '\\''hi'\\'' && ls'`,
    );
  });
});

// The starters' profiles are copies of upstream's: they must still read as
// profiles, and still name the binary each starter runs, as it is installed in
// the community base image.
describe('the starters and upstream profiles', () => {
  const installed: Record<string, string> = {
    claude: '/usr/local/bin/claude',
    codex: '/usr/bin/codex',
    copilot: '/usr/bin/copilot',
  };

  it.each(STARTER_AGENTS.filter((starter) => starter.profile))(
    '$id has a profile that reads and lets its binary through',
    (starter) => {
      const text = upstreamProfileText(starter.profile ?? '');
      expect(text).toBeDefined();
      const parsed = parseProfileFile(text ?? '', 'yaml', `${starter.id}.yaml`);
      expect(
        parsed.diagnostics.filter((d) => d.severity !== 'warning'),
      ).toEqual([]);
      expect(parsed.profile?.id).toBe(starter.profile);
      expect(parsed.profile?.category).toBe('AGENT');
      const paths = (parsed.profile?.binaries ?? []).map((b) => b.path);
      expect(paths).toContain(installed[starter.command[0]]);
    },
  );
});

describe('which starters are offered', () => {
  it('leaves out a blocked starter, and says why it is blocked', () => {
    const ids = offeredStarters().map((starter) => starter.id);
    expect(ids).not.toContain('hermes-agent');
    expect(
      STARTER_AGENTS.find((starter) => starter.id === 'hermes-agent')?.blocked,
    ).toContain('openshell#5229');
  });

  it('records the prerequisites of every starter it offers as verified', () => {
    for (const starter of offeredStarters().filter((s) => s.verified)) {
      expect(starter.prerequisites.length).toBeGreaterThan(0);
    }
  });
});
