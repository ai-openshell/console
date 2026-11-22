// The gateway namespace: the Gateway overview page. See src/i18n/catalogs.ts.
export default {
  title: 'Gateway',
  description:
    "The gateway's status, what needs a decision, and what it runs on.",
  loading: 'Loading gateway info',
  loadFailed: "Couldn't reach the OpenShell gateway",
  retry: 'Retry',
  // The strip at the top right: the gateway's own status, both versions and
  // the verdict that relates them.
  facts: {
    gatewayVersion: 'Gateway version: {{version}}',
    dashboard: 'Dashboard: {{build}}',
    dashboardFor: 'for {{line}}.x',
    compatibility: 'Compatibility: {{verdict}}',
    notKnown: 'Not known',
  },
  compatibility: {
    supported: 'Supported',
    supportedLine: 'Supported ({{line}})',
    unsupported: 'Not supported',
    unsupportedLine: 'Not supported (built for {{line}})',
    notKnown: 'Not known',
  },
  attention: {
    title: 'Needs attention',
    ariaLabel: 'Needs attention',
    allClear: 'Nothing needs attention',
    loading: 'Loading what needs attention',
    loadingMore: 'Still loading the rest of the gateway',
    filter: {
      all: 'All types',
      allCount: 'All types ({{count}})',
      typeCount: '{{label}} ({{count}})',
    },
    // Plural, because the filter picks out a set of them and counts it.
    types: {
      unread: 'Lists not loaded',
      proposals: 'Proposals',
      errors: 'Sandbox errors',
      setup: 'Setup',
    },
    // Singular, because a badge is on one row and says what that row is.
    badges: {
      unread: 'Not loaded',
      proposals: 'Proposal',
      errors: 'Sandbox error',
      setup: 'Setup',
    },
    unread: {
      sandboxes: "Couldn't load sandboxes",
      providers: "Couldn't load providers",
      proposals: "Couldn't load proposals",
      detail:
        "This list didn't load, so it may hold things that need attention.",
    },
    proposals: {
      unavailable: "Couldn't load its proposals, so some may be waiting.",
      pending_one: '{{count}} policy rule waiting for a decision.',
      pending_other: '{{count}} policy rules waiting for a decision.',
      pendingFlagged_one:
        '{{count}} policy rule waiting for a decision, flagged by the prover.',
      pendingFlagged_other:
        '{{count}} policy rules waiting for a decision, flagged by the prover.',
      more_one: '{{count}} more sandbox with proposals',
      more_other: '{{count}} more sandboxes with proposals',
      moreDetail:
        'See every sandbox with a rule waiting on the Proposals page.',
      total_one: '{{count}} policy rule waiting for a decision',
      total_other: '{{count}} policy rules waiting for a decision',
      totalDetail:
        "Proposed from connections the sandboxes were denied. Each takes effect only once it's approved.",
    },
    errors: {
      detail:
        'Provisioning failed, or the main process exited non-zero. Check the log to see which.',
      more_one: '{{count}} more sandbox in error',
      more_other: '{{count}} more sandboxes in error',
      moreDetail: 'See every sandbox on the gateway under Sandboxes.',
    },
    setup: {
      noProviders: 'No providers',
      noProvidersDetail:
        'Until you add one, sandboxes have no credentials to reach a model or a service.',
    },
  },
  getStarted: {
    title: 'Get started',
    intro:
      "Nothing's been created on this gateway yet. Four steps get you a sandbox to work in.",
    ariaLabel: 'Getting started',
    workspace: 'Create a workspace',
    workspaceDetail:
      "A workspace holds a team's sandboxes, providers and members. The gateway starts with one called default.",
    profile: 'Import a provider profile',
    profileDetail:
      "A provider is created from a provider profile, and a new gateway has none. A profile names a provider type's credentials, endpoints and binaries. Import one of the examples OpenShell publishes.",
    provider: 'Add a provider',
    providerDetail:
      'A provider holds the credentials a sandbox uses to reach a model or a service. Its type comes from a provider profile.',
    sandbox: 'Create a sandbox',
    sandboxDetail:
      "A sandbox is a secure execution environment, governed by the policy it's created with. Attach the providers it can use.",
  },
  drivers: {
    title: 'Compute drivers',
    description:
      'Pluggable components that create, inspect, and delete sandbox workloads.',
    ariaLabel: 'Compute drivers',
    name: 'Name',
    driver: 'Driver',
    version: 'Version',
    empty: 'No compute drivers reported',
  },
  extensions: {
    title: 'Extensions',
    description:
      'What the gateway negotiated at start-up with each compute driver, credential driver, gateway interceptor and supervisor middleware.',
    ariaLabel: 'Extensions',
    name: 'Name',
    kind: 'Kind',
    implementation: 'Implementation',
    protocol: 'Protocol',
    capabilities: 'Capabilities',
    requires: 'Requires from gateway',
    empty: 'No extensions reported',
    kinds: {
      COMPUTE_DRIVER: 'Compute driver',
      CREDENTIAL_DRIVER: 'Credential driver',
      GATEWAY_INTERCEPTOR: 'Gateway interceptor',
      SUPERVISOR_MIDDLEWARE: 'Supervisor middleware',
      UNSPECIFIED: 'Unspecified',
    },
  },
};
