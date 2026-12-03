# ADR 0006: Agents are templates, and the console ships a few

**Status:** Accepted
**Date:** 2026-12-03

## Context

People who come to the console mostly come to run an agent, and making one
took three pages: import a provider profile, add a provider with the key,
then create a sandbox with the right image and run the agent in it. On the
architecture call of 3 December the maintainers asked for agent flows in
the console for simple cases, and for the console to teach. OpenClaw
Enterprise's Create agent fills its form from presets it ships and seeds into
its own database.

The gateway has no Agent object (ADR 0003, decision 2), and the console holds
no state (ADR 0001, decision 4). A sandbox workload template holds an image,
an environment and resources, and labels and annotations; it does not hold a
command or the providers it needs. Nothing upstream bundles a profile, an
image, a command and a policy.

## Decisions

1. **An agent is a workload template labelled as one.** The label
   `console.openshell.ai/kind=agent` marks it, and annotations carry what a
   template has no field for: `console.openshell.ai/display-name`,
   `console.openshell.ai/command` (a JSON array), `console.openshell.ai/profiles`
   (the provider profile ids it uses) and `description`. The console reads
   and writes these keys and no others; they are its convention until
   upstream has one, and a `command` and `providers` on the template would
   replace the two that matter. Any template with the label is an agent, so a
   team's own (Hermes, or anything else) needs no change to the console.
2. **The console ships a few starter agents as content.** Each is an image,
   a command, a description and, where upstream publishes one, a copy of
   upstream's example provider profile (`providers/<id>.yaml` at the pinned
   release, `frontend/src/agents/upstreamProfiles.ts`). They are offered in
   New agent until a workspace has a template of the same name. Creating one
   imports the profile into the workspace and adds the template, with the
   signed-in person's token, as any create does. From then on they are
   ordinary gateway objects, used by the CLI's `--template` as well, and the
   console only reads them. The policy presets in
   `components/policy/policyTemplates.ts` are content of the same kind.
3. **Nothing is created without a person's action.** The BFF does not seed
   starters, and has no identity of its own to do it with.
4. **An agent's sandbox is created with the console's default policy**, from
   its template, with the providers chosen. Its main process stays the
   image's login shell, so that it outlives a session, and the terminal
   starts the agent. The sandbox carries `console.openshell.ai/agent` (the
   template) as a label and the command and display name as annotations,
   so that its page offers to start the agent again.
5. **What the agent was blocked from is shown beside its terminal**, with
   Allow for a proposal the prover found nothing in. The console's starters
   name only what upstream's profiles name; what an agent needs beyond that
   is learned from its proposals.
6. **The starters are checked against upstream when the pinned release
   moves**: each copied profile must still read, and still name the binary
   its starter runs in the community base image (`agents/__tests__/agents.spec.ts`).

## Consequences

- The console now carries copies of upstream content. They can go stale:
  at 0.1.9 Claude Code 2.1.156 also reaches `platform.claude.com`, which
  upstream's `claude-code` profile does not name, and the first run of a
  Claude Code agent is blocked until that proposal is allowed.
- The annotation keys are a contract the console made up. Removing them
  makes an agent a plain template again; it breaks nothing on the gateway.
- An image's own policy is not used, because the community images' policies
  are refused by gateway 0.1.9 (hard fact 2). When they are fixed, the
  starters could send none.

## Alternatives

- **An Agent object in the BFF**, or a catalog kept by the BFF: refused by
  ADR 0001 and ADR 0003.
- **Seeding starters when the console starts**, as OpenClaw Enterprise does:
  no identity to do it with, and it would create objects nobody asked for.
- **No starters, only templates a team makes**: correct, and empty on a new
  gateway, which is where the flow is needed most.
- **Reading the catalog from upstream at runtime**: needs the internet,
  which an installation may not have, and the console would then depend on a
  repository's layout.
