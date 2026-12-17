#!/usr/bin/env node
// Checks each agent starter end to end on a real gateway, through the BFF's
// REST API, the way New agent sets one up (ai-openshell/console#168):
//
//   1. imports the starter's provider profile into a workspace of its own,
//      creates a provider of it and adds the starter's template;
//   2. creates a sandbox from the template, with the providers and the
//      console's default agent policy, and waits for it to be ready;
//   3. runs the starter's prompt command once, through the terminal socket,
//      against a stand-in model endpoint, so no real model key is needed;
//   4. fails when the command exits non-zero, when its output lacks the
//      stand-in's reply, when the stand-in saw no request with the provider's
//      key, or when the sandbox's policy blocked any request it made.
//
// The starter's profile is imported with its endpoints replaced by the
// stand-in's; everything else in it (credentials, binaries) is used as it
// is, so a profile that does not let the agent's own binary through fails.
//
//   BFF_URL=http://localhost:9080 node scripts/starters/verify.mjs [starter-id ...]
//
// Environment:
//   BFF_URL            the BFF to drive, started with AUTH_DISABLED (required)
//   STAND_IN_HOST      the host a sandbox reaches the stand-in at
//                      (default host.openshell.internal, which the Docker
//                      driver maps to the gateway's host address: the Docker
//                      host, on whose network the stand-in listens)
//   STAND_IN_PORT      the port the stand-in listens on (default 11700)
//   STAND_IN_IMAGE     the image the stand-in runs in (default node:22-alpine)
//   STARTER_KEEP=1     leave what a check created, to look at it afterwards
//
// Needs Node 22 (fetch and WebSocket) and docker. Exits 1 when a starter
// fails, 2 when the check itself cannot run.

import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
export const STARTERS_DIR = join(ROOT, 'frontend/src/agents/starters');
export const AGENT_POLICY = join(
  ROOT,
  'frontend/src/agents/agentSandboxPolicy.json',
);

// The reply and model of scripts/starters/stand-in-model.mjs.
export const STAND_IN_REPLY = 'Hello from the stand-in model.';
export const STAND_IN_MODEL = 'stand-in';

// The label and annotations New agent gives an agent's template and its
// sandbox (docs/agent-starters.md).
export const AGENT_LABEL = 'console.openshell.ai/kind';
export const SANDBOX_AGENT_LABEL = 'console.openshell.ai/agent';
export const ANNOTATIONS = {
  displayName: 'console.openshell.ai/display-name',
  command: 'console.openshell.ai/command',
  profiles: 'console.openshell.ai/profiles',
  starter: 'console.openshell.ai/starter',
  description: 'description',
};

const READY_TIMEOUT_MS = 10 * 60 * 1000;
const PROMPT_TIMEOUT_MS = 5 * 60 * 1000;
// Log lines reach the gateway a little after the request they record.
const LOG_SETTLE_MS = 5000;

// --- Pure parts, unit-tested in verify.test.mjs ---

export const readStarters = (dir = STARTERS_DIR) =>
  readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')));

// The env var the provider's credential is stored under and the agent reads
// it from: the profile credential's first env var, else its name.
export const credentialEnvOf = (profile) => {
  const credential = profile.credentials?.[0];
  if (!credential) return undefined;
  return credential.envVars?.[0] ?? credential.name;
};

// A starter's environment with {{baseUrl}}, {{model}} and {{credentialEnv}}
// filled in. New agent fills them from the chosen provider; the check fills
// them from the stand-in. An unknown placeholder is an error, so a starter
// cannot ship one nothing fills.
export const fillEnvironment = (environment, values) =>
  Object.fromEntries(
    Object.entries(environment ?? {}).map(([key, value]) => [
      key,
      value.replace(/\{\{(\w+)\}\}/g, (_, name) => {
        if (!(name in values)) {
          throw new Error(`${key} uses {{${name}}}, which nothing fills`);
        }
        return values[name];
      }),
    ]),
  );

// The starter's profile, aimed at the stand-in: one plain-HTTP endpoint in
// place of the profile's own. Credentials, binaries and the rest are kept.
export const profileForStandIn = (profile, id, host, port) => ({
  ...profile,
  id,
  networkEndpoints: [
    {
      host,
      port,
      protocol: 'rest',
      access: 'NETWORK_ACCESS_PRESET_READ_WRITE',
      enforcement: 'NETWORK_ENFORCEMENT_MODE_ENFORCE',
    },
  ],
  endpoints: undefined,
});

// The template New agent adds for a starter.
export const templateOf = (starter, name, profileId) => ({
  name,
  labels: { [AGENT_LABEL]: 'agent' },
  annotations: {
    [ANNOTATIONS.displayName]: starter.displayName,
    [ANNOTATIONS.description]: starter.description,
    [ANNOTATIONS.command]: JSON.stringify(starter.command),
    [ANNOTATIONS.profiles]: profileId,
    [ANNOTATIONS.starter]: starter.id,
  },
  spec: { workload: { image: starter.image } },
});

// The policy New agent creates the agent's sandbox with: the console's
// default agent policy, plus the network rules the agent itself needs beyond
// its model endpoint, which the provider adds.
export const policyOf = (base, starter) => ({
  ...base,
  networkPolicies: {
    ...(base.networkPolicies ?? {}),
    ...(starter.networkPolicies ?? {}),
  },
});

// What makes a starter unfit to check, before anything is created.
export const problemsOf = (starter) => {
  const problems = [];
  for (const field of ['id', 'displayName', 'description', 'image']) {
    if (typeof starter[field] !== 'string' || !starter[field]) {
      problems.push(`${field} is missing`);
    }
  }
  if (!Array.isArray(starter.command) || starter.command.length === 0) {
    problems.push('command is missing');
  }
  if (starter.hidden) return problems;
  if (!starter.profile?.id) problems.push('profile is missing');
  else if (!credentialEnvOf(starter.profile)) {
    problems.push('profile declares no credential');
  }
  if (starter.check?.api !== 'openai') {
    problems.push('check.api must be "openai", the API the stand-in speaks');
  }
  if (!Array.isArray(starter.check?.prompt) || !starter.check.prompt.length) {
    problems.push('check.prompt is missing');
  }
  return problems;
};

// The log lines that record a request the policy blocked. The supervisor
// writes an OCSF line for each decision, with the action in its fields and
// in its text (`NET:OPEN [MED] DENIED <binary> -> <host>:<port>`).
export const deniedLines = (logs) =>
  logs.filter((line) => {
    const fields = line.fields ?? {};
    const action = String(fields.action ?? fields.disposition ?? '');
    return /^(denied|deny|blocked|block)$/i.test(action) ||
      /\bDENIED\b/.test(line.message ?? '');
  });

// Each distinct value once, with how often it came.
export const countBy = (values) => {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts];
};

// Terminal output without escape sequences.
export const plainText = (text) =>
  text
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b\][^\x07]*(\x07|\x1b\\)/g, '')
    .replace(/\r/g, '');

// --- The check ---

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const suffix = () => randomBytes(3).toString('hex');

const api = (base) => {
  const call = async (method, path, body) => {
    const res = await fetch(`${base}/api/v1${path}`, {
      method,
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      data = text;
    }
    if (!res.ok) {
      const message = data?.message ?? text;
      throw new Error(`${method} ${path}: ${res.status} ${message}`);
    }
    return data;
  };
  return {
    get: (path) => call('GET', path),
    post: (path, body) => call('POST', path, body ?? {}),
    del: (path) => call('DELETE', path),
  };
};

const docker = (...args) =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: 'pipe' }).trim();

// Starts the stand-in on the Docker host's network, where the Docker driver
// runs each sandbox's supervisor, and returns how to read what it saw.
const startStandIn = ({ port, image, key }) => {
  const name = `console-starter-stand-in-${suffix()}`;
  docker(
    'run', '-d', '--rm', '--name', name, '--network', 'host',
    '-e', `STAND_IN_KEY=${key}`,
    '-v', `${HERE}:/app:ro`,
    image, 'node', '/app/stand-in-model.mjs', String(port),
  );
  const seen = () =>
    JSON.parse(
      docker('exec', name, 'wget', '-qO-', `http://127.0.0.1:${port}/seen`),
    );
  for (let i = 0; i < 30; i += 1) {
    try {
      seen();
      return { name, seen, stop: () => docker('rm', '-f', name) };
    } catch {
      execFileSync('sleep', ['1']);
    }
  }
  let logs = '';
  try {
    logs = docker('logs', name);
  } catch {
    // The container may be gone already.
  }
  try {
    docker('rm', '-f', name);
  } catch {
    // Nothing to remove.
  }
  throw new Error(`the stand-in model did not start: ${logs}`);
};

const waitForReady = async (call, workspace, name) => {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  for (;;) {
    const sandbox = await call.get(
      `/workspaces/${workspace}/sandboxes/${name}`,
    );
    const phase = sandbox.status?.phase;
    if (phase === 'READY') return;
    const conditions = sandbox.status?.conditions ?? [];
    const invalid = conditions.find((c) => c.reason === 'ConfigurationInvalid');
    if (invalid) throw new Error(`policy refused: ${invalid.message}`);
    if (phase === 'ERROR') {
      const why = conditions.find((c) => c.status === 'False' && c.message);
      throw new Error(`sandbox failed: ${why?.message ?? 'no reason given'}`);
    }
    if (Date.now() > deadline) {
      throw new Error(`sandbox not ready after 10 minutes (phase ${phase})`);
    }
    await sleep(2000);
  }
};

// Runs one command through the terminal socket, as the console's terminal
// starts an agent, and resolves with its output and exit code. The BFF
// closes the socket normally with the exit code as the reason.
export const runInTerminal = (base, workspace, name, command, environment) =>
  new Promise((done, fail) => {
    const url = new URL(
      `/api/v1/workspaces/${workspace}/sandboxes/${name}/terminal`,
      base,
    );
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.search = 'cols=200&rows=50&start=message';
    const origin = new URL(base).origin;
    const socket = new WebSocket(url, { headers: { origin } });
    socket.binaryType = 'arraybuffer';
    let output = '';
    const decoder = new TextDecoder();
    const timer = setTimeout(() => {
      socket.close();
      fail(new Error(`no exit after ${PROMPT_TIMEOUT_MS / 1000}s:\n${plainText(output)}`));
    }, PROMPT_TIMEOUT_MS);
    socket.onopen = () =>
      socket.send(JSON.stringify({ type: 'start', command, environment }));
    socket.onmessage = (event) => {
      output +=
        typeof event.data === 'string'
          ? event.data
          : decoder.decode(event.data, { stream: true });
    };
    socket.onerror = () => {};
    socket.onclose = (event) => {
      clearTimeout(timer);
      const text = plainText(output);
      if (event.code !== 1000 || !/^-?\d+$/.test(event.reason)) {
        fail(new Error(`terminal closed ${event.code} ${event.reason}:\n${text}`));
        return;
      }
      done({ output: text, exitCode: Number(event.reason) });
    };
  });

const checkStarter = async (base, starter, standIn, log) => {
  const call = api(base);
  // The gateway takes workspace names of at most 19 characters (0.1.12).
  const workspace = `starter-${suffix()}`;
  const profileId = `${starter.profile.id}-${suffix()}`;
  const providerName = `${starter.id}-model`;
  const templateName = starter.id;
  const sandboxName = `${starter.id}-check`;
  const credentialEnv = credentialEnvOf(starter.profile);
  const cleanups = [];
  const ws = `/workspaces/${workspace}`;

  try {
    log(`workspace ${workspace}`);
    await call.post('/workspaces', { name: workspace });
    cleanups.push(() => call.del(ws));

    const profile = profileForStandIn(
      starter.profile,
      profileId,
      standIn.host,
      standIn.port,
    );
    const imported = await call.post(`${ws}/provider-profiles`, {
      profiles: [profile],
    });
    if (!imported.imported) {
      const why = (imported.diagnostics ?? [])
        .map((d) => (d.field ? `${d.field}: ${d.message}` : d.message))
        .join('; ');
      throw new Error(`profile not imported: ${why || 'no diagnostics'}`);
    }
    cleanups.push(() => call.del(`${ws}/provider-profiles/${profileId}`));
    log(`profile ${profileId} imported`);

    await call.post(`${ws}/providers`, {
      name: providerName,
      type: profileId,
      profileWorkspace: workspace,
      credentials: { [credentialEnv]: standIn.key },
    });
    cleanups.push(() => call.del(`${ws}/providers/${providerName}`));
    log(`provider ${providerName} created`);

    await call.post(`${ws}/templates`, templateOf(starter, templateName, profileId));
    cleanups.push(() => call.del(`${ws}/templates/${templateName}`));
    log(`template ${templateName} created`);

    const policy = policyOf(
      JSON.parse(readFileSync(AGENT_POLICY, 'utf8')),
      starter,
    );
    await call.post(`${ws}/sandboxes/from-template`, {
      name: sandboxName,
      templateName,
      providers: [providerName],
      labels: { [SANDBOX_AGENT_LABEL]: templateName },
      annotations: {
        [ANNOTATIONS.displayName]: starter.displayName,
        [ANNOTATIONS.command]: JSON.stringify(starter.command),
      },
      policy,
    });
    // A delete may only be accepted; the workspace is removed once the
    // sandbox is gone.
    cleanups.push(async () => {
      await call.del(`${ws}/sandboxes/${sandboxName}`);
      for (let i = 0; i < 60; i += 1) {
        try {
          await call.get(`${ws}/sandboxes/${sandboxName}`);
        } catch {
          return;
        }
        await sleep(2000);
      }
    });
    log(`sandbox ${sandboxName} created, waiting for Ready`);
    await waitForReady(call, workspace, sandboxName);
    log('sandbox ready');

    const environment = fillEnvironment(starter.environment, {
      baseUrl: `http://${standIn.host}:${standIn.port}/v1`,
      model: STAND_IN_MODEL,
      credentialEnv,
    });
    const seenBefore = standIn.seen().length;
    log(`running ${JSON.stringify(starter.check.prompt)}`);
    const { output, exitCode } = await runInTerminal(
      base,
      workspace,
      sandboxName,
      starter.check.prompt,
      environment,
    );

    await sleep(LOG_SETTLE_MS);
    // The sandbox is new, so every block it logged is the agent's.
    const { logs = [] } = await call.get(
      `${ws}/sandboxes/${sandboxName}/logs?lines=5000`,
    );
    const denied = deniedLines(logs);
    const answered = standIn
      .seen()
      .slice(seenBefore)
      .filter((r) => r.method === 'POST' && r.authorized);

    const failures = [];
    if (exitCode !== 0) failures.push(`the prompt exited ${exitCode}`);
    if (!output.includes(STAND_IN_REPLY)) {
      failures.push("the output does not hold the stand-in's reply");
    }
    if (answered.length === 0) {
      failures.push("the stand-in got no request with the provider's key");
    }
    for (const [message, count] of countBy(denied.map((l) => l.message))) {
      failures.push(`blocked${count > 1 ? ` (${count} times)` : ''}: ${message}`);
    }
    return { failures, output, denied };
  } finally {
    if (process.env.STARTER_KEEP !== '1') {
      for (const cleanup of cleanups.reverse()) {
        try {
          await cleanup();
        } catch (error) {
          log(`cleanup: ${error.message}`);
        }
      }
    }
  }
};

const summary = (lines) => {
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
  }
};

const main = async () => {
  const base = process.env.BFF_URL;
  if (!base) {
    console.error('verify: set BFF_URL to a BFF started with AUTH_DISABLED');
    return 2;
  }
  const wanted = process.argv.slice(2);
  const starters = readStarters().filter(
    (s) => wanted.length === 0 || wanted.includes(s.id),
  );
  const unknown = wanted.filter((id) => !starters.some((s) => s.id === id));
  if (unknown.length) {
    console.error(`verify: no starter ${unknown.join(', ')}`);
    return 2;
  }

  const invalid = starters
    .map((s) => [s.id ?? '(no id)', problemsOf(s)])
    .filter(([, problems]) => problems.length);
  for (const [id, problems] of invalid) {
    console.error(`verify: ${id}: ${problems.join('; ')}`);
  }
  if (invalid.length) return 1;

  const gateway = await api(base).get('/gateway/compatibility');
  console.log(`gateway ${gateway.gatewayVersion}`);
  const rows = [
    `### Agent starters on gateway ${gateway.gatewayVersion}`,
    '',
    '| Starter | Result |',
    '|---|---|',
  ];

  const standIn = {
    host: process.env.STAND_IN_HOST || 'host.openshell.internal',
    port: Number(process.env.STAND_IN_PORT || 11700),
    key: `stand-in-${randomBytes(12).toString('hex')}`,
  };
  const server = startStandIn({
    port: standIn.port,
    image: process.env.STAND_IN_IMAGE || 'node:22-alpine',
    key: standIn.key,
  });
  standIn.seen = server.seen;

  let failed = 0;
  try {
    for (const starter of starters) {
      if (starter.hidden) {
        console.log(`\n${starter.id}: hidden, not checked (${starter.hidden})`);
        rows.push(`| ${starter.displayName} | hidden: ${starter.hidden} |`);
        continue;
      }
      console.log(`\n${starter.id}:`);
      const log = (message) => console.log(`  ${message}`);
      try {
        const { failures, output } = await checkStarter(
          base,
          starter,
          standIn,
          log,
        );
        if (failures.length === 0) {
          console.log(`${starter.id}: PASS`);
          rows.push(`| ${starter.displayName} | passed |`);
          continue;
        }
        failed += 1;
        console.log(`  output:\n${output.replace(/^/gm, '    ')}`);
        for (const failure of failures) console.log(`  FAIL ${failure}`);
        rows.push(`| ${starter.displayName} | failed: ${failures.join('; ')} |`);
      } catch (error) {
        failed += 1;
        console.log(`  FAIL ${error.message}`);
        rows.push(`| ${starter.displayName} | failed: ${error.message.split('\n')[0]} |`);
      }
    }
  } finally {
    server.stop();
  }

  summary(rows);
  if (failed) {
    console.log(
      `\n${failed} starter(s) failed. Fix them, or hide them from New agent with "hidden" and the reason (docs/agent-starters.md).`,
    );
    return 1;
  }
  return 0;
};

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(`verify: ${error.stack ?? error}`);
      process.exit(2);
    },
  );
}
