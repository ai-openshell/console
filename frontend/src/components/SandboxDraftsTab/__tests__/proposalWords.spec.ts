import {
  isSimpleRule,
  proposalChanges,
  proposalHeadline,
  proposalScope,
} from '../proposalWords';
import type { PolicyChunk } from '../../../types';

const base: PolicyChunk = {
  id: 'c1',
  status: 'pending',
  confidence: 0.65,
  createdAtMs: 0,
  hitCount: 1,
};

// The shape of the chunk the gateway writes for `curl https://pypi.org/`
// from a sandbox that has no rule for it, less the policies around it.
const pypi: PolicyChunk = {
  ...base,
  hitCount: 4,
  ruleName: 'allow_pypi_org_443',
  binary: '/usr/bin/curl',
  proposedRule: {
    name: 'allow_pypi_org_443',
    endpoints: [
      { host: 'pypi.org', port: 443, ports: [443], advisorProposed: true },
    ],
    binaries: [{ path: '/usr/bin/curl' }],
  },
};

describe('proposalHeadline', () => {
  it('names the program by its file name and the host with its port', () => {
    expect(proposalHeadline(pypi)).toEqual({
      program: 'curl',
      programPath: '/usr/bin/curl',
      target: 'pypi.org:443',
      moreTargets: 0,
      wasBlocked: true,
    });
  });

  it('counts the endpoints after the first', () => {
    const rule = {
      endpoints: [
        { host: 'a.example.com', port: 443 },
        { host: 'b.example.com', port: 443 },
      ],
    };
    expect(
      proposalHeadline({ ...base, hitCount: 0, proposedRule: rule }),
    ).toMatchObject({
      program: undefined,
      target: 'a.example.com:443',
      moreTargets: 1,
      wasBlocked: false,
    });
  });

  it('falls back to the binary the rule names when the chunk names none', () => {
    expect(proposalHeadline({ ...pypi, binary: undefined }).program).toBe(
      'curl',
    );
  });
});

describe('proposalScope', () => {
  it('names the programs and where they may go', () => {
    expect(proposalScope(pypi)).toEqual({
      programs: ['/usr/bin/curl'],
      where: 'pypi.org:443, any TCP traffic (not inspected)',
    });
  });

  it('has no programs for a rule that names none', () => {
    expect(
      proposalScope({
        ...pypi,
        proposedRule: { ...pypi.proposedRule, binaries: [] },
      })?.programs,
    ).toEqual([]);
  });

  it('says nothing for a rule with no endpoint', () => {
    expect(proposalScope({ ...base, proposedRule: {} })).toBeUndefined();
  });
});

describe('proposalChanges', () => {
  it('lists what the candidate policy adds, changes and removes', () => {
    const changes = proposalChanges({
      ...pypi,
      currentEffectivePolicy: {
        networkPolicies: {
          kept: { name: 'kept', endpoints: [{ host: 'k.example.com' }] },
          changed: { name: 'changed', endpoints: [{ host: 'c.example.com' }] },
          gone: { name: 'gone', endpoints: [{ host: 'g.example.com' }] },
        },
      },
      candidateEffectivePolicy: {
        networkPolicies: {
          kept: { name: 'kept', endpoints: [{ host: 'k.example.com' }] },
          changed: {
            name: 'changed',
            endpoints: [{ host: 'c.example.com', port: 8443 }],
          },
          allow_pypi_org_443: pypi.proposedRule!,
        },
      },
    });
    expect(changes.map((c) => [c.kind, c.name])).toEqual([
      ['changes', 'changed'],
      ['adds', 'allow_pypi_org_443'],
      ['removes', 'gone'],
    ]);
  });

  it('falls back to the proposed rule when the gateway sends no candidate', () => {
    expect(proposalChanges(pypi)).toEqual([
      {
        kind: 'adds',
        name: 'allow_pypi_org_443',
        endpoints: ['pypi.org:443, any TCP traffic (not inspected)'],
        programs: ['/usr/bin/curl'],
      },
    ]);
  });
});

describe('isSimpleRule', () => {
  it('takes one plain TCP endpoint, or REST with a preset', () => {
    expect(isSimpleRule(pypi.proposedRule)).toBe(true);
    expect(
      isSimpleRule({
        endpoints: [
          {
            host: 'api.github.com',
            port: 443,
            protocol: 'rest',
            access: 'NETWORK_ACCESS_PRESET_READ_ONLY',
          },
        ],
      }),
    ).toBe(true);
  });

  it('leaves to JSON what the host form cannot carry whole', () => {
    expect(isSimpleRule(undefined)).toBe(false);
    expect(
      isSimpleRule({
        endpoints: [{ host: 'a.example.com' }, { host: 'b.example.com' }],
      }),
    ).toBe(false);
    expect(
      isSimpleRule({
        endpoints: [
          {
            host: 'api.github.com',
            protocol: 'rest',
            rules: [{ allow: { method: 'GET', path: '/repos/**' } }],
          },
        ],
      }),
    ).toBe(false);
    expect(
      isSimpleRule({
        endpoints: [{ host: 'mcp.example.com', protocol: 'mcp' }],
      }),
    ).toBe(false);
  });
});
