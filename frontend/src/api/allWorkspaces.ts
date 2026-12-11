import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { RESOURCE_POLL_MS, SANDBOX_POLL_MS } from '../constants';
import { get } from './client';
import { allWorkspacesKeys } from './queryKeys';
import type { Provider, Sandbox } from '../types';

// The lists that span every workspace: what `--all-workspaces` does on the
// CLI's sandbox and provider lists. The gateway
// answers them for platform admins only; anyone else gets its refusal (403).
// Every item says which workspace it lives in: metadata.workspace, or
// workspace on a service endpoint.

const withLabelSelector = (path: string, labelSelector?: string): string =>
  labelSelector
    ? `${path}?labelSelector=${encodeURIComponent(labelSelector)}`
    : path;

export const listAllSandboxes = (labelSelector?: string): Promise<Sandbox[]> =>
  get<Sandbox[]>(withLabelSelector('/api/v1/sandboxes', labelSelector));

// The gateway has no filter for providers, in a workspace or across them.
export const listAllProviders = (): Promise<Provider[]> =>
  get<Provider[]>('/api/v1/providers');

// While a new label selector is being fetched the rows of the last one stay
// on screen, so the box the selector is typed in is not replaced by a spinner.
//
// The Gateway page reads these two to tell whether anything has been made on
// the gateway yet, at its own pace (GATEWAY_PAGE_POLL_MS).
export const useAllSandboxes = (
  labelSelector?: string,
  options: { enabled?: boolean; refetchInterval?: number } = {},
) =>
  useQuery({
    queryKey: allWorkspacesKeys.sandboxes(labelSelector),
    queryFn: () => listAllSandboxes(labelSelector),
    refetchInterval: options.refetchInterval ?? SANDBOX_POLL_MS,
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  });

export const useAllProviders = (options: { refetchInterval?: number } = {}) =>
  useQuery({
    queryKey: allWorkspacesKeys.providers,
    queryFn: listAllProviders,
    refetchInterval: options.refetchInterval ?? RESOURCE_POLL_MS,
  });
