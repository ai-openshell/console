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
    suspendFailed: 'Failed to suspend sandbox {{name}}: {{message}}',
    resumeFailed: 'Failed to resume sandbox {{name}}: {{message}}',
    // The gateway answered a stop with "not found", and a read of the
    // sandbox found none either. On some compute drivers that is what a stop
    // does to a sandbox in ERROR that never got a container.
    stopRemoved:
      'Sandbox {{name}} no longer exists. A stop removes a sandbox that never started, such as one whose image could not be pulled; it may also have been deleted elsewhere.',
  },
  create: {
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
  // New agent: an agent is a sandbox started from a template that says it is
  // one (frontend/src/agents/agents.ts).
  newAgent: {
    title: 'New agent',
    intro:
      'Pick an agent, give it a credential, and it opens in a terminal, ready to work.',
    action: 'New agent',
    gallery: 'Agents',
    starter: 'Starter',
    starterHelp:
      "Comes with the console. Creating it adds its template and profile to this workspace, so it's here next time.",
    adminOnly:
      'A workspace admin adds this agent to the workspace once. Ask one to create it first.',
    custom: 'Your own agent',
    customHelp:
      'Any image can be an agent: create a template with the label console.openshell.ai/kind=agent and a command annotation.',
    templatesError: "Couldn't load this workspace's templates.",
    image: 'Image',
    defaultImage: 'the default image',
    runs: 'Starts',
    credential: {
      label: 'Credential',
      recommended: 'recommended',
      // {{agent}} is an agent's display name.
      forAgent: 'For {{agent}}',
      // {{program}} is the agent's program, such as opencode.
      lists: 'Profiles that let {{program}} through',
      others: 'Other providers',
      inWorkspace: 'Providers in {{workspace}}',
      // {{profile}} is a provider profile's display name.
      ofProfile: '{{profile}} profile',
      newFor: 'New {{profile}} credential',
      newHelp: 'Paste a key; it is saved as a provider in this workspace.',
      // {{profile}} is a provider profile id.
      newImportsHelp:
        "Paste a key. Imports OpenShell's {{profile}} profile first: this workspace doesn't have it yet.",
      newProvider: 'New provider…',
      newProviderHelp:
        'Opens Add provider, with every profile and a custom endpoint.',
      none: 'None for now',
      existingHelp:
        'The sandbox gets a placeholder; the gateway swaps in the real value on outgoing requests.',
      // {{profile}} is a profile's display name, {{agent}} an agent's.
      otherHelp:
        "This provider isn't a {{profile}} credential, so {{agent}} may not use it.",
      // {{hosts}} is the endpoints the provider would allow.
      noneHelp:
        "The agent can't reach {{hosts}} until you attach a provider. You can sign in from inside the agent if it supports that.",
      noneAnyHelp:
        'The sandbox starts with no provider. Attach one later from its Providers tab.',
      // {{provider}} is the new provider's name, {{profile}} its profile id.
      saved: 'Saved as the provider {{provider}}, of the {{profile}} profile.',
      imports:
        "This workspace doesn't have that profile yet, so OpenShell's example is imported with it.",
      whyProfile:
        "{{agent}}'s template names the {{profile}} provider profile (its console.openshell.ai/profiles annotation). A credential is a provider of that profile: the profile says which keys it holds and which hosts the agent may reach with them.",
      whyAny:
        "{{agent}} works with any model provider, so its template names no profile. The providers recommended are those whose profile lists the agent's program as a binary: a profile that doesn't is blocked when the agent uses it.",
      noProfile:
        "Its profile must list the agent's binary as it's installed in the image, or the agent's requests are blocked.",
    },
    name: 'Name',
    nameHelp: 'Optional. Leave it empty to get a generated name.',
    nameInvalid:
      'Lowercase letters, digits and hyphens, starting and ending with a letter or digit.',
    creates: {
      toggle: 'What this creates',
      profile: 'Imports the provider profile {{profile}} into {{workspace}}',
      template: 'Adds the template {{template}}, image {{image}}',
      provider: 'Creates the provider {{provider}}, holding your credential',
      sandbox:
        'Creates a sandbox from the template, with the default policy and {{providers}}',
      noProviders: 'no providers',
      terminal: 'Opens a terminal running {{command}}',
      cli: 'The same with the openshell CLI:',
      cliPolicy:
        '# policy.yaml: the default policy, from Policy file on Create sandbox',
    },
    submit: 'Create agent',
    progress: {
      // {{name}} is the agent's display name.
      title: 'Creating {{name}}',
      profile: 'Import the provider profile',
      template: 'Add the agent template',
      provider: 'Save the credential as a provider',
      sandbox: 'Create the sandbox',
      ready: 'Wait for the sandbox to start',
      failed: '{{step}}: failed',
      retry: 'Try again',
      openSandbox: 'Open the sandbox as it is',
      back: 'Back',
    },
    toast: '{{name}} is ready',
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
  },
};
