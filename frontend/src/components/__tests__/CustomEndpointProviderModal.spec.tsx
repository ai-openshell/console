import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import CustomEndpointProviderModal from '../provider/CustomEndpointProviderModal';

const mockImport = jest.fn();
const mockCreate = jest.fn();
const mockInvalidate = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: mockInvalidate }),
}));

jest.mock('../../api/providers', () => ({
  importProviderProfiles: (...args: unknown[]) => mockImport(...args),
  createProvider: (...args: unknown[]) => mockCreate(...args),
  useProviders: jest.fn(() => ({
    data: [{ metadata: { name: 'taken' }, type: 'x' }],
  })),
  useProviderProfiles: jest.fn(() => ({ data: [] })),
}));

const onClose = jest.fn();
const onCreated = jest.fn();

const renderModal = () =>
  render(
    <CustomEndpointProviderModal
      workspace="team-a"
      isOpen
      onClose={onClose}
      onCreated={onCreated}
    />,
  );

// Adds one program to the list: typed, then Enter.
const addProgram = (path: string) => {
  const input = screen.getByTestId('own-service-programs-input');
  fireEvent.change(input, { target: { value: path } });
  fireEvent.keyDown(input, { key: 'Enter' });
};

const type = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });

const programs = () =>
  Array.from(
    document.querySelectorAll('[data-testid^="own-service-programs-item-"]'),
  ).map((item) => item.textContent);

beforeEach(() => {
  jest.clearAllMocks();
  mockImport.mockResolvedValue({ imported: true, profiles: [] });
  mockCreate.mockResolvedValue({});
});

describe('CustomEndpointProviderModal', () => {
  it('asks for a URL, a key and a name, and suggests the name from the host', () => {
    renderModal();
    expect(screen.getByTestId('own-service-submit')).toBeDisabled();
    type('own-service-url', 'https://maas.apps.example.com/v1');
    expect(screen.getByTestId('own-service-name')).toHaveValue('maas');
    type('own-service-key', 'test-key');
    expect(screen.getByTestId('own-service-submit')).toBeEnabled();
  });

  it('refuses a name the workspace already uses', () => {
    renderModal();
    type('own-service-url', 'https://maas.example.com/v1');
    type('own-service-key', 'test-key');
    type('own-service-name', 'taken');
    expect(screen.getByTestId('own-service-name-help')).toHaveTextContent(
      'already has a provider or a profile called taken',
    );
    expect(screen.getByTestId('own-service-submit')).toBeDisabled();
  });

  // The gateway admits a connection only from a program the profile names,
  // and where a program is installed is a fact about the image: the form
  // asks, and offers no list of agents of its own.
  it('starts with curl, takes the programs a person names, and warns when none is left', () => {
    renderModal();
    expect(programs()).toEqual(['/usr/bin/curl']);
    expect(
      document.querySelector('[data-testid^="own-service-add-"]'),
    ).toBeNull();
    addProgram('/usr/local/bin/my-agent');
    expect(programs()).toEqual(['/usr/bin/curl', '/usr/local/bin/my-agent']);

    fireEvent.click(screen.getByTestId('own-service-programs-clear'));
    expect(screen.getByTestId('own-service-programs-help')).toHaveTextContent(
      'nothing in a sandbox can use this provider',
    );
  });

  it('imports the profile, then creates the provider that holds the key', async () => {
    renderModal();
    type('own-service-url', 'https://maas.example.com/v1');
    type('own-service-key', 'test-key');
    addProgram('/usr/bin/opencode');
    fireEvent.click(screen.getByTestId('own-service-submit'));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('maas'));
    expect(mockImport.mock.calls[0][1][0]).toMatchObject({
      id: 'maas',
      inferenceCapable: true,
      binaries: [{ path: '/usr/bin/curl' }, { path: '/usr/bin/opencode' }],
    });
    expect(mockCreate).toHaveBeenCalledWith('team-a', {
      name: 'maas',
      type: 'maas',
      profileWorkspace: 'team-a',
      credentials: { MAAS_API_KEY: 'test-key' },
      config: { base_url: 'https://maas.example.com/v1' },
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('says what the gateway refused in the profile, and creates no provider', async () => {
    mockImport.mockResolvedValue({
      imported: false,
      profiles: [],
      diagnostics: [{ field: 'endpoints[0].host', message: 'not allowed' }],
    });
    renderModal();
    type('own-service-url', 'https://maas.example.com/v1');
    type('own-service-key', 'test-key');
    fireEvent.click(screen.getByTestId('own-service-submit'));

    expect(await screen.findByTestId('own-service-error')).toHaveTextContent(
      'endpoints[0].host: not allowed',
    );
    expect(mockCreate).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  // The profile of a first try stays: a second try must not import it again,
  // which the gateway would refuse as a duplicate.
  it('does not import the profile twice when only the provider failed', async () => {
    mockCreate.mockRejectedValueOnce(new Error('credential store is down'));
    renderModal();
    type('own-service-url', 'https://maas.example.com/v1');
    type('own-service-key', 'test-key');
    fireEvent.click(screen.getByTestId('own-service-submit'));
    expect(await screen.findByTestId('own-service-error')).toHaveTextContent(
      'credential store is down',
    );

    fireEvent.click(screen.getByTestId('own-service-submit'));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('maas'));
    expect(mockImport).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });
});
