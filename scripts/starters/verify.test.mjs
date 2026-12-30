// Unit tests for the parts of the starter check that need no gateway.
//   node --test scripts/starters/verify.test.mjs

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { test } from "node:test";

import { createStandIn, MODEL, REPLY } from "./stand-in-model.mjs";
import {
  AGENT_POLICY,
  STAND_IN_MODEL,
  STAND_IN_REPLY,
  countBy,
  credentialEnvOf,
  deniedLines,
  outputLimitProblems,
  plainText,
  policyOf,
  problemsOf,
  profileForStandIn,
  readStarters,
  readBindings,
  launchEnvironment,
  logDecisionFailures,
  templateOf,
  watchDeniedLogs,
} from "./verify.mjs";

const starters = readStarters();
const bindings = readBindings();
const launchContract = JSON.parse(
  readFileSync(
    new URL(
      "../../frontend/src/agents/__tests__/launch-contract.json",
      import.meta.url,
    ),
    "utf8",
  ),
);

test("the verifier uses the same launch contract for every offered pairing", () => {
  const offered = starters
    .filter((starter) => !starter.hidden)
    .flatMap((starter) =>
      bindings
        .filter((binding) => binding.agentId === starter.id && !binding.hidden)
        .flatMap((binding) =>
          binding.models.map((model) => ({
            id: `${starter.id}/${binding.id}/${model.id}`,
            starter,
            binding,
            model,
          })),
        ),
    );
  assert.deepEqual(
    offered.map(({ id }) => id).sort(),
    Object.keys(launchContract).sort(),
  );
  for (const { id, starter, binding, model } of offered) {
    const { OPENCODE_CONFIG_CONTENT, ...environment } = launchEnvironment(
      starter,
      binding,
      model,
    );
    assert.deepEqual(
      {
        ...environment,
        OPENCODE_CONFIG_CONTENT: JSON.parse(OPENCODE_CONFIG_CONTENT),
      },
      launchContract[id],
    );
    const standIn = launchEnvironment(
      starter,
      binding,
      model,
      "http://model.test:9000",
    );
    const standInConfig = JSON.parse(standIn.OPENCODE_CONFIG_CONTENT);
    assert.deepEqual(
      {
        ...standIn,
        OPENCODE_CONFIG_CONTENT: {
          ...standInConfig,
          provider: {
            ...standInConfig.provider,
            openshell: {
              ...standInConfig.provider.openshell,
              options: {
                ...standInConfig.provider.openshell.options,
                baseURL: binding.baseUrl,
              },
            },
          },
        },
      },
      launchContract[id],
    );
  }
});

test("every starter in the repository can be checked", () => {
  assert.ok(starters.length > 0);
  for (const starter of starters) {
    for (const binding of bindings.filter(
      (item) => item.agentId === starter.id,
    )) {
      assert.deepEqual(problemsOf(starter, binding), [], binding.id);
    }
  }
});

test("a starter without a check or a profile is refused, unless hidden", () => {
  const bare = {
    id: "x",
    displayName: "X",
    description: "x",
    image: "img",
    command: ["x"],
  };
  assert.ok(problemsOf(bare).includes("profile is missing"));
  assert.deepEqual(problemsOf({ ...bare, hidden: "no image yet" }), []);
  assert.deepEqual(
    problemsOf(starters[0], { ...bindings[0], protocol: "unknown" }),
    ["unsupported launch or verifier protocol"],
  );
});

test("the check and the stand-in agree on the reply and the model", () => {
  assert.equal(STAND_IN_REPLY, REPLY);
  assert.equal(STAND_IN_MODEL, MODEL);
});

test("the credential env var is the first env var, else the name", () => {
  assert.equal(
    credentialEnvOf({
      credentials: [{ name: "api_key", envVars: ["A", "B"] }],
    }),
    "A",
  );
  assert.equal(credentialEnvOf({ credentials: [{ name: "TOKEN" }] }), "TOKEN");
  assert.equal(credentialEnvOf({}), undefined);
});

test("rejects requests above the production model output limit", () => {
  assert.deepEqual(outputLimitProblems([{ maxTokens: 32000 }], 16384), [
    "the agent requested 32000 completion tokens; the model allows 16384",
  ]);
  assert.deepEqual(outputLimitProblems([{ maxTokens: 16384 }], 16384), []);
  assert.deepEqual(outputLimitProblems([{}], 16384), [
    "the agent did not send a numeric completion token limit",
  ]);
  assert.deepEqual(outputLimitProblems([{ maxTokens: 32000 }], undefined), []);
});

test("model limits and endpoint come from the selected binding, not a stand-in default", () => {
  const env = launchEnvironment(
    starters[0],
    bindings[0],
    bindings[0].models[0],
  );
  const config = JSON.parse(env.OPENCODE_CONFIG_CONTENT);
  assert.equal(config.provider.openshell.options.baseURL, bindings[0].baseUrl);
  assert.equal(
    config.provider.openshell.options.apiKey,
    `{env:${bindings[0].credentialEnv}}`,
  );
  assert.equal(config.model, `openshell/${bindings[0].models[0].id}`);
  assert.deepEqual(
    config.provider.openshell.models[bindings[0].models[0].id].limit,
    {
      context: bindings[0].models[0].contextLimit,
      output: bindings[0].models[0].outputLimit,
    },
  );
});

test("the stand-in profile keeps everything but the profile's endpoints", () => {
  const profile = {
    id: "p",
    credentials: [{ name: "k" }],
    binaries: [{ path: "/usr/bin/agent" }],
    networkEndpoints: [{ host: "api.example.com", port: 443 }],
  };
  const aimed = profileForStandIn(
    profile,
    "p-1",
    "host.docker.internal",
    11700,
  );
  assert.equal(aimed.id, "p-1");
  assert.deepEqual(aimed.credentials, profile.credentials);
  assert.deepEqual(aimed.binaries, profile.binaries);
  assert.deepEqual(aimed.networkEndpoints, [
    {
      host: "host.docker.internal",
      port: 11700,
      protocol: "rest",
      access: "NETWORK_ACCESS_PRESET_READ_WRITE",
      enforcement: "NETWORK_ENFORCEMENT_MODE_ENFORCE",
    },
  ]);
});

test("the template is labelled and annotated as an agent", () => {
  const starter = starters[0];
  const template = templateOf(starter, starter.id);
  assert.equal(template.labels["console.openshell.ai/kind"], "agent");
  assert.equal(
    template.annotations["console.openshell.ai/command"],
    JSON.stringify(starter.command),
  );
  assert.equal(
    template.annotations["console.openshell.ai/profiles"],
    undefined,
  );
  assert.equal(template.spec.workload.image, starter.image);
});

test("the sandbox policy is the agent policy plus the starter's rules", () => {
  const base = JSON.parse(readFileSync(AGENT_POLICY, "utf8"));
  const policy = policyOf(base, { networkPolicies: { r: { name: "r" } } });
  assert.deepEqual(policy.filesystem, base.filesystem);
  assert.deepEqual(policy.networkPolicies, { r: { name: "r" } });
  assert.deepEqual(policyOf(base, {}).networkPolicies, {});
});

test("denied log lines are found by their text or their fields", () => {
  const logs = [
    { message: "NET:OPEN [INFO] ALLOWED /usr/bin/curl -> a.example:443" },
    {
      message:
        "NET:OPEN [MED] DENIED /usr/bin/opencode(92) -> registry.npmjs.org:443 [policy:- engine:opa]",
    },
    {
      message:
        "NET:REFUSE [MED] DENIED opencode.ai [reason:policy_dns_ineligible]",
    },
    { message: "decision", fields: { action: "denied" } },
    { message: "the word denied in prose is not a decision" },
  ];
  assert.deepEqual(
    deniedLines(logs).map((line) => logs.indexOf(line)),
    [1, 2, 3],
  );
});

const withLogStream = async (send, check) => {
  const server = createServer((_, response) => {
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.write(": connected\n\n");
    send(response);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  try {
    await check(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
};

const logEvent = (message) =>
  `event: log\ndata: ${JSON.stringify({ message })}\n\n`;

test("an uninterrupted clean log watch has no decision failures", async () => {
  await withLogStream(
    (response) => response.write(logEvent("NET:OPEN ALLOWED model.example")),
    async (base) => {
      const watch = watchDeniedLogs(base, "/logs/stream");
      await watch.ready();
      await new Promise((done) => setTimeout(done, 20));
      assert.deepEqual(logDecisionFailures(await watch.stop()), []);
    },
  );
});

test("a denial is retained even after more than 5,000 later lines", async () => {
  await withLogStream(
    (response) => {
      response.write(logEvent("NET:OPEN DENIED before the tail"));
      for (let i = 0; i < 5001; i += 1)
        response.write(logEvent(`allowed ${i}`));
      response.end();
    },
    async (base) => {
      const watch = watchDeniedLogs(base, "/logs/stream");
      await watch.ready().catch(() => {});
      await watch.finished;
      const result = await watch.stop();
      assert.equal(result.denied.length, 1);
      assert.match(logDecisionFailures(result).join(" "), /replay limit/);
      assert.match(
        logDecisionFailures(result).join(" "),
        /blocked.*before the tail/,
      );
    },
  );
});

test("a denial arriving after the old five-second wait fails", async () => {
  await withLogStream(
    (response) =>
      setTimeout(() => response.write(logEvent("NET:OPEN DENIED late")), 5100),
    async (base) => {
      const watch = watchDeniedLogs(base, "/logs/stream");
      await watch.ready();
      await new Promise((done) => setTimeout(done, 5600));
      const result = await watch.stop();
      assert.match(
        logDecisionFailures(result).join(" "),
        /blocked.*DENIED late/,
      );
    },
  );
});

test("log warnings, stream errors and saturated backfills fail closed", async () => {
  for (const event of [
    'event: warning\ndata: {"message":"lost logs"}\n\n',
    'event: stream-error\ndata: {"message":"disconnected"}\n\n',
    logEvent("allowed") + logEvent("allowed again"),
  ]) {
    await withLogStream(
      (response) => response.end(event),
      async (base) => {
        const watch = watchDeniedLogs(base, "/logs/stream", {
          backfillLimit: 2,
        });
        // A warning can arrive in the same chunk as the connection marker.
        await watch.ready().catch(() => {});
        await watch.finished;
        const result = await watch.stop();
        assert.ok(logDecisionFailures(result).length > 0, event);
      },
    );
  }
});

test("a disconnected log stream is not an empty successful observation", async () => {
  await withLogStream(
    (response) => response.end(),
    async (base) => {
      const watch = watchDeniedLogs(base, "/logs/stream");
      await watch.ready();
      await new Promise((done) => setTimeout(done, 20));
      assert.match(
        logDecisionFailures(await watch.stop()).join(" "),
        /disconnected/,
      );
    },
  );
});

test("repeated block lines are counted, not repeated", () => {
  assert.deepEqual(countBy(["a", "b", "a"]), [
    ["a", 2],
    ["b", 1],
  ]);
});

test("terminal output loses its escape sequences", () => {
  assert.equal(
    plainText("\x1b[1m> build\x1b[0m\r\n\x1b]0;title\x07Hello"),
    "> build\nHello",
  );
});

test("the stand-in answers only the provider key, streamed or not", async () => {
  const server = createStandIn("right-key");
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (key, body) =>
    fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  try {
    assert.equal((await post("placeholder", { model: MODEL })).status, 401);
    const plain = await (await post("right-key", { model: MODEL })).json();
    assert.equal(plain.choices[0].message.content, REPLY);
    const streamed = await (
      await post("right-key", { model: MODEL, stream: true })
    ).text();
    assert.match(streamed, /Hello from the stand-in model\./);
    assert.match(streamed, /data: \[DONE\]/);
    const models = await (await fetch(`${base}/v1/models`)).json();
    assert.equal(models.data[0].id, MODEL);
    const seen = await (await fetch(`${base}/seen`)).json();
    assert.deepEqual(
      seen.filter((r) => r.method === "POST").map((r) => r.authorized),
      [false, true, true],
    );
  } finally {
    server.close();
  }
});
