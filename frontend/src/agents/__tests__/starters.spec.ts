import { readdirSync } from 'fs';
import { join } from 'path';
import { policyTemplates } from '../../components/policy/policyTemplates';
import { BINDINGS, resolveChoice, validateCatalog } from '../catalog';
import { STARTERS, agentSandboxPolicy, offeredStarters } from '../starters';

describe('agent catalog', () => {
  it('registers every recipe and binding and rejects malformed choices', () => {
    expect(
      readdirSync(join(__dirname, '..', 'starters'))
        .filter((name) => name.endsWith('.json'))
        .sort(),
    ).toEqual(STARTERS.map((starter) => `${starter.id}.json`).sort());
    expect(
      readdirSync(join(__dirname, '..', 'bindings'))
        .filter((name) => name.endsWith('.json'))
        .sort(),
    ).toEqual(BINDINGS.map((binding) => `${binding.id}.json`).sort());
    expect(validateCatalog(STARTERS, BINDINGS)).toEqual([]);
    expect(validateCatalog(STARTERS, [...BINDINGS, BINDINGS[0]])).toContain(
      `duplicate or missing binding ${BINDINGS[0].id}`,
    );
    expect(
      resolveChoice(STARTERS[0].id, BINDINGS[0].id, 'unknown'),
    ).toBeUndefined();
    expect(offeredStarters()).toEqual(
      STARTERS.filter((starter) => !starter.hidden),
    );
  });

  it('matches the locked-down policy and adds agent-only network rules', () => {
    expect(agentSandboxPolicy()).toEqual(
      policyTemplates.find((item) => item.id === 'locked-down')?.policy,
    );
    expect(agentSandboxPolicy(STARTERS[0]).networkPolicies).toEqual(
      STARTERS[0].networkPolicies,
    );
  });
});
