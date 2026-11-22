import {
  BASE_URL_CONFIG_KEY,
  keyEnvVar,
  parseEndpoint,
  profileForEndpoint,
  providerForEndpoint,
  suggestedName,
  type CustomEndpointInput,
} from '../customEndpoint';

const service: CustomEndpointInput = {
  name: 'maas',
  baseUrl: 'https://maas.apps.example.com/v1/',
  apiKey: 'test-key',
  programs: ['/usr/bin/opencode', '/usr/bin/curl'],
  isModelApi: true,
};

const endpoint = parseEndpoint(service.baseUrl).endpoint!;

describe('parseEndpoint', () => {
  it('reads the host, the port of the scheme, and the URL without its last slash', () => {
    expect(endpoint).toEqual({
      baseUrl: 'https://maas.apps.example.com/v1',
      host: 'maas.apps.example.com',
      port: 443,
    });
    expect(parseEndpoint('http://models.internal:8080').endpoint).toEqual({
      baseUrl: 'http://models.internal:8080',
      host: 'models.internal',
      port: 8080,
    });
    expect(parseEndpoint('http://models.internal/v1').endpoint?.port).toBe(80);
  });

  it.each([
    ['', /Enter the URL/],
    ['maas.example.com/v1', /Not a URL/],
    ['ftp://maas.example.com', /https:\/\/ or http:\/\//],
    ['https://user:secret@maas.example.com/v1', /Leave the key out/],
    ['https://maas.example.com/v1?key=abc', /after the path/],
  ])('refuses %p', (text, reason) => {
    const parsed = parseEndpoint(text);
    expect(parsed.endpoint).toBeUndefined();
    expect(parsed.error).toMatch(reason);
  });

  it('suggests the first label of the host as a name', () => {
    expect(suggestedName('maas.apps.example.com')).toBe('maas');
    expect(suggestedName('_.example.com')).toBe('service');
    expect(keyEnvVar('my-models')).toBe('MY_MODELS_API_KEY');
  });
});

describe('a provider for a custom endpoint', () => {
  it('writes a profile for that host, with the programs that may use it', () => {
    expect(profileForEndpoint(service, endpoint)).toMatchObject({
      id: 'maas',
      category: 'INFERENCE',
      inferenceCapable: true,
      credentials: [
        {
          name: 'api_key',
          envVars: ['MAAS_API_KEY'],
          required: true,
          authStyle: 'bearer',
          headerName: 'authorization',
        },
      ],
      networkEndpoints: [
        {
          host: 'maas.apps.example.com',
          port: 443,
          protocol: 'rest',
          access: 'NETWORK_ACCESS_PRESET_READ_WRITE',
          enforcement: 'NETWORK_ENFORCEMENT_MODE_ENFORCE',
        },
      ],
      binaries: [{ path: '/usr/bin/opencode' }, { path: '/usr/bin/curl' }],
    });
    expect(
      profileForEndpoint({ ...service, isModelApi: false }, endpoint),
    ).toMatchObject({ category: 'OTHER', inferenceCapable: false });
  });

  // Hard fact 8: a credential is stored under its env var name, and the
  // profile is looked up in the workspace it was imported into. The URL is
  // not a secret, and a profile has no place for its path.
  it('stores the key under its env var and keeps the URL as config', () => {
    expect(providerForEndpoint(service, endpoint, 'team-a')).toEqual({
      name: 'maas',
      type: 'maas',
      profileWorkspace: 'team-a',
      credentials: { MAAS_API_KEY: 'test-key' },
      config: { [BASE_URL_CONFIG_KEY]: 'https://maas.apps.example.com/v1' },
    });
  });
});
