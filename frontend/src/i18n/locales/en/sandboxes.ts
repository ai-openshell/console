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
    intro: 'Create a sandbox that runs a coding agent.',
    action: 'New agent',
    gallery: 'Agents',
    starter: 'Starter',
    adminOnly: 'Only a workspace admin can add this agent to the workspace.',
    customHelp:
      'To add your own agent, create a template with the label console.openshell.ai/kind=agent and a command annotation.',
    templatesError: "Couldn't load this workspace's templates.",
    credential: {
      label: 'Provider',
      recommended: 'Recommended',
      // {{profile}} is a provider profile's display name.
      ofProfile: '{{profile}} profile',
      create: 'Create new provider',
      // On the toggle once Create new provider is chosen.
      creating: 'New provider',
      none: 'None',
      noneHelp: "You can attach one later from the sandbox's Providers tab.",
      // {{agent}} is an agent's display name.
      otherHelp:
        "This provider has a different profile. {{agent}}'s requests might be blocked.",
      // {{program}} is the agent's program, such as opencode.
      noProfile:
        "This provider's profile doesn't allow {{program}}. Its requests will be blocked.",
      // {{profile}} is a provider profile id.
      whyProfile:
        'The agent uses a provider of the {{profile}} profile. The profile defines the credential keys and the hosts the agent can reach with them.',
      // {{agent}} is an agent's display name, {{program}} its program.
      whyAny:
        '{{agent}} works with any model provider. Recommended providers have a profile that allows {{program}}; requests from other providers are blocked.',
    },
    name: 'Name',
    nameHelp: 'Optional. Leave it empty to generate a name.',
    nameInvalid:
      'Lowercase letters, digits and hyphens, starting and ending with a letter or digit.',
    summary: {
      label: 'Summary',
      starter: 'Starter',
      // {{gateway}} is a gateway version.
      verified: 'Verified on gateway {{gateway}}',
      template: 'Template',
      image: 'Image',
      defaultImage: 'Gateway default',
      command: 'Command',
      credential: 'Provider',
      // {{provider}} is the name of the provider that will be created.
      newProvider: 'New provider {{provider}}',
      none: 'None',
      profile: 'Provider profile',
      policy: 'Network access',
      // The console's starting policy allows no endpoint; an attached
      // provider brings its profile's. Anything else is blocked and proposed.
      providerEndpoints:
        "Only the provider's endpoints. Anything else is blocked and listed under Proposals.",
      noEndpoints: 'None. Requests are blocked and listed under Proposals.',
      added: 'added to this workspace',
      // {{release}} is an OpenShell release, such as v0.1.9.
      imported: 'imported from OpenShell {{release}}',
    },
    submit: 'Create agent',
    advanced: 'Advanced configuration',
    cancel: 'Cancel',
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
      openSandbox: 'Open the sandbox',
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
