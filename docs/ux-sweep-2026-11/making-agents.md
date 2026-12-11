# Making an agent from the console (2026-12-03)

On the 3 December architecture call Mrunal Patel proposed agent flows in the
console for simple cases (Hermes, OpenCode, coding CLIs), and Derek Carr gave
the console's maintainer full autonomy to make it a teaching tool (Gemini's
notes of the call). This replaces the decision of 22 November to keep no
list of agents in the console ([starting-a-sandbox.md](starting-a-sandbox.md)),
not its reasons: the console still invents no object (ADR 0003), and what it
maintains should be as little, and as close to upstream, as possible.

The question: what is the easiest agent flow that stays on the gateway's own
objects, and can the console ship agents out of the box?

## What exists to build on

**OpenClaw Enterprise's "one click"** (read in the OCE repository, branch
`feat/console-create-agent-tabs`, 3 December) is a button, "Start with
default Preset", that fills the Create agent form from a preset. The person
still gives a name, a model and a credential, and presses Create agent.
Presets are rows in OCE's own database, seeded at startup from JSON files it
ships (`deploy/presets/`: three by default), and an admin adds or replaces
them through its API or the installation's configuration. OCE assembles the
whole sandbox in code on every create and never uses OpenShell's templates.
Its harnesses are Codex and OpenClaw only. After create it lands on the
deployment's progress, not on a chat.

**The gateway's objects** (OpenShell 0.1.9 and `main` on 3 December, which
do not differ here):

| Part of an agent | Where the gateway keeps it |
|---|---|
| The image with the agent installed | A workload template (`spec.workload.image`), with environment and resources |
| What the agent may reach | The image's own policy at `/etc/openshell/policy.yaml`, used when the create sends none; and the endpoints of each attached provider, layered on |
| The credential, and the endpoints and binaries it is for | A provider profile (category `AGENT` exists) and a provider made from it |
| What to run | `command` on the create request. A template has no command |
| Which providers it needs | Nothing. A template cannot name a profile or a provider |
| A model, a config file | Nothing first-class. A profile's `files` (experimental) can write a file into the sandbox |
| What the template is for | Its labels and annotations, free-form. `ListSandboxTemplates` filters by label |

There is no recipe, bundle or `agent` command upstream, and no reusable
policy object. The CLI's own way is three steps: import a profile and create
a provider, pick an image, then `sandbox create --from <image> --provider
<name> -- <command>` (`docs/about/run-your-first-agent.mdx`).

**Images with the agent and its policy in them already exist.**
NVIDIA/OpenShell-Community publishes `base` (Claude Code, OpenCode, Codex
and Copilot), `gemini`, `pi`, `droid` and others, each with a `policy.yaml`
copied to `/etc/openshell/policy.yaml`. Upstream core stopped depending on
them, but they are maintained and are what `--from gemini` resolves to.

**Two findings that change the console regardless of agents:**

- A sandbox created without a policy takes its image's, or a restrictive
  default; the gateway no longer needs one (`docs/how-it-works/policies/default-policy.mdx`,
  and the create path at 0.1.9 checks a policy only when one is given). The
  BFF still refuses a create without a policy, from a measurement on 0.1.2,
  and the form always sends one. So today, starting from the `gemini` image
  in the console throws away the image's own policy.
- The console already ships starter content: the policy presets in
  `frontend/src/components/policy/policyTemplates.ts`.

## The options

1. **Ship starter templates, installed into a workspace on a click.** The
   console carries a handful of definitions (an image, a command, a profile,
   a description), as OCE carries its preset files. A workspace admin adds
   one to the workspace with a click, which imports the profile and creates
   a template, both ordinary gateway objects. From then on the console only
   reads them, an admin can change or delete them like any template, and
   the CLI can use them (`openshell sandbox create --template claude-code`).
2. **The same definitions from the operator,** as a file the Helm chart
   mounts (Eclipse Che's ConfigMap of samples, OCE's `presets.files`). The
   shipped set is then just the default value of that file.
3. **Seed them when the console starts,** as OCE does. Not possible: the BFF
   holds no state and has no identity of its own (it relays the signed-in
   person's token), and nobody asked for the objects.
4. **Ship nothing, and treat any template labelled as an agent as one.**
   Correct but empty: nothing works out of the box. It is the mechanism
   under 1 and 2, not an alternative.
5. **Ask upstream for `command` and `providers` on a template,** so that a
   template is a whole recipe for the CLI too. The right end state; until
   then, annotations carry them.

## Recommendation

Templates are the system, with 1 and 2 to fill them and 4 underneath:

- **An agent is a template labelled as one.** The console reads the label
  and three annotations it reads and writes itself (the prefix is the
  console's and should be agreed upstream): the command, the profiles it
  needs, and a description. Every agent in the gallery is a template the
  gateway holds.
- **Starter agents ship with the console** and are installed per workspace
  by an admin's click (option 1). The definitions point at upstream's own
  artifacts, so the console keeps a reference to each, not a copy of their
  insides: a community image (which brings its policy), upstream's example
  profile where one exists (`claude-code`, `codex`, `copilot`), and a
  command. The operator can replace the set (option 2).
- **The image's policy is the default policy,** once measured on a 0.1.9
  gateway: the BFF accepts a create without one, the form sends none unless
  the person edits it, and the review says which policy the sandbox will
  run.
- **Raise option 5 upstream,** with the annotations as the working example.

What the console then maintains is a short list of references, each checked
in CI against upstream (that the image exists and the profile file still
parses), which fits the action item from the same call to raise console
issues when core changes.

Starters, by what upstream already publishes: Claude Code, Codex, OpenCode
and Copilot (the `base` image), Gemini CLI (`gemini`), Pi (`pi`). Hermes, or
any other agent, is a custom template: an image of the team's own with the
same three annotations.

## The flow

The console's job is to make the three upstream steps one, and to show them
while it does.

```
Sandboxes  [ New agent ]  [ Create sandbox ]

New agent
  Claude Code   Codex   OpenCode   Gemini CLI   Pi   + Add an agent (admin)
  ───────────────────────────────────────────────
  Claude Code · Anthropic's coding agent
  Credential  ( ) use "anthropic-team" (provider in this workspace)
              (•) paste an Anthropic API key   [••••••••]
  Name        sunny-kitten  (generated)
  ▸ What this creates
      provider "anthropic" from profile claude-code
      sandbox from template claude-code, policy from its image
      the terminal starts: claude
      openshell sandbox create --template claude-code --provider anthropic -- claude   [Copy]
  [ Create agent ]
```

After Create, the sandbox page opens on the terminal running the agent as
soon as the sandbox is ready, with progress until then. Beside it, **what
the agent tried to reach**: each blocked connection as it happens, with
Allow. That is the policy lesson the PMs got lost in, taught at the moment
it matters, and it is the fun part.

Everything else is already a feature: the policy file, resources, services.
They stay one click away ("Customize"), not in the way.

## Before building

- Measure on a 0.1.9 gateway that a create without a policy uses the
  image's policy (and that a template-based create does), then change the
  BFF's rule and hard fact 2.
- Measure what a blocked connection from the agent looks like as a
  proposal, and that allowing it works, since the flow leans on it.
- Decide the annotation names, and whether the sandbox carries the agent's
  command (so the "Open Claude Code" button comes back on its page).
- Write the starter content down as an ADR (0006): what the console ships,
  why it is content and not state, and what CI checks.

## Built (2026-12-03)

Built on this branch and run end to end on gateway 0.1.9 (the local stack,
sign-in off, one platform admin). ADR 0006 records the decisions.

- **New agent** (`/workspaces/{ws}/new-agent`, the primary button on the
  Sandboxes page) is a gallery of the workspace's agents, then the starters
  it does not have: Claude Code, Codex, GitHub Copilot and OpenCode, all on
  the community `base` image. Choosing one shows a credential in one
  dropdown (None first; then the workspace's providers, those that suit the
  agent marked Recommended and chosen for you: those of its profile, or for
  an agent with no profile those whose profile lists its program; then a
  new one), an optional name, and a summary of what it creates: template,
  image, command, credential, provider profile and network policy. The
  layout follows the one-click deploy mocks: Create agent, or Advanced
  configuration, which opens Create sandbox filled in with the same
  template (a starter's image, while its template is not in the workspace),
  provider, labels and annotations. Create runs the steps with progress,
  says which step failed and tries again from there, and opens the
  sandbox's terminal running the agent.
- **Measured:** a Claude Code agent was created from its starter (profile
  imported, template added, provider saved, sandbox ready) and opened
  running `claude`. Claude Code 2.1.156 then failed: it reaches
  `platform.claude.com` and `raw.githubusercontent.com`, which upstream's
  `claude-code` profile does not name. Both became proposals with no prover
  findings; the terminal tab showed them as "Claude Code was blocked from
  2 endpoints", Allow on the first, Start Claude Code again, and it reached
  its onboarding.
- **The image's own policy is not used,** contrary to the recommendation
  above. Measured: a sandbox created without a policy from the `gemini`
  image, from a template of `base`, or from the default image never became
  ready (`ConfigurationInvalid`); the supervisor logs "Image policy is
  invalid". The community images' policies use `tls: terminate`, which
  0.1.9 refuses. The agent's sandbox gets the console's default policy, and
  its providers add their endpoints, as on Create sandbox. Hard fact 2 says
  so.
- The local stack's ports can now be moved (`HEALTH_PORT=50063 make
  gateway`): another program held 50053 here.

Not done, or not verified:

- Codex, Copilot and OpenCode were not run live. Codex needs four OAuth
  values from `~/.codex/auth.json`; Copilot's binary path in the base image
  is taken from upstream's profile, not measured.
- Only a workspace admin can add a starter; a standard user sees it and is
  told to ask one. Not looked at as a standard user in the browser.
- The agent's `opencode.json` (a model of the team's own for OpenCode) is
  not written: OpenCode is offered with any providers attached, and is
  configured from inside.
- Upstream issues worth filing, not drafted: the community images' policies
  (`tls: terminate`), and `providers/claude-code.yaml` missing
  `platform.claude.com`.

