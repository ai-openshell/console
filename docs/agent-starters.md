# Agent starters

An agent starter is an agent the console knows how to set up: an image, a
command, and a verified agent–provider binding. New agent offers these
recipes and eligible workspace templates. It imports the binding's provider
profile, creates the provider holding the key, adds a template and starts a
sandbox. The gateway has no agent
object: the template is an ordinary sandbox template with a label and
annotations, and the sandbox an ordinary sandbox.

A starter is offered only when it has passed the check below on the gateway
release the branch pins. One that fails is fixed or hidden, never offered
with a warning.

The first New agent flow offers OpenCode with an OpenAI API key, or an existing
provider using the checked `opencode-openai` profile in that workspace. The
default model, GPT-4o mini (`gpt-4o-mini`), is visible before key entry. A
generic `openai` provider is not automatically compatible: its profile does
not authorize OpenCode's binary. The UI starts OpenCode in the sandbox
terminal when the sandbox is Ready, not as a new gateway object.

Admins can make a workspace variant in **Templates → Create template → Start
from OpenCode**. Only its name, display name and description can change while
it remains eligible for New agent. A template with changed image, workload,
command or profile metadata stays in Templates but is not offered as a checked
agent. Advanced settings opens the normal Create sandbox form with the image,
policy and existing provider selected; it does not automatically start an
agent. When a new key was typed, explicitly saving a provider happens first,
with no key in navigation or the template.

## A starter's file

Each agent recipe is one JSON file in
[`frontend/src/agents/starters/`](../frontend/src/agents/starters), named
after its id. Each verified agent–provider pairing is one JSON file in
[`frontend/src/agents/bindings/`](../frontend/src/agents/bindings). The frontend
registers both in `frontend/src/agents/starters.ts` and
`frontend/src/agents/catalog.ts`; the gateway check reads the same files.
To add a provider, add its binding, endpoint, credential, profile and model
limits, register it, then test the pinned-gateway check and real service. To
add an agent, add a recipe and a checked binding (and an adapter if its launch
or model protocol differs). No arbitrary endpoint or model entry is offered.

| Field | What it is |
|---|---|
| `id`, `displayName`, `description` | The starter, and the name of the template it adds |
| `image` | The sandbox image, as the template names it |
| `command` | The command that starts the agent in the sandbox's terminal |
| `launch` | Agent launch kind and non-secret environment flags. OpenCode's config is serialized from the selected binding and model. |
| `networkPolicies` | Rules the agent needs beyond its model endpoint, added to the sandbox's policy |
| Binding `profile` | Workspace-scoped profile for the pairing, including the agent's binaries, credential and model endpoint. |
| Binding `models` and `defaultModelId` | Model IDs and numeric context/output limits, with one default used by the UI and terminal. |
| Binding `protocol` | Model API for verification; currently only `openai-chat-completions`. |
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

1. creates a workspace for each offered recipe/binding/model combination,
   imports its binding profile, creates a provider and adds the agent template;
2. creates a sandbox from the template with the provider and the agent
   policy, and waits for it to be `Ready`;
3. runs `check.prompt` once through the terminal socket, with the selected
   model and limits, against a stand-in model endpoint;
4. watches sandbox logs from creation through the prompt and a bounded
   ten-second post-prompt interval; fails on a denied decision, a stream
   warning/disconnection, or a saturated 5,000-line replay. It also fails
   when the prompt exits non-zero, when its output lacks the
   stand-in's reply, when the stand-in got no request carrying the
   provider's key or selected model/allowed output limit.

The gateway supports resumable log cursors, but the BFF's log SSE endpoint
does not expose them or an acknowledgment that all decisions for a prompt
have arrived. The uninterrupted watch avoids losing earlier lines to a final
tail, and treats known gaps as failures. A clean result only means **no
denial was observed during this bounded check**; a decision delayed beyond
the interval cannot be ruled out. Do not interpret PASS as proof that every
possible asynchronous policy decision was captured.

The stand-in ([`scripts/starters/stand-in-model.mjs`](../scripts/starters/stand-in-model.mjs))
runs in Docker on the Docker host's network, and a sandbox reaches it at
`host.openshell.internal`, which the gateway's Docker driver maps to the
host. The check imports the binding's profile with its endpoints replaced
by the stand-in's and everything else kept, so the profile's binaries and
credentials are what is tested. The stand-in answers only the key the check
gave the provider, which the sandbox never sees: a completed request shows
that the gateway put the key in. No real model key is used.

What it does not cover: the real model endpoint the profile names, compute
drivers other than Docker, interactive OpenCode startup, and anything the
agent does after its first answer. The quick path selects `gpt-4o-mini`; the
stand-in check does **not** prove a real OpenAI key can use that model. Run a
separate real-key smoke check through the secure provider flow before claiming
this path works with a particular account. Never log or check a key into the
repository.

New agent records only non-secret recipe, binding and model IDs on its sandbox.
After refresh, **Start agent** checks the attached provider and workspace
profile again before running that model. Sandboxes without this verified
selection retain a normal terminal; Advanced settings does not claim one-click
verification after the user edits the sandbox configuration.

### Running it

Run it when you change a starter, the check or the agent policy, against
the gateway `make gateway` started:

```sh
make starters                    # every starter
make starters STARTER=opencode   # one
```

It builds the BFF and starts it on port 9181 (`STARTERS_BFF_PORT`), and runs
the stand-in on port 11700 (`STAND_IN_PORT`). `STARTER_KEEP=1` leaves the
workspace and the sandbox of each starter, to look at them afterwards.

### When a starter fails

The output names the starter and why. Either fix the starter in the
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
