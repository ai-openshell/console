import React from 'react';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';

import { get, post } from '../client';
import { sandboxKeys } from '../queryKeys';
import { useStopSandbox } from '../sandboxes';

// The hook is the real one, on a real query client; only the HTTP call under
// it is stubbed.
jest.mock('../client', () => ({
  apiFetch: jest.fn(),
  get: jest.fn(),
  post: jest.fn(),
  put: jest.fn(),
  del: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

// What the list and the sandbox page have mounted while a stop is sent: a
// read of the sandbox, which the stop is to mark for re-reading.
const mountWithStop = (readSandbox: () => Promise<unknown>) => {
  const client = new QueryClient();
  const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const rendered = renderHook(
    () => ({
      sandbox: useQuery({
        queryKey: sandboxKeys.detail('team-a', 'agent'),
        queryFn: readSandbox,
        retry: false,
      }),
      stop: useStopSandbox('team-a'),
    }),
    { wrapper },
  );
  return { client, ...rendered };
};

it('re-reads the sandboxes after a stop', async () => {
  (post as jest.Mock).mockResolvedValue({ metadata: { name: 'agent' } });
  const readSandbox = jest.fn(() =>
    Promise.resolve({ metadata: { name: 'agent' } }),
  );
  const { client, result } = mountWithStop(readSandbox);
  await waitFor(() => expect(result.current.sandbox.isSuccess).toBe(true));

  act(() => {
    result.current.stop.mutate('agent');
  });

  await waitFor(() => expect(readSandbox).toHaveBeenCalledTimes(2));
  client.clear();
});

// Gateway 0.1.9 with the Docker driver answers the stop of a sandbox whose
// image could not be pulled with 404 and has removed the sandbox. The pages
// must stop showing it, so a stop that failed marks the sandboxes for
// re-reading too. The re-read of a sandbox that is gone never settles here, as
// it does not while React Query holds a retry back, and the caller still
// hears of the failure: the mutation does not wait for it.
it('re-reads them after a stop that failed, without waiting for it', async () => {
  const notFound = Object.assign(new Error('sandbox not found'), {
    status: 404,
  });
  (post as jest.Mock).mockRejectedValue(notFound);
  // The read that confirms the 404 finds no sandbox either.
  (get as jest.Mock).mockRejectedValue(
    Object.assign(new Error('sandbox not found'), { status: 404 }),
  );
  let reads = 0;
  const readSandbox = jest.fn(() => {
    reads += 1;
    return reads === 1
      ? Promise.resolve({ metadata: { name: 'agent' } })
      : new Promise(() => undefined);
  });
  const { client, result } = mountWithStop(readSandbox);
  await waitFor(() => expect(result.current.sandbox.isSuccess).toBe(true));

  const onError = jest.fn();
  act(() => {
    result.current.stop.mutate('agent', { onError });
  });

  await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
  expect(onError.mock.calls[0][0]).toBe(notFound);
  expect(result.current.stop.isPending).toBe(false);
  expect(readSandbox).toHaveBeenCalledTimes(2);
  expect(
    client.getQueryState(sandboxKeys.detail('team-a', 'agent'))?.fetchStatus,
  ).toBe('fetching');

  client.clear();
});

// A stop's 404 is not proof that the sandbox is gone: a compute driver that
// finds no container can answer it for a sandbox the gateway still holds. So
// the hook reads the sandbox before it says so.
describe('a stop the gateway answers with "not found"', () => {
  const stopNotFound = () =>
    Object.assign(new Error('sandbox not found'), { status: 404 });

  const stopAndFail = async (): Promise<unknown> => {
    const { client, result } = mountWithStop(() =>
      Promise.resolve({ metadata: { name: 'agent' } }),
    );
    await waitFor(() => expect(result.current.sandbox.isSuccess).toBe(true));
    const onError = jest.fn();
    act(() => {
      result.current.stop.mutate('agent', { onError });
    });
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    client.clear();
    return onError.mock.calls[0][0];
  };

  it('is a sandbox that is gone when a read finds none either', async () => {
    const failure = stopNotFound();
    (post as jest.Mock).mockRejectedValue(failure);
    (get as jest.Mock).mockRejectedValue(stopNotFound());

    const error = await stopAndFail();

    expect(get).toHaveBeenCalledWith(
      '/api/v1/workspaces/team-a/sandboxes/agent',
    );
    expect(error).toBe(failure);
    expect(error).toMatchObject({ status: 404, sandboxGone: true });
  });

  it('is a stop that failed when the read still finds the sandbox', async () => {
    const failure = stopNotFound();
    (post as jest.Mock).mockRejectedValue(failure);
    (get as jest.Mock).mockResolvedValue({ metadata: { name: 'agent' } });

    const error = await stopAndFail();

    expect(get).toHaveBeenCalledTimes(1);
    expect(error).toBe(failure);
    expect(error).not.toHaveProperty('sandboxGone');
  });

  it('is a stop that failed when the read fails another way', async () => {
    const failure = stopNotFound();
    (post as jest.Mock).mockRejectedValue(failure);
    (get as jest.Mock).mockRejectedValue(
      Object.assign(new Error('gateway unavailable'), { status: 502 }),
    );

    const error = await stopAndFail();

    expect(error).toBe(failure);
    expect(error).not.toHaveProperty('sandboxGone');
  });

  it('reads nothing after any other failure of a stop', async () => {
    const failure = Object.assign(new Error('sandbox must be Ready to stop'), {
      status: 409,
    });
    (post as jest.Mock).mockRejectedValue(failure);

    const error = await stopAndFail();

    expect(get).not.toHaveBeenCalled();
    expect(error).toBe(failure);
    expect(error).not.toHaveProperty('sandboxGone');
  });
});
