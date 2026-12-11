# Starting a sandbox: what to choose first (2026-11-20)

Three doubts about the prototype's Create sandbox form:

- "What runs in it" leads through one particular flow, with a list of agents
  the console would then have to keep working.
- "Leave Image empty for the default" does not say what the default is or
  what is in it.
- "Add a provider by URL and key" is not obviously for anything.

This is what upstream OpenShell says at v0.1.9, how other products start a
sandbox or a workspace, and what follows for the form. Nothing here is built.

## What upstream says

Read from the OpenShell repository at tag `v0.1.9`.

### The default image has no agent in it

- With no image named, a sandbox gets the gateway's configured default. The
  built-in default is `nvcr.io/nvidia/base/ubuntu:24.04`
  (`crates/openshell-core/src/image.rs`), and upstream describes it as "a
  minimal Ubuntu Noble userspace. It does not include agent CLIs or an
  image-baked OpenShell policy" (`docs/how-it-works/sandboxes/overview.mdx`).
  The comment in the source gives the reason: "so a fresh installation does
  not depend on a separately maintained image catalog."
- An operator changes it per compute driver: `default_image` in the gateway's
  configuration (`[openshell.drivers.kubernetes]`, `.podman`, `.docker`), or
  the Helm chart's sandbox image value.
- **The API does not say what the default is.** `GetGatewayInfo` returns the
  status, the version, the compute drivers with their capabilities, and the
  extensions; none of them carries an image. A sandbox that was created shows
  the image it resolved to, which is how the local stack's default was read
  during the sweep.
- **The local stack is not a stock gateway.** `make gateway` and the compat
  suite set `default_image` to the community `base` image pinned in
  `deploy/ci/gateway-pins.json`, which holds OpenCode, Claude Code, Codex,
  gh, git, curl, Python and Node. Everything the sweep measured about the
  presets (which file each agent connects from) was measured in that image.
  On a gateway installed as upstream documents it, the default is plain
  Ubuntu and **none of the three agent presets would find its program.**
- Image names are whole OCI references. `--from` "does not expand catalog
  aliases", and bare catalog names stopped being expanded before 0.1.0.

### Upstream's own quick start is three choices, and the agent is not one of them

`docs/about/run-your-first-agent.mdx`, the page upstream points first-time
users at:

1. **A provider profile**, imported from a file upstream publishes
   (`providers/openrouter.yaml`), and a provider made from it that holds the
   key.
2. **An image that contains the agent**: the agent vendor's own,
   `ghcr.io/anomalyco/opencode:latest`.
3. **The command**, after `--`: `opencode -m openrouter/…`.

Then proposals, as the agent asks for more. The one-liner is

```shell
openshell sandbox create --name my-agent \
  --from ghcr.io/anomalyco/opencode:latest \
  --provider openrouter -- opencode -m openrouter/nvidia/nemotron-3.5-lightning:free
```

The tutorials (`docs/tutorials/`) are four of the same shape: Pi with
OpenRouter (builds its own image), a first network policy with no agent,
Claude Code with GitHub push access, and a Microsoft Graph provider.

### Which program may use a provider is the profile's business, and upstream publishes it

- `providers/` at v0.1.9 has 18 example profiles. Four are of category
  `agent` and name the agent's programs: `claude-code`
  (`/usr/bin/claude`, `/usr/local/bin/claude`), `codex` (`/usr/bin/codex`,
  `/usr/local/bin/codex`, `/usr/lib/node_modules/@openai/**`), `copilot`,
  `cursor`. The model APIs (`anthropic`, `openai`) name curl only.
  `openrouter` names `/usr/local/bin/opencode`, where the OpenCode image puts
  it.
- `providers/README.md` is plain about who keeps this right: the paths are
  "from a particular reference image layout"; "Imported unchanged into a
  different image, such a profile matches nothing: the catalog still
  advertises it, but the credential is never injected and the traffic is
  denied"; "Copy the file, edit `binaries` and `endpoints` to match your
  image."
- No gateway loads any of them on its own. A gateway's catalog is what its
  operator imported.

So the prototype's `RUN_PRESETS` (a list in the console's code of agents,
their commands and the files they connect from) restates what upstream keeps
in profile files, for one image, and would go stale the same way: OpenCode's
path is `/usr/bin/opencode` in the community image and
`/usr/local/bin/opencode` in OpenCode's own.

### Templates carry the image, not the rest

A sandbox template (`docs/how-it-works/sandboxes/templates.mdx`) is the
gateway's reusable object: image, environment, resources and driver
settings, made by a workspace admin. It has metadata, so it can carry a
description. It does not hold providers, a policy or a command: "Create-time
policy and provider attachments remain part of the sandbox." Nothing in the
API bundles all of what a quick start needs.

## How other products start one

### Developer workspaces

Read from each product's documentation, and for Eclipse Che from the
dashboard's source; no screens were looked at. OpenShift Dev Spaces was read
as upstream Che.

| Product | What you choose first | The default image | Who keeps the catalog | Quick, and full |
|---|---|---|---|---|
| Coder | A template, then a name and the template's parameters | None: the template sets it | Template admins, in Terraform, with no product release; the vendor ships starters and a registry | A preset the template's author defines fills the parameters in one choice |
| GitHub Codespaces | A repository and branch | A "default Linux image", described in prose with a link to its tool list | The repository's `devcontainer.json`; GitHub keeps starter template repositories | One button; "New with options" in a menu beside it |
| Gitpod / Ona | A project (a repository and its configuration) | Gitpod Classic names `workspace-full` and lists its tools; an organization owner can change it | The repository's files; admins define machine classes and may forbid blank environments | One click from a project; a Git URL or a blank one otherwise |
| DevPod | A repository URL, a folder, or an example | None named: it detects the language | The repository's file; the vendor ships the examples | The URL alone; "additional settings" below |
| Eclipse Che / OpenShift Dev Spaces | One page: editor, AI tool (only when an admin has registered any), Git URL, sample cards | The Universal Developer Image, with a published table of its tools | Admins replace the samples with a ConfigMap (name, description, tags, URL, icon) | A card or a URL; the image and the rest in collapsed "Advanced options" |
| JupyterHub | A profile from a list, one marked default | The chart's "minimal" image; a profile says what it holds in an admin-written description | Admins, in the Helm values | The default profile; options or "Other…" for an image of one's own |

What they have in common:

- **The page shows a catalog it does not own.** The entries are data:
  Terraform templates, files in a repository, a ConfigMap, Helm values. No
  product's UI code holds the list.
- **The vendor ships starters as content that can be replaced** without a
  release of the product.
- **A choice of tool appears only when an admin registered tools.** Che hides
  its AI selector until a ConfigMap names some.
- **The default path is one click,** and everything else is behind a second
  control.
- **Typing an image is the escape hatch,** not the first field.
- **The default image has a name and a list of what is in it,** and an admin
  can change it.
- **An entry declares its own inputs.** Coder's parameters and JupyterHub's
  profile options generate the form; only what holds for every workspace
  (branch, machine size) is a fixed field.

### Sandboxes for agents

Read from each vendor's documentation on 2026-11-20. Most of these are SDKs;
where a console's create form exists the documentation mostly does not
describe it.

| Product | What you start from | The default and what is in it | Where the agent comes in | Network at create |
|---|---|---|---|---|
| E2B | A template, by name | `base`: Debian with Python, Node, git, curl, gh; the Dockerfile is public | A template per agent that the vendor publishes (`claude`, `codex`), then a command | Open; allow and deny lists |
| Daytona | A snapshot | One default, with a table of every package in it, **all the agents included** | Not a choice: open a shell and run `claude` | A vendor-kept allowlist of "essential services" |
| Modal | An image from your own code | Debian with Python | Not a concept | Open; lists |
| Runloop | A blueprint (an image) | A starter image, contents listed | **A separate object mounted on any sandbox;** the vendor publishes and updates five | Open; named policies that can be reused |
| Docker Sandboxes | **The agent's name** (`sbx run claude`) | A "kit" per agent that Docker publishes; `shell` is the one with no agent | The first argument | Three tiers on first run: Open, Balanced, Locked down |
| Cloudflare Sandbox | Your own Dockerfile | An example image, contents not listed | A documentation page per agent | Closed in the quick start |
| Vercel Sandbox | An image | `universal`: Node, Python and the coding agents | A shortcut, `sandbox create opencode`; "authenticate with your chosen agent separately" | Open; lists |
| NVIDIA NemoClaw | **The agent,** first question of a wizard | A versioned blueprint per agent: image, policy, inference profile | First-class; then provider, model and key from a fixed menu | Tiers (Restricted, Balanced, Open) that preselect presets such as `npm` and `pypi`, each one a toggle |

What they have in common:

- **The thing you start from is an environment,** under four names
  (template, snapshot, blueprint, image), with one default whose contents are
  written down.
- **There are three ways to offer agents without a list per agent in the
  product:** put every agent in the default image (Daytona, Vercel), make the
  agent a separate thing that mounts onto any sandbox (Runloop), or leave it
  to the user's image (Modal, Cloudflare).
- **The four that keep a list per agent are agent products,** and each
  publishes its entries as versioned content in a format users can also
  publish in: Docker's kits, NemoClaw's blueprints, Runloop's public agents,
  E2B's templates. None keeps it in a console's code.
- **Network presets at create exist in two, Docker and NemoClaw,** both as
  three or four named tiers over deny-by-default.

## What follows for Create sandbox

The prototype did the one thing nobody does: it keeps the list of agents, and
the file each connects from, in the console's code, measured in an image a
stock gateway does not use. The doubt about supporting it is right.

### 1. Start from an environment, and say what is in it

Replace "Image (leave empty for the default)" and "What runs in it" with one
first choice, **Start from**, shown as cards:

- **The default.** Its image, in full, and one line on what it holds.
- **Each template of the workspace.** Its name, image, and a description.
  Templates are the gateway's own object for this, a workspace admin makes
  them, and they carry annotations a description can live in. This is Che's
  sample cards and JupyterHub's profile list, on data the gateway already
  serves.
- **An image of my own.** The text field, as the escape hatch.

The console then holds no list. A team that wants "OpenCode" as a choice
makes a template called that, on an image that has it.

### 2. The default image, filled in

The gateway does not tell a client its default, so the console cannot read
it. Three ways to show it, in order of effort:

1. **Say what is known.** "This gateway's default image. A gateway installed
   as upstream documents it uses `nvcr.io/nvidia/base/ubuntu:24.04`: minimal
   Ubuntu, no agent in it." True everywhere, precise nowhere.
2. **A setting of the console,** beside the gateway's own: the image and a
   line describing it (a Helm value, a BFF flag). The form shows it filled
   in and sends it as the sandbox's image, so what the form shows is what the
   sandbox gets even if the gateway's own default is something else.
3. **Ask upstream to serve it:** the default image in the compute driver's
   entry of `GetGatewayInfo`, or anywhere a signed-in user can read. Small,
   and it removes the second place to configure. Not drafted or filed.

What is in an image cannot be read through the gateway at all, so a
description is always something a person wrote: the operator's line for the
default, a template's annotation for the rest.

### 3. No list of agents: a command, and what the gateway reports

- **Drop the "What runs in it" list.** Keep the optional command that
  already exists (the CLI's `-- command`), plain.
- **Let the template say what to start,** if upstream agrees a place for it:
  an annotation the terminal reads for its "Start …" button. Without that,
  the sandbox opens on a shell and the template's description says what to
  type.
- **Which program may use a provider** stays the profile's business. Do not
  check it from a list; show it after the fact. A denial names the program
  that was refused, and the proposals page already turns denials into
  one-click rules. To be measured before relying on it: whether a provider's
  host refused for the wrong program raises a proposal, and whether
  approving one gets the key injected or only the connection allowed.
- **Writing `opencode.json` goes.** It is the part most tied to one agent's
  version. It belongs in the image or in upstream's guide.

### 4. "Add a provider by URL and key"

What it is good for is one real case: a model endpoint of your own (the
models-as-a-service journey), which no upstream profile covers, so today it
means writing a profile file by hand. It is misplaced and misnamed more than
it is wrong:

- Take it out of Create sandbox. Nobody adds a credential in the middle of
  creating a sandbox; the form links to Providers when the workspace has
  none.
- In Add provider, make it one of the choices beside the profiles, named for
  what it makes: **"A custom endpoint"**.
- Remove the "+ OpenCode / + Claude Code" buttons, which are the list of
  agents again. Programs are a plain list that starts with curl.

### 5. Quick starts, if they are wanted later

A quick start needs four things together: profiles to import, an image, a
command and a policy. Nothing in the API bundles them, and the products that
ship such bundles are the agent products, as content. That points at
upstream's `providers/` and tutorials, NemoClaw, or OpenClaw Enterprise as
the owner, with the console at most reading a list an admin can replace
(Che's ConfigMap of samples). "What if nemoclaw could contribute a create
flow" was floated on the 6 August architecture call. Not for the console to
start on its own.

## What this changes in the prototype

| Built | Becomes |
|---|---|
| Image field, empty for the default | "Start from" cards: the default (named), templates, an image of my own |
| "What runs in it": shell, OpenCode, Claude Code, Codex | Gone; the optional command stays |
| `sandboxPresets/presets.ts` (programs per agent), `setup.ts` (model check, `opencode.json`) | Gone, except the URL-and-key profile builder |
| "A provider does not let this program through" warning | Gone; the proposals page reports what was refused |
| "Add a provider by URL and key" link in Create sandbox | "A custom endpoint" in Add provider only, without the agent buttons |
| `type=<agent>` label and the "Start OpenCode" button | Only if a template says what to start |

## Built (2026-11-22)

Everything in the table, on the prototype branch. Checked in the browser
against the local stack (gateway 0.1.6, sign-in off, one platform admin):
a sandbox from the default image, one from a template, and the custom
endpoint form opened from Add provider.

- **Start from** is the second field of Create sandbox: the default image,
  each template of the workspace, and "An image of my own", which shows the
  image field. (Built as cards first; see below.) A digest is shown by its
  first twelve characters; the whole reference is sent.
- **The default image is a dashboard setting**, `DEFAULT_SANDBOX_IMAGE` with
  `DEFAULT_SANDBOX_IMAGE_DESCRIPTION` (`dashboard.defaultSandboxImage` in the
  chart). When set, the card names the image, says what is in it, and the
  form sends it as the sandbox's image, so what the card shows is what runs.
  When not set, no image is sent and the card says what is known: the
  gateway chooses, and OpenShell's own default is plain Ubuntu with no agent.
  `make dev` sets it to the image the local gateway is configured with.
- **A template** shows the template's `description` annotation, its
  image, resources and the names of its environment variables. Create
  template has a Description field that writes the annotation. A sandbox
  started from a template is created with the gateway's create-from-template
  call, so the Run and Resources steps show no environment, resources or
  platform options: those are the template's.
- **Gone:** the "What runs in it" list, the program warning under Providers,
  the model check and the `opencode.json` it wrote, the `type` label, the
  "Start OpenCode" button on the terminal, and `frontend/src/sandboxPresets/`.
  What is left of it is `frontend/src/utils/customEndpoint.ts`.
- **A custom endpoint** is the last entry of the type list in Add provider.
  It opens the URL-and-key form, whose program list starts with curl and has
  no agent buttons. Create sandbox no longer adds providers; with none in the
  workspace it links to the Providers page.

### Changed the same day, after a look at it

- **"Start from" is one field, not cards.** The cards took most of the page
  for three choices. It is now a dropdown whose entries each carry a line
  about what they are, with templates as a group; under the field is what
  the chosen one is (the image, and for a template what it sets).
- **Network access says what is allowed before it asks for anything.** The
  step had a paragraph, a folded "Your providers add 4 hosts" and a separate
  "Other hosts", and left a person asking what to do and what was allowed.
  It is now one table, "What this sandbox can reach": host, the programs it
  may be reached from, and who allows it (a provider, or "Added here"). The
  first sentence says nothing is required, and the one action is Add a host.
  The programs of a provider's row are its profile's, which the old view
  never showed.

### The wording, rewritten (2026-11-22)

The text of Create sandbox was accurate and hard to scan: of 101 helper
texts in the app, 23 ran past 120 characters; it explained how a thing works
before saying what to do; and it had its own words for upstream's (programs
for binaries, hosts for endpoints). The wizard now follows three rules:

1. **One sentence under a field, what to do first.** "Optional." leads where
   a field or a step can be skipped.
2. **How it works goes behind the help icon** beside the label
   (`frontend/src/components/FieldHelp.tsx`), on Start from, Providers,
   Allowed endpoints, Binaries, Command, Expose services and Proposal
   approval.
3. **Upstream's words**, with a plain gloss where they first appear:
   endpoint (a host and port), binaries (the programs allowed to connect),
   read-only and read-write, template, profile.

It also drops the constructions that read like commentary ("an image of
one's own", "are the template's") for the usual ones ("A custom image",
"set by the template").

The same day the rules were carried through the rest of the app: providers
and profiles, policy and proposals, the sandbox pages and templates, and the
shell and platform pages. Helper texts over 120 characters went from 23 to 5,
and over 200 from 9 to 1.

Three statements were corrected, not reworded. The Add endpoint dialog said
to leave Binaries empty "to allow any process", and the rules table and the
request-rule dialog said "any binary" for a rule that names none. Upstream's
documentation at 0.1.9 says an empty `binaries` list "matches no binary and
allows nothing", which is also what was measured on 0.1.6. They now say so.

Left as they were:

- A sandbox's banner and list still say "N rules proposed" and "pending
  rules", the TUI's words, where the tab says Proposals.
- A proposal is allowed from its row and approved in bulk: Allow and Approve
  are still mixed.
- "Chunk" is still a visible word in a proposal's history and details.
- Messages that mirror the CLI's or upstream's parser stay in their words
  (policy and profile file diagnostics, deletion outcomes, failure causes).
- The role is "Standard user" in the header and "User" in Add member.
- The strings are still inline in the components, not in the text catalog.
- One conditional changed with the text: the line under Type in Add provider
  now always shows, so that what a profile is, is always said there.

Different from the recommendation, or not done:

- **The sentence about OpenShell's own default names an image**
  (`nvcr.io/nvidia/base/ubuntu:24.04`), read from upstream at 0.1.9. It is
  the one thing here that restates upstream, and it is marked in the text
  catalog to be checked when the gateway release line moves.
- **The annotation key `description` is this dashboard's choice.** Upstream
  has no convention for describing a template. Gateway 0.1.6 stores it.
- **The other way to create from a template is still there:** the dialog on
  the Templates page, with its own policy presets. The two should become one.
- **Nothing was asked of upstream.** Serving the default image from the
  gateway would remove the setting; no issue is drafted.
- **Not measured:** whether a provider host refused for the wrong program
  raises a proposal, and whether approving it gets the key injected. The
  warning that covered this case is gone, so until it is measured a person
  who attaches a provider whose profile does not name their program finds
  out from a refused connection.
- **Not looked at:** the field when no default image is set (covered by a
  test, not seen in the browser), a gateway at 0.1.9, a standard user, and a
  workspace with many templates.
- The chart README rows were written by hand in helm-docs' format, because
  helm-docs is not installed here; CI's `make helm-docs` has the last word.
