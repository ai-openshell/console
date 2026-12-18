# Agent starters

An agent starter is an agent the console knows how to set up: an image, the
command that starts the agent, and a provider profile tested with that
agent. New agent offers the starters; picking one imports its profile into
the workspace, creates a provider that holds the model key, adds the
starter's template and starts a sandbox from it. The gateway has no agent
object: the template is an ordinary sandbox template with a label and
annotations, and the sandbox an ordinary sandbox.

A starter is offered only when it has passed the check below on the gateway
release the branch pins. One that fails is fixed or hidden, never offered
with a warning.

## A starter's file

Each starter is one JSON file in
[`frontend/src/agents/starters/`](../frontend/src/agents/starters), named
after its id. New agent reads them through
[`frontend/src/agents/starters.ts`](../frontend/src/agents/starters.ts), and
the check reads the same files.

| Field | What it is |
|---|---|
| `id`, `displayName`, `description` | The starter, and the name of the template it adds |
| `image` | The sandbox image, as the template names it |
| `command` | The command that starts the agent in the sandbox's terminal |
| `environment` | What the terminal sets when it starts the agent. A value may hold `{{baseUrl}}`, `{{model}}` and `{{credentialEnv}}`, filled from the chosen provider: its model endpoint, its model and the env var its key is stored under |
| `networkPolicies` | Rules the agent needs beyond its model endpoint, added to the sandbox's policy |
| `profile` | The provider profile the starter bundles, as the BFF imports one (`POST .../provider-profiles`). It must list the agent's own binaries, or the sandbox does not let the agent reach its model |
| `check.api` | The API the agent calls its model with. The stand-in speaks the OpenAI chat completions API, so `openai` is the only value |
| `check.prompt` | One non-interactive prompt, as a command (`["opencode", "run", "Say hello."]`) |
| `hidden` | Why New agent does not offer it. A hidden starter is not checked |

An agent's sandbox is created with the create form's locked-down policy,
kept as JSON in
[`frontend/src/agents/agentSandboxPolicy.json`](../frontend/src/agents/agentSandboxPolicy.json)
so that the check sends the same one. The provider adds its endpoints to
it, and the starter's `networkPolicies` add the rest.

## How a starter is checked

[`scripts/starters/verify.mjs`](../scripts/starters/verify.mjs) drives the
BFF's REST API, as New agent does, for each starter that is not hidden:

1. creates a workspace of its own, imports the starter's profile, creates a
   provider of it and adds the starter's template;
2. creates a sandbox from the template with the provider and the agent
   policy, and waits for it to be `Ready`;
3. runs `check.prompt` once through the terminal socket, with the starter's
   `environment`, against a stand-in model endpoint;
4. fails when the prompt exits non-zero, when its output lacks the
   stand-in's reply, when the stand-in got no request carrying the
   provider's key, or when the sandbox logged any request its policy
   blocked.

The stand-in ([`scripts/starters/stand-in-model.mjs`](../scripts/starters/stand-in-model.mjs))
runs in Docker on the Docker host's network, and a sandbox reaches it at
`host.openshell.internal`, which the gateway's Docker driver maps to the
host. The check imports the starter's profile with its endpoints replaced
by the stand-in's and everything else kept, so the profile's binaries and
credentials are what is tested. The stand-in answers only the key the check
gave the provider, which the sandbox never sees: a completed request shows
that the gateway put the key in. No real model key is used.

What it does not cover: the real model endpoint the profile names, compute
drivers other than Docker, and anything the agent does after its first
answer.

### When it runs

[`.github/workflows/starters.yml`](../.github/workflows/starters.yml) runs
the check on the gateway `deploy/ci/gateway-pins.json` pins:

- on a pull request that changes a starter, the check, the compat stack,
  the pins or the SDK, and on every bump pull request;
- once a week, because a starter's image is not pinned and the agent in it
  can change;
- by hand (Run workflow).

On any other pull request its job is skipped, which counts as passing.

To run it on your machine, against the gateway `make gateway` started:

```sh
make starters                    # every starter
make starters STARTER=opencode   # one
```

It builds the BFF and starts it on port 9181 (`STARTERS_BFF_PORT`), and runs
the stand-in on port 11700 (`STAND_IN_PORT`). `STARTER_KEEP=1` leaves the
workspace and the sandbox of each starter, to look at them afterwards.

### When a starter fails

The job's summary names the starter and why. Either fix the starter in the
same pull request, or set `hidden` to the reason, which takes it out of New
agent until it passes again. On a bump pull request that is the choice
between following the new release and keeping the starter offered.

## The starters

### OpenCode

Checked on gateway 0.1.12, Docker driver, with OpenCode 1.2.18 from the
community `base` image.

- **Configuration without files.** OpenCode reads its whole configuration
  from `OPENCODE_CONFIG_CONTENT`, so nothing is written in the sandbox. It
  names the provider's endpoint and model, and the key as
  `{env:OPENAI_API_KEY}`, which the sandbox holds as a placeholder.
  `small_model` is the same model: without it OpenCode titles the session
  with its own hosted model at `opencode.ai`, which the policy blocks.
  `OPENCODE_DISABLE_MODELS_FETCH` stops it fetching `models.dev`.
- **Profile.** It lists `/usr/bin/opencode` and
  `/usr/lib/node_modules/opencode-ai/**`: the first is a launcher, and the
  connections come from `.opencode` under the second. OpenShell's own
  `openai` and `anthropic` example profiles list only `curl`.
- **The npm registry.** At start OpenCode installs its plugin package,
  `@opencode-ai/plugin`, into its configuration directory, from
  `registry.npmjs.org`. The starter allows that for OpenCode's binaries,
  read-only, with `allowEncodedSlash` for the scoped package's `%2F`.
