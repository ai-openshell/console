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
//      key, when a policy block is observed, or when the log watch is incomplete.
//      No prompt-specific log completion signal exists: the final observation
//      window is bounded and cannot guarantee capture of arbitrarily late logs.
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

import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
export const STARTERS_DIR = join(ROOT, "frontend/src/agents/starters");
export const BINDINGS_DIR = join(ROOT, "frontend/src/agents/bindings");
export const AGENT_POLICY = join(
  ROOT,
  "frontend/src/agents/agentSandboxPolicy.json",
);

// The reply and model of scripts/starters/stand-in-model.mjs.
export const STAND_IN_REPLY = "Hello from the stand-in model.";
export const STAND_IN_MODEL = "stand-in";

// The label and annotations New agent gives an agent's template and its
// sandbox (docs/agent-starters.md).
export const AGENT_LABEL = "console.openshell.ai/kind";
export const SANDBOX_AGENT_LABEL = "console.openshell.ai/agent";
export const ANNOTATIONS = {
  displayName: "console.openshell.ai/display-name",
  command: "console.openshell.ai/command",
  starter: "console.openshell.ai/starter",
  description: "description",
};

const READY_TIMEOUT_MS = 10 * 60 * 1000;
const PROMPT_TIMEOUT_MS = 5 * 60 * 1000;
// Bounded observation after the prompt, not a gateway completion watermark.
const LOG_SETTLE_MS = 10000;
const LOG_BACKFILL_LIMIT = 5000;
const LOG_CONNECT_TIMEOUT_MS = 30000;

// --- Pure parts, unit-tested in verify.test.mjs ---

export const readStarters = (dir = STARTERS_DIR) =>
  readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => JSON.parse(readFileSync(join(dir, file), "utf8")));

export const readBindings = (dir = BINDINGS_DIR) =>
  readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => JSON.parse(readFileSync(join(dir, file), "utf8")));

export const launchEnvironment = (
  starter,
  binding,
  model,
  baseUrl = binding.baseUrl,
) => {
  if (
    starter.launch?.kind !== "opencode" ||
    binding.protocol !== "openai-chat-completions"
  )
    throw new Error("unsupported launch or verifier protocol");
  const config = {
    $schema: "https://opencode.ai/config.json",
    autoupdate: false,
    share: "disabled",
    provider: {
      openshell: {
        npm: "@ai-sdk/openai-compatible",
        name: "OpenShell provider",
        options: { baseURL: baseUrl, apiKey: `{env:${binding.credentialEnv}}` },
        models: {
          [model.id]: {
            name: model.id,
            limit: {
              context: model.contextLimit,
              output: model.outputLimit,
            },
          },
        },
      },
    },
    model: `openshell/${model.id}`,
    small_model: `openshell/${model.id}`,
  };
  return {
    ...starter.launch.environment,
    OPENCODE_CONFIG_CONTENT: JSON.stringify(config),
  };
};

// The env var the provider's credential is stored under and the agent reads
// it from: the profile credential's first env var, else its name.
export const credentialEnvOf = (profile) => {
  const credential = profile.credentials?.[0];
  if (!credential) return undefined;
  return credential.envVars?.[0] ?? credential.name;
};

// The starter's profile, aimed at the stand-in: one plain-HTTP endpoint in
// place of the profile's own. Credentials, binaries and the rest are kept.
export const profileForStandIn = (profile, id, host, port) => ({
  ...profile,
  id,
  networkEndpoints: [
    {
      host,
      port,
      protocol: "rest",
      access: "NETWORK_ACCESS_PRESET_READ_WRITE",
      enforcement: "NETWORK_ENFORCEMENT_MODE_ENFORCE",
    },
  ],
  endpoints: undefined,
});

// The template New agent adds for a starter.
export const templateOf = (starter, name) => ({
  name,
  labels: { [AGENT_LABEL]: "agent" },
  annotations: {
    [ANNOTATIONS.displayName]: starter.displayName,
    [ANNOTATIONS.description]: starter.description,
    [ANNOTATIONS.command]: JSON.stringify(starter.command),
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
export const problemsOf = (starter, binding) => {
  const problems = [];
  for (const field of ["id", "displayName", "description", "image"]) {
    if (typeof starter[field] !== "string" || !starter[field]) {
      problems.push(`${field} is missing`);
    }
  }
  if (!Array.isArray(starter.command) || starter.command.length === 0) {
    problems.push("command is missing");
  }
  if (starter.hidden) return problems;
  if (!binding?.profile?.id) problems.push("profile is missing");
  else if (!credentialEnvOf(binding.profile)) {
    problems.push("profile declares no credential");
  }
  if (
    binding?.protocol !== "openai-chat-completions" ||
    starter.launch?.kind !== "opencode"
  ) {
    problems.push("unsupported launch or verifier protocol");
  }
  if (!Array.isArray(starter.check?.prompt) || !starter.check.prompt.length) {
    problems.push("check.prompt is missing");
  }
  if (
    !binding?.models?.length ||
    !binding.models.some((model) => model.id === binding.defaultModelId)
  ) {
    problems.push("models or default model are missing");
  }
  for (const model of binding?.models ?? []) {
    if (
      !model.id ||
      !Number.isSafeInteger(model.outputLimit) ||
      model.outputLimit <= 0 ||
      !Number.isSafeInteger(model.contextLimit) ||
      model.contextLimit < model.outputLimit
    )
      problems.push(`invalid model ${model.id}`);
  }
  return problems;
};

export const outputLimitProblems = (requests, maxOutputTokens) =>
  maxOutputTokens === undefined
    ? []
    : requests.flatMap(({ maxTokens }) => {
        if (!Number.isSafeInteger(maxTokens) || maxTokens <= 0) {
          return ["the agent did not send a numeric completion token limit"];
        }
        return maxTokens > maxOutputTokens
          ? [
              `the agent requested ${maxTokens} completion tokens; the model allows ${maxOutputTokens}`,
            ]
          : [];
      });

// The log lines that record a request the policy blocked. The supervisor
// writes an OCSF line for each decision, with the action in its fields and
// in its text (`NET:OPEN [MED] DENIED <binary> -> <host>:<port>`).
export const deniedLines = (logs) =>
  logs.filter((line) => {
    const fields = line.fields ?? {};
    const action = String(fields.action ?? fields.disposition ?? "");
    return (
      /^(denied|deny|blocked|block)$/i.test(action) ||
      /\bDENIED\b/.test(line.message ?? "")
    );
  });

// The BFF's SSE watch has no cursor, replay-complete marker or prompt-log
// watermark. Keep one uninterrupted watch from sandbox creation and refuse to
// pass if its bounded replay might have dropped lines or the stream has a gap.
// Only keep blocked decisions, rather than retaining all emitted logs.
export const watchDeniedLogs = (
  base,
  path,
  {
    backfillLimit = LOG_BACKFILL_LIMIT,
    connectTimeoutMs = LOG_CONNECT_TIMEOUT_MS,
  } = {},
) => {
  const controller = new AbortController();
  const denied = [];
  const failures = [];
  let stopped = false;
  let connected = false;
  let logCount = 0;
  let signalReady;
  const ready = new Promise((resolve) => {
    signalReady = resolve;
  });
  const fail = (message) => {
    if (!failures.includes(message)) failures.push(message);
    signalReady();
  };
  const timeout = setTimeout(() => {
    fail("log stream did not connect in time");
    controller.abort();
  }, connectTimeoutMs);

  const frame = (text) => {
    if (text.startsWith(": connected")) {
      connected = true;
      clearTimeout(timeout);
      signalReady();
      return;
    }
    const lines = text.split("\n");
    const kind = lines.find((line) => line.startsWith("event: "))?.slice(7);
    if (!kind) return; // SSE heartbeat / comment
    if (kind === "end" || kind === "stream-error") {
      fail(`log stream ${kind} before observation completed`);
      return;
    }
    if (kind !== "log" && kind !== "warning") return;
    const data = lines
      .filter((line) => line.startsWith("data: "))
      .map((line) => line.slice(6))
      .join("\n");
    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      fail("log stream contained an invalid event");
      return;
    }
    if (kind === "warning") {
      fail(`log stream warning: ${payload.message ?? "unknown warning"}`);
    } else {
      logCount += 1;
      if (logCount >= backfillLimit)
        fail(
          `log stream reached its ${backfillLimit}-line replay limit; earlier decisions may be missing`,
        );
      denied.push(...deniedLines([payload]));
    }
  };

  const worker = (async () => {
    try {
      const response = await fetch(
        `${base}/api/v1${path}?lines=${backfillLimit}`,
        {
          signal: controller.signal,
        },
      );
      if (!response.ok || !response.body) {
        fail(`log stream returned HTTP ${response.status}`);
        return;
      }
      const decoder = new TextDecoder();
      let buffer = "";
      for await (const chunk of response.body) {
        buffer = (buffer + decoder.decode(chunk, { stream: true })).replace(
          /\r\n/g,
          "\n",
        );
        let boundary;
        while ((boundary = buffer.indexOf("\n\n")) !== -1) {
          frame(buffer.slice(0, boundary));
          buffer = buffer.slice(boundary + 2);
        }
        if (buffer.length > 1024 * 1024) {
          fail("log stream event exceeded 1 MiB");
          return;
        }
      }
      if (!stopped)
        fail("log stream disconnected before observation completed");
    } catch (error) {
      if (!stopped && !controller.signal.aborted)
        fail(`log stream disconnected: ${error.message}`);
    } finally {
      clearTimeout(timeout);
      if (!connected && !stopped) fail("log stream ended before connecting");
    }
  })();

  const stop = async () => {
    stopped = true;
    controller.abort();
    await worker;
    return { denied, failures };
  };
  return {
    ready: async () => {
      await ready;
      if (failures.length) throw new Error(failures.join("; "));
    },
    finished: worker,
    stop,
  };
};

// Each distinct value once, with how often it came.
export const countBy = (values) => {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts];
};

export const logDecisionFailures = ({ denied, failures }) => [
  ...failures,
  ...countBy(denied.map((line) => line.message)).map(
    ([message, count]) =>
      `blocked${count > 1 ? ` (${count} times)` : ""}: ${message}`,
  ),
];

// Terminal output without escape sequences.
export const plainText = (text) =>
  text
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b\][^\x07]*(\x07|\x1b\\)/g, "")
    .replace(/\r/g, "");

// --- The check ---

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const suffix = () => randomBytes(3).toString("hex");

const api = (base) => {
  const call = async (method, path, body) => {
    const res = await fetch(`${base}/api/v1${path}`, {
      method,
      headers: body ? { "content-type": "application/json" } : {},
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
    get: (path) => call("GET", path),
    post: (path, body) => call("POST", path, body ?? {}),
    del: (path) => call("DELETE", path),
  };
};

const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8", stdio: "pipe" }).trim();

// Starts the stand-in on the Docker host's network, where the Docker driver
// runs each sandbox's supervisor, and returns how to read what it saw.
const startStandIn = ({ port, image, key }) => {
  const name = `console-starter-stand-in-${suffix()}`;
  docker(
    "run",
    "-d",
    "--rm",
    "--name",
    name,
    "--network",
    "host",
    "-e",
    `STAND_IN_KEY=${key}`,
    "-v",
    `${HERE}:/app:ro`,
    image,
    "node",
    "/app/stand-in-model.mjs",
    String(port),
  );
  const seen = () =>
    JSON.parse(
      docker("exec", name, "wget", "-qO-", `http://127.0.0.1:${port}/seen`),
    );
  for (let i = 0; i < 30; i += 1) {
    try {
      seen();
      return { name, seen, stop: () => docker("rm", "-f", name) };
    } catch {
      execFileSync("sleep", ["1"]);
    }
  }
  let logs = "";
  try {
    logs = docker("logs", name);
  } catch {
    // The container may be gone already.
  }
  try {
    docker("rm", "-f", name);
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
    if (phase === "READY") return;
    const conditions = sandbox.status?.conditions ?? [];
    const invalid = conditions.find((c) => c.reason === "ConfigurationInvalid");
    if (invalid) throw new Error(`policy refused: ${invalid.message}`);
    if (phase === "ERROR") {
      const why = conditions.find((c) => c.status === "False" && c.message);
      throw new Error(`sandbox failed: ${why?.message ?? "no reason given"}`);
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
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.search = "cols=200&rows=50&start=message";
    const origin = new URL(base).origin;
    const socket = new WebSocket(url, { headers: { origin } });
    socket.binaryType = "arraybuffer";
    let output = "";
    const decoder = new TextDecoder();
    const timer = setTimeout(() => {
      socket.close();
      fail(
        new Error(
          `no exit after ${PROMPT_TIMEOUT_MS / 1000}s:\n${plainText(output)}`,
        ),
      );
    }, PROMPT_TIMEOUT_MS);
    socket.onopen = () =>
      socket.send(JSON.stringify({ type: "start", command, environment }));
    socket.onmessage = (event) => {
      output +=
        typeof event.data === "string"
          ? event.data
          : decoder.decode(event.data, { stream: true });
    };
    socket.onerror = () => {};
    socket.onclose = (event) => {
      clearTimeout(timer);
      const text = plainText(output);
      if (event.code !== 1000 || !/^-?\d+$/.test(event.reason)) {
        fail(
          new Error(`terminal closed ${event.code} ${event.reason}:\n${text}`),
        );
        return;
      }
      done({ output: text, exitCode: Number(event.reason) });
    };
  });

const checkStarter = async (base, starter, binding, model, standIn, log) => {
  const call = api(base);
  // The gateway takes workspace names of at most 19 characters (0.1.12).
  const workspace = `starter-${suffix()}`;
  const profileId = `${binding.profile.id}-${suffix()}`;
  const providerName = `${starter.id}-model`;
  const templateName = starter.id;
  const sandboxName = `${starter.id}-check`;
  const credentialEnv = credentialEnvOf(binding.profile);
  const cleanups = [];
  const ws = `/workspaces/${workspace}`;
  let logWatch;

  try {
    log(`workspace ${workspace}`);
    await call.post("/workspaces", { name: workspace });
    cleanups.push(() => call.del(ws));

    const profile = profileForStandIn(
      binding.profile,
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
        .join("; ");
      throw new Error(`profile not imported: ${why || "no diagnostics"}`);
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

    await call.post(`${ws}/templates`, templateOf(starter, templateName));
    cleanups.push(() => call.del(`${ws}/templates/${templateName}`));
    log(`template ${templateName} created`);

    const policy = policyOf(
      JSON.parse(readFileSync(AGENT_POLICY, "utf8")),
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
        "console.openshell.ai/agent-id": starter.id,
        "console.openshell.ai/binding-id": binding.id,
        "console.openshell.ai/model-id": model.id,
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
    logWatch = watchDeniedLogs(
      base,
      `${ws}/sandboxes/${sandboxName}/logs/stream`,
    );
    await logWatch.ready();
    log(`sandbox ${sandboxName} created, waiting for Ready`);
    await waitForReady(call, workspace, sandboxName);
    log("sandbox ready");

    const environment = launchEnvironment(
      starter,
      binding,
      model,
      `http://${standIn.host}:${standIn.port}/v1`,
    );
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
    const { denied, failures: logFailures } = await logWatch.stop();
    const answered = standIn
      .seen()
      .slice(seenBefore)
      .filter((r) => r.method === "POST" && r.authorized);

    const failures = logDecisionFailures({ denied, failures: logFailures });
    if (exitCode !== 0) failures.push(`the prompt exited ${exitCode}`);
    if (!output.includes(STAND_IN_REPLY)) {
      failures.push("the output does not hold the stand-in's reply");
    }
    if (answered.length === 0) {
      failures.push("the stand-in got no request with the provider's key");
    }
    if (answered.some((request) => request.model !== model.id))
      failures.push(`the agent requested a model other than ${model.id}`);
    failures.push(...outputLimitProblems(answered, model.outputLimit));
    return { failures, output, denied };
  } finally {
    if (logWatch) await logWatch.stop();
    if (process.env.STARTER_KEEP !== "1") {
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
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
  }
};

const main = async () => {
  const base = process.env.BFF_URL;
  if (!base) {
    console.error("verify: set BFF_URL to a BFF started with AUTH_DISABLED");
    return 2;
  }
  const wanted = process.argv.slice(2);
  const starters = readStarters().filter(
    (s) => wanted.length === 0 || wanted.includes(s.id),
  );
  const bindings = readBindings();
  const unknown = wanted.filter((id) => !starters.some((s) => s.id === id));
  if (unknown.length) {
    console.error(`verify: no starter ${unknown.join(", ")}`);
    return 2;
  }

  const invalid = starters
    .flatMap((starter) =>
      bindings
        .filter((binding) => binding.agentId === starter.id && !binding.hidden)
        .map((binding) => [binding.id, problemsOf(starter, binding)]),
    )
    .filter(([, problems]) => problems.length);
  for (const starter of starters.filter(
    (item) =>
      !item.hidden &&
      !bindings.some(
        (binding) => binding.agentId === item.id && !binding.hidden,
      ),
  ))
    invalid.push([starter.id, ["no offered binding"]]);
  for (const [id, problems] of invalid) {
    console.error(`verify: ${id}: ${problems.join("; ")}`);
  }
  if (invalid.length) return 1;

  const gateway = await api(base).get("/gateway/compatibility");
  console.log(`gateway ${gateway.gatewayVersion}`);
  const rows = [
    `### Agent starters on gateway ${gateway.gatewayVersion}`,
    "",
    "| Starter | Result |",
    "|---|---|",
  ];

  const standIn = {
    host: process.env.STAND_IN_HOST || "host.openshell.internal",
    port: Number(process.env.STAND_IN_PORT || 11700),
    key: `stand-in-${randomBytes(12).toString("hex")}`,
  };
  const server = startStandIn({
    port: standIn.port,
    image: process.env.STAND_IN_IMAGE || "node:22-alpine",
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
      for (const binding of bindings.filter(
        (item) => item.agentId === starter.id && !item.hidden,
      )) {
        for (const model of binding.models) {
          const name = `${starter.id}/${binding.id}/${model.id}`;
          console.log(`\n${name}:`);
          const log = (message) => console.log(`  ${message}`);
          try {
            const { failures, output } = await checkStarter(
              base,
              starter,
              binding,
              model,
              standIn,
              log,
            );
            if (failures.length === 0) {
              console.log(`${name}: PASS`);
              rows.push(`| ${name} | passed |`);
              continue;
            }
            failed += 1;
            console.log(`  output:\n${output.replace(/^/gm, "    ")}`);
            for (const failure of failures) console.log(`  FAIL ${failure}`);
            rows.push(`| ${name} | failed: ${failures.join("; ")} |`);
          } catch (error) {
            failed += 1;
            console.log(`  FAIL ${error.message}`);
            rows.push(`| ${name} | failed: ${error.message.split("\n")[0]} |`);
          }
        }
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
