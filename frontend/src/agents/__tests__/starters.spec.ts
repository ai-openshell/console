import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

import { policyTemplates } from '../../components/policy/policyTemplates';
import {
  STARTER_PLACEHOLDERS,
  STARTERS,
  agentSandboxPolicy,
  offeredStarters,
} from '../starters';

// The starter check (scripts/starters/verify.mjs) reads every file in this
// directory, and New agent offers what STARTERS lists: the two must be the
// same starters, or one would be offered unchecked.
const STARTERS_DIR = join(__dirname, '..', 'starters');
const files = readdirSync(STARTERS_DIR).filter((file) =>
  file.endsWith('.json'),
);

describe('agent starters', () => {
  it('lists every starter file, under its own id', () => {
    expect(files.map((file) => file.replace(/\.json$/, '')).sort()).toEqual(
      STARTERS.map((starter) => starter.id).sort(),
    );
    for (const file of files) {
      const data = JSON.parse(
        readFileSync(join(STARTERS_DIR, file), 'utf8'),
      ) as { id: string };
      expect(`${data.id}.json`).toBe(file);
    }
  });

  it.each(STARTERS.map((starter) => [starter.id, starter]))(
    '%s has what New agent and the check need',
    (_, starter) => {
      expect(starter.id).toMatch(/^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/);
      expect(starter.displayName).not.toBe('');
      expect(starter.description).not.toBe('');
      expect(starter.image).not.toBe('');
      expect(starter.command.length).toBeGreaterThan(0);
      if (starter.hidden !== undefined) {
        expect(starter.hidden.trim()).not.toBe('');
        return;
      }
      expect(starter.profile.id).toMatch(/^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/);
      expect(starter.profile.credentials?.length).toBeGreaterThan(0);
      expect(starter.profile.binaries?.length).toBeGreaterThan(0);
      expect(starter.check.api).toBe('openai');
      expect(starter.check.prompt.length).toBeGreaterThan(0);
      for (const value of Object.values(starter.environment ?? {})) {
        for (const [, name] of value.matchAll(/\{\{(\w+)\}\}/g)) {
          expect(STARTER_PLACEHOLDERS).toContain(name);
        }
      }
    },
  );

  it('offers exactly the starters that are not hidden, which are the checked ones', () => {
    expect(offeredStarters().map((starter) => starter.id)).toEqual(
      STARTERS.filter((starter) => !starter.hidden).map(
        (starter) => starter.id,
      ),
    );
  });

  it("creates an agent's sandbox with the create form's locked-down policy", () => {
    const lockedDown = policyTemplates.find(
      (template) => template.id === 'locked-down',
    );
    expect(agentSandboxPolicy()).toEqual(lockedDown?.policy);
  });

  it("adds a starter's own network rules to the agent policy", () => {
    const starter = {
      ...STARTERS[0],
      networkPolicies: { extra: { name: 'extra' } },
    };
    expect(agentSandboxPolicy(starter).networkPolicies).toEqual({
      extra: { name: 'extra' },
    });
    expect(agentSandboxPolicy().networkPolicies).toEqual({});
  });
});
