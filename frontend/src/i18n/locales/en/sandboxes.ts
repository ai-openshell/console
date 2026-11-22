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
    nameHelper: 'A name is generated when this is left empty.',
    // What a sandbox starts from, on Create sandbox: the default image, one
    // of the workspace's templates, or an image the person names.
    startFrom: {
      label: 'Start from',
      default: {
        title: 'The default image',
        // In the list, when the operator stated no default image.
        optionUnknown: 'The gateway chooses the image',
        // Shown when the operator stated no default image to the dashboard.
        // The image named is the default compiled into OpenShell 0.1.x
        // (crates/openshell-core/src/image.rs); check it when the gateway
        // release line moves.
        unknown:
          'The gateway chooses it, and has no way to tell the dashboard which it is. Unless your administrator set another, OpenShell starts from nvcr.io/nvidia/base/ubuntu:24.04: plain Ubuntu, with no agent installed. The sandbox names its image once it is created.',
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
          "The image, environment and resources are the template's. The rest of the form adds what a template does not hold: providers, the policy and what to run.",
        unavailable: "This workspace's templates could not be read.",
      },
      image: {
        title: 'An image of my own',
        body: "Any image the gateway can pull, or the name of one of OpenShell's community images.",
        fieldLabel: 'Image',
        placeholder: 'registry.example.com/team/sandbox:1.2',
        help: 'A fully-qualified OCI image reference, or a community sandbox name (base, python, ollama, …).',
        // {{image}} is the reference a community name stands for.
        resolved: 'Community image: resolves to {{image}}',
      },
    },
    review: {
      startsFrom: 'Starts from',
      defaultImage: "The gateway's default image",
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
  },
};
