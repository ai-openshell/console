// Unit tests for the parts of the starter check that need no gateway.
//   node --test scripts/starters/verify.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { createStandIn, MODEL, REPLY } from './stand-in-model.mjs';
import {
  AGENT_POLICY,
  STAND_IN_MODEL,
  STAND_IN_REPLY,
  countBy,
  credentialEnvOf,
  deniedLines,
  fillEnvironment,
  plainText,
  policyOf,
  problemsOf,
  profileForStandIn,
  readStarters,
  templateOf,
} from './verify.mjs';

const starters = readStarters();

test('every starter in the repository can be checked', () => {
  assert.ok(starters.length > 0);
  for (const starter of starters) {
    assert.deepEqual(problemsOf(starter), [], starter.id);
  }
});

test('a starter without a check or a profile is refused, unless hidden', () => {
  const bare = {
    id: 'x',
    displayName: 'X',
    description: 'x',
    image: 'img',
    command: ['x'],
  };
  assert.deepEqual(problemsOf(bare), [
    'profile is missing',
    'check.api must be "openai", the API the stand-in speaks',
    'check.prompt is missing',
  ]);
  assert.deepEqual(problemsOf({ ...bare, hidden: 'no image yet' }), []);
});

test('the check and the stand-in agree on the reply and the model', () => {
  assert.equal(STAND_IN_REPLY, REPLY);
  assert.equal(STAND_IN_MODEL, MODEL);
});

test('the credential env var is the first env var, else the name', () => {
  assert.equal(
    credentialEnvOf({ credentials: [{ name: 'api_key', envVars: ['A', 'B'] }] }),
    'A',
  );
  assert.equal(credentialEnvOf({ credentials: [{ name: 'TOKEN' }] }), 'TOKEN');
  assert.equal(credentialEnvOf({}), undefined);
});

test('placeholders are filled, and one nothing fills is an error', () => {
  assert.deepEqual(
    fillEnvironment(
      { URL: '{{baseUrl}}/x', KEY: '{env:{{credentialEnv}}}', PLAIN: 'p' },
      { baseUrl: 'http://h:1/v1', credentialEnv: 'OPENAI_API_KEY' },
    ),
    { URL: 'http://h:1/v1/x', KEY: '{env:OPENAI_API_KEY}', PLAIN: 'p' },
  );
  assert.throws(() => fillEnvironment({ A: '{{nope}}' }, {}), /\{\{nope\}\}/);
  assert.deepEqual(fillEnvironment(undefined, {}), {});
});

test("the stand-in profile keeps everything but the profile's endpoints", () => {
  const profile = {
    id: 'p',
    credentials: [{ name: 'k' }],
    binaries: [{ path: '/usr/bin/agent' }],
    networkEndpoints: [{ host: 'api.example.com', port: 443 }],
  };
  const aimed = profileForStandIn(profile, 'p-1', 'host.docker.internal', 11700);
  assert.equal(aimed.id, 'p-1');
  assert.deepEqual(aimed.credentials, profile.credentials);
  assert.deepEqual(aimed.binaries, profile.binaries);
  assert.deepEqual(aimed.networkEndpoints, [
    {
      host: 'host.docker.internal',
      port: 11700,
      protocol: 'rest',
      access: 'NETWORK_ACCESS_PRESET_READ_WRITE',
      enforcement: 'NETWORK_ENFORCEMENT_MODE_ENFORCE',
    },
  ]);
});

test('the template is labelled and annotated as an agent', () => {
  const starter = starters[0];
  const template = templateOf(starter, starter.id, 'profile-1');
  assert.equal(template.labels['console.openshell.ai/kind'], 'agent');
  assert.equal(
    template.annotations['console.openshell.ai/command'],
    JSON.stringify(starter.command),
  );
  assert.equal(template.annotations['console.openshell.ai/profiles'], 'profile-1');
  assert.equal(template.spec.workload.image, starter.image);
});

test("the sandbox policy is the agent policy plus the starter's rules", () => {
  const base = JSON.parse(readFileSync(AGENT_POLICY, 'utf8'));
  const policy = policyOf(base, { networkPolicies: { r: { name: 'r' } } });
  assert.deepEqual(policy.filesystem, base.filesystem);
  assert.deepEqual(policy.networkPolicies, { r: { name: 'r' } });
  assert.deepEqual(policyOf(base, {}).networkPolicies, {});
});

test('denied log lines are found by their text or their fields', () => {
  const logs = [
    { message: 'NET:OPEN [INFO] ALLOWED /usr/bin/curl -> a.example:443' },
    {
      message:
        'NET:OPEN [MED] DENIED /usr/bin/opencode(92) -> registry.npmjs.org:443 [policy:- engine:opa]',
    },
    { message: 'NET:REFUSE [MED] DENIED opencode.ai [reason:policy_dns_ineligible]' },
    { message: 'decision', fields: { action: 'denied' } },
    { message: 'the word denied in prose is not a decision' },
  ];
  assert.deepEqual(
    deniedLines(logs).map((line) => logs.indexOf(line)),
    [1, 2, 3],
  );
});

test('repeated block lines are counted, not repeated', () => {
  assert.deepEqual(countBy(['a', 'b', 'a']), [
    ['a', 2],
    ['b', 1],
  ]);
});

test('terminal output loses its escape sequences', () => {
  assert.equal(
    plainText('\x1b[1m> build\x1b[0m\r\n\x1b]0;title\x07Hello'),
    '> build\nHello',
  );
});

test('the stand-in answers only the provider key, streamed or not', async () => {
  const server = createStandIn('right-key');
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (key, body) =>
    fetch(`${base}/v1/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  try {
    assert.equal((await post('placeholder', { model: MODEL })).status, 401);
    const plain = await (await post('right-key', { model: MODEL })).json();
    assert.equal(plain.choices[0].message.content, REPLY);
    const streamed = await (await post('right-key', { model: MODEL, stream: true })).text();
    assert.match(streamed, /Hello from the stand-in model\./);
    assert.match(streamed, /data: \[DONE\]/);
    const models = await (await fetch(`${base}/v1/models`)).json();
    assert.equal(models.data[0].id, MODEL);
    const seen = await (await fetch(`${base}/seen`)).json();
    assert.deepEqual(
      seen.filter((r) => r.method === 'POST').map((r) => r.authorized),
      [false, true, true],
    );
  } finally {
    server.close();
  }
});
