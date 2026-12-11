// The gateway namespace: the Gateway overview page. See src/i18n/catalogs.ts.
export default {
  title: 'Gateway',
  description: "The gateway's status, and what it runs on.",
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
