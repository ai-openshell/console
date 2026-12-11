// A provider for an endpoint the gateway has no profile for, from the two
// things a person has: its URL and a key. The common case is a model API a
// team hosts itself. A provider is made from a provider profile, so the
// profile is written first (the host, how the key is sent, which programs
// may use it) and then the provider that holds the key.
//
// Which programs may use it is asked, not known: the gateway admits a
// connection only from a program the profile names, by the path the kernel
// resolved, and that path is a fact about the image a sandbox runs. Upstream
// keeps such paths in its example profiles and says to edit them for the
// image (providers/README.md at v0.1.9); the dashboard keeps no list of its
// own.

import type { CreateProviderRequest, ImportProfileRequest } from '../types';

export type ParsedEndpoint = {
  // The base URL without a trailing slash, as a program's config takes it.
  baseUrl: string;
  host: string;
  port: number;
};

// The endpoint of a base URL, or why it is not one. The profile needs the
// host and the port; a program's config needs the URL.
export const parseEndpoint = (
  raw: string,
): { endpoint?: ParsedEndpoint; error?: string } => {
  const text = raw.trim();
  if (!text) return { error: 'Enter the URL the service is served at.' };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return {
      error: 'Not a URL. It looks like https://models.example.com/v1.',
    };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { error: 'The URL starts with https:// or http://.' };
  }
  if (url.username || url.password) {
    return {
      error: 'Leave the key out of the URL: it goes in the field below.',
    };
  }
  if (url.search || url.hash) {
    return { error: 'Leave out everything after the path (? and #).' };
  }
  const port = url.port
    ? Number(url.port)
    : url.protocol === 'https:'
      ? 443
      : 80;
  return {
    endpoint: {
      baseUrl: `${url.origin}${url.pathname}`.replace(/\/+$/, ''),
      host: url.hostname,
      port,
    },
  };
};

// A name a provider and a profile can both have: a DNS label.
export const NAME_PATTERN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

// The name offered for a service at a host: its first label.
export const suggestedName = (host: string): string => {
  const label = host
    .split('.')[0]
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^-+|-+$/g, '');
  return NAME_PATTERN.test(label) ? label : 'service';
};

// The env var the sandbox sees the key's placeholder in: MAAS_API_KEY for a
// provider named maas.
export const keyEnvVar = (name: string): string =>
  `${name.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_API_KEY`;

// Where a provider keeps the URL of its endpoint. A profile holds a host and
// a port, not the path a model API is served under, and whoever points a
// program at it needs the whole URL. It is not a secret, so it is one of the
// provider's config entries, shown on the provider's page.
export const BASE_URL_CONFIG_KEY = 'base_url';

export type CustomEndpointInput = {
  name: string;
  baseUrl: string;
  apiKey: string;
  // The programs that may use it, by the path the kernel resolves.
  programs: string[];
  // An OpenAI-compatible model API: /models and /chat/completions under the
  // URL. The profile is then marked as one that serves inference.
  isModelApi: boolean;
};

// The provider profile for the endpoint. Upstream has no example for a
// service on a host of the person's own, and says to import a separate
// profile naming that host (providers/openai.yaml at v0.1.6), which is what
// this writes.
export const profileForEndpoint = (
  input: CustomEndpointInput,
  endpoint: ParsedEndpoint,
): ImportProfileRequest => ({
  id: input.name,
  displayName: input.name,
  description: `${input.isModelApi ? 'OpenAI-compatible model API' : 'Service'} at ${endpoint.host}`,
  category: input.isModelApi ? 'INFERENCE' : 'OTHER',
  inferenceCapable: input.isModelApi,
  credentials: [
    {
      name: 'api_key',
      description: 'API key of the service',
      envVars: [keyEnvVar(input.name)],
      required: true,
      authStyle: 'bearer',
      headerName: 'authorization',
    },
  ],
  networkEndpoints: [
    {
      host: endpoint.host,
      port: endpoint.port,
      protocol: 'rest',
      access: 'NETWORK_ACCESS_PRESET_READ_WRITE',
      enforcement: 'NETWORK_ENFORCEMENT_MODE_ENFORCE',
    },
  ],
  binaries: input.programs.map((path) => ({ path })),
});

export const providerForEndpoint = (
  input: CustomEndpointInput,
  endpoint: ParsedEndpoint,
  workspace: string,
): CreateProviderRequest => ({
  name: input.name,
  type: input.name,
  // The profile is imported into the workspace, so that is where it resolves.
  profileWorkspace: workspace,
  // Stored under the env var the profile declares (hard fact 8).
  credentials: { [keyEnvVar(input.name)]: input.apiKey },
  config: { [BASE_URL_CONFIG_KEY]: endpoint.baseUrl },
});
