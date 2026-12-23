export default {
  // The cause the gateway gives for a failed exchange
  // (openshell.v1.EndpointFailure), in the words `openshell sandbox get` uses.
  // Codes, stages and request IDs are shown as the gateway sends them.
  failure: {
    ariaLabel: 'Failure cause',
    cause: 'Cause',
    // {{domain}} is one of the domain names below.
    causeValue: '{{code}} ({{domain}})',
    stage: 'Stage',
    upstreamStatus: 'Upstream HTTP status',
    credential: 'Credential',
    recovery: 'Recovery',
    requestId: 'Request ID',
    domain: {
      TOKEN_GRANT: 'token grant',
      UNSPECIFIED: 'unknown',
    },
    recoveryAction: {
      RETRY: 'Retry later; the failure can be temporary.',
      REAUTHORIZE: 'Reauthorize the provider credential.',
      FIX_CONFIGURATION:
        'An operator must fix the provider or identity configuration.',
      INVESTIGATE: 'An operator must investigate gateway and supervisor logs.',
      none: 'No recovery action provided.',
      // An action this build has no words for, by the gateway's name for it.
      other: 'The gateway reports the recovery action {{action}}.',
    },
  },
  tokenGrantFailure: {
    title: 'Last token grant failure',
    destination: 'Destination',
    destinationValue: '{{host}} (port {{port}})',
    help: "The latest token grant the sandbox refused, for any destination. It describes the attempted call, not the destination's current health, and clears once a grant to the same destination succeeds.",
  },
  // Suspend and resume, on the sandbox page and in a list row's actions.
  // {{message}} is the gateway's own, as it sent it.
  lifecycle: {
    suspend: 'Suspend',
    resume: 'Resume',
    suspending: 'Suspending sandbox {{name}}',
    resuming: 'Resuming sandbox {{name}}',
    suspendFailed: "Couldn't suspend sandbox {{name}}: {{message}}",
    resumeFailed: "Couldn't resume sandbox {{name}}: {{message}}",
    // The gateway answered a stop with "not found", and a read of the
    // sandbox found none either. On some compute drivers that is what a stop
    // does to a sandbox in ERROR that never got a container.
    stopRemoved:
      'Sandbox {{name}} no longer exists. A stop removes a sandbox that never started, such as one whose image could not be pulled; it may also have been deleted elsewhere.',
  },
  create: {
    // Said by a toast when the Create sandbox page was left while the create
    // was in flight, and it has finished since. {{name}} is the sandbox's.
    away: {
      created: 'Sandbox "{{name}}" created',
      // {{key}} is the setting's name, {{mode}} the mode that was asked for.
      approvalModeFailed:
        'Sandbox "{{name}}" was created, but its approval mode was not set. Set {{key}} to {{mode}} on its Settings tab.',
    },
    // The folded section of optional fields in the Create sandbox form, and
    // its counterpart in Create sandbox from template, which has no
    // resources. Only the name is generated when it is left empty.
    optionalSection: 'Name, labels and resources',
    optionalSectionFromTemplate: 'Name and labels',
    nameHelper: 'Optional. Leave it empty to get a generated name.',
    // What a sandbox starts from, on Create sandbox: the default image, one
    // of the workspace's templates, or an image the person names.
    startFrom: {
      label: 'Start from',
      // Behind the help icon: what the three kinds of choice are.
      help: 'The default image is the one your gateway is set up with. A template is a saved image, environment and resources that a workspace admin created. A custom image is any image the gateway can pull.',
      default: {
        title: 'The default image',
        // In the list, when the operator stated no default image.
        optionUnknown: 'Set on the gateway',
        // Shown when the operator stated no default image to the dashboard.
        unknown:
          "Set on the gateway. You'll see the image on the sandbox's page once it's created.",
        // Behind the help icon. The image named is the default compiled into
        // OpenShell 0.1.x (crates/openshell-core/src/image.rs); check it
        // when the gateway release line moves.
        unknownHelp:
          "The dashboard can't read the gateway's default image. Unless your administrator changed it, OpenShell uses nvcr.io/nvidia/base/ubuntu:24.04: plain Ubuntu with no agent installed.",
      },
      template: {
        group: 'Templates',
        // The chosen template, in the field. {{name}} is its name.
        toggle: '{{name}} (template)',
        defaultImage: 'the default image',
        // {{image}} is an image reference, or the words above.
        image: 'Image {{image}}',
        // {{names}} is the variables' names, comma-separated.
        environment: 'sets {{names}}',
        cpu: 'CPU {{value}}',
        memory: 'memory {{value}}',
        gpu: '{{count}} GPU',
        selected:
          'The template sets the image, environment and resources. You add providers, a policy and a command.',
        unavailable: "Couldn't load this workspace's templates.",
      },
      image: {
        title: 'A custom image',
        body: 'Any image the gateway can pull.',
        fieldLabel: 'Image',
        placeholder: 'registry.example.com/team/sandbox:1.2',
        help: 'An OCI image reference, or a community image name such as base or python.',
        // {{image}} is the reference a community name stands for.
        resolved: 'Resolves to {{image}}',
      },
    },
    review: {
      startsFrom: 'Starts from',
      defaultImage: 'Gateway default image',
      // {{name}} is the template's name.
      template: 'Template {{name}}',
    },
  },
  drafts: {
    status: {
      // The dropdown's accessible name; it names the filter, not its value.
      label: 'Proposal status',
      all: 'All statuses',
      pending: 'Pending',
      approved: 'Approved',
      rejected: 'Rejected',
    },
    summary: {
      source:
        'An LLM-generated analysis of the activity behind these proposals.',
      sourceAriaLabel: 'Where the analysis summary comes from',
    },
    chunk: {
      labels: 'Labels',
      securityNotes: 'Security notes',
    },
    // One proposal, said as what happened: {{program}} is the binary's file
    // name (curl), {{target}} the host and port (pypi.org:443).
    headline: {
      blocked: '{{program}} was blocked from {{target}}',
      asks: '{{program}} asks to reach {{target}}',
      allowed: '{{program}} can reach {{target}}',
      rejected: '{{program}} stays blocked from {{target}}',
      // Said in place of {{program}} when the proposal names none.
      anyProgram: 'A binary',
      // After the target when the rule names more endpoints than the first.
      more_one: ' and {{count}} more',
      more_other: ' and {{count}} more',
      times_one: '{{count}} time',
      times_other: '{{count}} times',
    },
    // What allowing lets through, before it is allowed.
    scope: {
      // {{programs}} are full paths, {{where}} the endpoints.
      allows:
        'Allows {{programs}} to reach {{where}}. Other binaries stay blocked.',
      noPrograms:
        'It names no binaries, so allowing it lets nothing connect. Change it to add one.',
    },
    changes: {
      title: 'What allowing changes',
      titleApproved: 'What allowing changed',
      adds: 'Adds',
      changes: 'Changes',
      removes: 'Removes',
      // {{programs}} are full paths.
      from: 'from {{programs}}',
      fromNone: 'from no binaries, so nothing can connect',
    },
    columns: {
      proposal: 'Proposal',
      status: 'Status',
      lastSeen: 'Last seen',
    },
    actions: {
      allow: 'Allow',
      change: 'Change…',
      editJson: 'Edit as JSON',
      ruleJson: 'Rule as JSON',
    },
    details: {
      rule: 'Rule',
      why: 'Why',
      confidence: 'Confidence',
    },
    askAdmin: {
      title: 'A workspace admin decides these',
      // {{workspace}} is the workspace's name.
      body: 'Only a workspace admin of {{workspace}} can allow what this sandbox was blocked from. Ask one to review this tab.',
    },
    // The host form of the create-sandbox wizard, on a proposed rule.
    change: {
      title: 'Change proposed rule',
      body: 'Saving replaces the proposed rule. The gateway checks it again, and then you can allow it.',
      save: 'Save',
      failed: "Couldn't save the rule",
    },
    // What happened to an approval after the gateway took it: {{what}} is
    // "curl → pypi.org:443", {{version}} the policy revision it wrote.
    allow: {
      pendingTitle: 'Allowing {{what}}',
      pendingBody:
        'Allowed as policy revision {{version}}. Waiting for the sandbox to load it, usually a few seconds.',
      loadedTitle: 'Allowed: {{what}}',
      loadedBody:
        'The sandbox loaded policy revision {{version}}. Run the command again now; no restart needed.',
      failedTitle: "The sandbox couldn't load revision {{version}}",
      // {{reason}} is the gateway's load error; {{active}} the revision still
      // in force.
      failedBody:
        '{{reason}} It is still enforcing revision {{active}}, so {{what}} is still blocked.',
      noReason: 'It gave no reason.',
      slowTitle: "Revision {{version}} isn't loaded yet",
      slowBody:
        "The approval is saved, but the sandbox hasn't loaded it after a minute. A stopped sandbox loads it when it starts. The Policy tab shows each revision's status.",
      loading: 'Waiting for the sandbox to load the revision',
    },
  },
  // The line above a sandbox's tabs: what it can use, where its policy
  // comes from, and what is waiting for a decision.
  summary: {
    ariaLabel: 'Sandbox summary',
    providers: 'Providers',
    noProviders: 'None attached',
    policy: 'Policy',
    // {{version}} is the revision in force.
    policySandbox: 'Its own, revision {{version}}',
    policySandboxNone: 'Its own, none loaded yet',
    policyGlobal: 'Gateway-global, revision {{version}}',
    policyGlobalNoVersion: 'Gateway-global',
    proposals: 'Proposals',
    pending_one: '{{count}} pending',
    pending_other: '{{count}} pending',
    pendingFlagged_one: '{{count}} pending, with findings',
    pendingFlagged_other: '{{count}} pending, with findings',
    noneWaiting: 'None waiting',
    unavailable: "Couldn't read them",
  },
  tabs: {
    // Read after the count on the Proposals tab: "Proposals 2 waiting for a
    // decision".
    pendingAria: 'waiting for a decision',
  },
  // The shortcuts on each row of the sandbox list.
  list: {
    terminal: 'Terminal',
    logs: 'Logs',
    // {{name}} is the sandbox's name.
    terminalAria: 'Open a terminal in {{name}}',
    logsAria: 'Logs of {{name}}',
    open: 'Open',
  },
};
