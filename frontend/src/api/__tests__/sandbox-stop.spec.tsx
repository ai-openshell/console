import React from 'react';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';

import { post } from '../client';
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
