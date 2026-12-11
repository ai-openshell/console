import { isSimpleRule } from '../policyBuilder';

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
