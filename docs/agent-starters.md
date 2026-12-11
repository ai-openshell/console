# Agent starters

The console can fill in an agent template for you: on **Templates → Create
template**, *Start from* lists the starters it knows. A starter fills the
fields of an ordinary workspace template (image, description, the label
`console.openshell.ai/kind=agent` and annotations naming the agent's
command and provider profile); you can change any of them before saving.
The template holds no credential. A sandbox created from it gets its policy
and providers when it is launched, and the launch dialog says what the
agent needs. **New agent** on the Sandboxes page does the same in one go,
and can also add the provider. How agents are kept on the gateway's own
objects is in [ADR 0006](adrs/0006-agent-templates.md).

![Create template, with the OpenCode starter chosen](agent-starters/create-template-starter.jpg)

![Launching a sandbox from an agent template](agent-starters/launch-from-template.jpg)

![An agent's terminal, with what it was blocked from](agent-starters/terminal-blocked.jpg)

## Provider profiles, offline

A gateway loads no provider profile on its own. The console has OpenShell's
example profiles (the `providers/` directory of NVIDIA/OpenShell, at the
release `deploy/ci/gateway-pins.json` names) built into its frontend:
**Provider profiles → Import profiles → From OpenShell** imports any of
them, and New agent imports a starter's profile into a workspace that lacks
it. Neither reaches the internet, so a disconnected install has them too.
What still needs a registry is the sandbox image, which the gateway pulls:
mirror it and set `DEFAULT_SANDBOX_IMAGE`, or give the template your
mirror's image.

The copies are written by `scripts/upstream-profiles.mjs`, and the Follow
upstream pin move rewrites them from the new release's tag, so a bump pull
request carries the new release's profiles.

## What has been tested

A starter is *verified* when a sandbox launched from its template reached
`Ready` and the agent completed a request to its model, on the gateway and
driver below. A starter without that is offered as *not verified*.

| Starter | Image | Command | Provider it needs | Verified on |
|---|---|---|---|---|
| OpenCode | `ghcr.io/nvidia/openshell-community/sandboxes/base:latest` | `opencode` | One for the model endpoint, whose profile lists `/usr/bin/opencode` and `/usr/lib/node_modules/opencode-ai/**` | Gateway 0.1.12, Docker driver, 2026-12-10 |
| Claude Code | the same | `claude` | Upstream's `claude-code` profile | Gateway 0.1.9, Docker driver, 2026-12-03 |
| Codex | the same | `codex` | Upstream's `codex` profile (four OAuth values from `~/.codex/auth.json`) | Not verified |
| GitHub Copilot | the same | `copilot` | Upstream's `copilot` profile | Not verified |
| Hermes Agent | none yet | `hermes` | none upstream yet | Not available |

Not tested on any starter: the Kubernetes and Podman compute drivers. The
console claims only what the table says.

### OpenCode

- **Image and command.** The community `base` image has OpenCode 1.2.18 at
  `/usr/bin/opencode`, a launcher for
  `/usr/lib/node_modules/opencode-ai/bin/opencode`. The image does not start
  it: the sandbox runs its login shell, and you start `opencode` from the
  sandbox's terminal (the terminal tab offers **Start OpenCode**).
- **Provider.** The connections come from
  `/usr/lib/node_modules/opencode-ai/bin/.opencode`, so the profile of the
  provider must list `/usr/bin/opencode` and
  `/usr/lib/node_modules/opencode-ai/**`. Upstream's `openai` and `anthropic`
  example profiles list only `curl`: they do not let OpenCode through.
  **Add provider → A custom endpoint** makes one for an OpenAI-compatible
  endpoint; add both paths under Binaries.
- **Configuration.** For an endpoint of your own, OpenCode needs it in
  `/sandbox/.config/opencode/opencode.json`, with the key read from the
  profile's env var (the sandbox holds a placeholder there, and the gateway
  swaps in the real key on the way out):

  ```json
  {
    "provider": {
      "models": {
        "npm": "@ai-sdk/openai-compatible",
        "options": { "baseURL": "https://models.example.com/v1", "apiKey": "{env:MODELS_API_KEY}" },
        "models": { "my-model": { "name": "my-model" } }
      }
    },
    "model": "models/my-model"
  }
  ```

- **Policy.** The console's default (no network rules of its own). The
  provider adds its endpoint. OpenCode also tries `models.dev`, which stays
  blocked and shows up as a proposal; it works without it.
- **How it was tested.** Gateway 0.1.12 from `make gateway`, Docker driver
  on colima. The model was a stand-in OpenAI-compatible server on the Docker
  VM's network (a server on the Mac itself is not reachable from a sandbox
  there). The endpoint received the real key while the sandbox saw only the
  placeholder, and `opencode run "Say hello."` printed the model's answer
  and exited 0, from a template made with the starter and a sandbox
  launched from it on the Templates page. A real vendor key was not used.

### Claude Code

Upstream's `claude-code` profile allows `api.anthropic.com`,
`statsig.anthropic.com` and `sentry.io`. Claude Code 2.1.156 also reaches
`platform.claude.com` (and `raw.githubusercontent.com`), so the first run is
blocked: allow the `platform.claude.com` proposal and start it again.
Measured on gateway 0.1.9 with a made-up key, up to Claude Code's
onboarding; no request to Anthropic was completed.

### Hermes Agent

Not offered yet, for three reasons:

- No image. Nous Research publishes no Hermes image; its Dockerfile builds a
  service image whose entry point is s6-overlay's `/init`, which an
  OpenShell sandbox does not run. A Hermes starter needs a sandbox image of
  its own (for example on the community `base` image).
- No profile. The example profile upstream is a proposal
  ([openshell#5229](https://github.com/ai-openshell/openshell/issues/5229)),
  not merged. It lists the resolved CPython path, not the `hermes` wrapper.
- An open Podman report. A participant in #5229 got `Permission denied (os
  error 13)` from the supervisor on Podman; the cause is not known.

## Images and policies

A sandbox created without a policy uses the policy its image ships at
`/etc/openshell/policy.yaml`. The community images' policies use
`tls: terminate`, which gateway 0.1.9 and later refuse, so such a sandbox
never becomes ready. The console therefore always sends a policy.
