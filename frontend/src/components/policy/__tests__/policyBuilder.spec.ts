import {
  describeEndpoint,
  hostInvalidReason,
  isSimpleRule,
  parsePorts,
} from '../policyBuilder';

describe('isSimpleRule', () => {
  it('takes one plain or preset endpoint, and nothing more specific', () => {
    expect(
      isSimpleRule({
        endpoints: [{ host: 'pypi.org', port: 443, ports: [443] }],
      }),
    ).toBe(true);
    expect(
      isSimpleRule({
        endpoints: [
          {
            host: 'pypi.org',
            protocol: 'rest',
            access: 'NETWORK_ACCESS_PRESET_READ_ONLY',
          },
        ],
      }),
    ).toBe(true);
    expect(
      isSimpleRule({
        endpoints: [
          {
            host: 'github.com',
            protocol: 'rest',
            rules: [{ allow: { method: 'POST', path: '/**/git-upload-pack' } }],
          },
        ],
      }),
    ).toBe(false);
    expect(
      isSimpleRule({
        endpoints: [
          {
            host: 'x.example.com',
            protocol: 'rest',
            access: 'NETWORK_ACCESS_PRESET_FULL',
          },
        ],
      }),
    ).toBe(false);
    expect(
      isSimpleRule({
        endpoints: [{ host: 'a.example.com' }, { host: 'b.example.com' }],
      }),
    ).toBe(false);
  });
});

describe('describeEndpoint', () => {
  it('says when an endpoint only audits what its preset would block', () => {
    const endpoint = {
      host: 'api.example.com',
      ports: [443],
      protocol: 'rest',
      access: 'NETWORK_ACCESS_PRESET_READ_ONLY',
    };
    expect(describeEndpoint(endpoint)).toBe('api.example.com:443, read-only');
    expect(
      describeEndpoint({
        ...endpoint,
        enforcement: 'NETWORK_ENFORCEMENT_MODE_AUDIT',
      }),
    ).toBe(
      'api.example.com:443, read-only, audit only: other requests are logged and allowed',
    );
  });

  it('says when an endpoint only audits what its explicit rules would block', () => {
    const endpoint = {
      host: 'github.com',
      ports: [443],
      protocol: 'rest',
      rules: [
        { allow: { method: 'GET', path: '**' } },
        { allow: { method: 'POST', path: '/**/git-upload-pack' } },
      ],
    };
    expect(describeEndpoint(endpoint)).toBe(
      'github.com:443: GET on any path; POST /**/git-upload-pack',
    );
    expect(
      describeEndpoint({
        ...endpoint,
        enforcement: 'NETWORK_ENFORCEMENT_MODE_AUDIT',
      }),
    ).toBe(
      'github.com:443: GET on any path; POST /**/git-upload-pack, audit only: other requests are logged and allowed',
    );
  });
});

// The shapes gateway 0.1.12 refuses (openshell-policy's TLD wildcard and
// wildcard shape checks), and some it takes.
describe('hostInvalidReason', () => {
  it.each([
    '*',
    '**',
    '*.com',
    '**.com',
    'a**.example.com',
    'api.b*.example.com',
    'api.**.example.com',
    'pypi .org',
  ])('refuses %s', (host) => expect(hostInvalidReason(host)).toBeDefined());
  it.each([
    'pypi.org',
    '*.example.com',
    '**.example.com',
    'api-*.example.com',
    'api.*.example.com',
  ])('takes %s', (host) => expect(hostInvalidReason(host)).toBeUndefined());
});

describe('parsePorts', () => {
  it('reads one port or several, and refuses anything out of range', () => {
    expect(parsePorts('443')).toEqual([443]);
    expect(parsePorts('80, 443 443')).toEqual([80, 443]);
    expect(parsePorts('')).toBeUndefined();
    expect(parsePorts('0')).toBeUndefined();
    expect(parsePorts('65536')).toBeUndefined();
    expect(parsePorts('80, http')).toBeUndefined();
  });
});
