import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

let mockIsPlatformAdmin = false;

jest.mock('../../api/gateway', () => ({
  useGatewayInfo: jest.fn(),
  useGatewayCompatibility: jest.fn(),
}));
jest.mock('../../api/auth', () => ({
  useCurrentUser: () => ({ data: { subject: 'user-1', roles: [] } }),
  useFeatureFlags: () => ({ globalPolicy: true, settings: true }),
}));
jest.mock('../../api/rbac', () => ({
  useUserRole: () => ({
    isPlatformAdmin: mockIsPlatformAdmin,
    isUser: true,
    isUnentitled: false,
  }),
}));
// The shell counts the rules waiting for a decision for its Proposals badge.
jest.mock('../../api/draftSummary', () => ({
  useAllWorkspacesDraftSummary: () => ({ totalPending: 0, items: [] }),
  useWorkspaceDraftSummary: () => ({ totalPending: 0, items: [] }),
}));
// The shell reads the workspaces for its switcher. None here.
jest.mock('../../api/workspaces', () => ({
  useWorkspaces: () => ({ data: [] }),
}));
jest.mock('../theme', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: jest.fn() }),
}));
// Jest resolves the "~/" alias before it reaches the "*.svg" stub, so the two
// logos would otherwise be parsed as JavaScript.
jest.mock('~/assets/openshell-logo.svg', () => ({
  __esModule: true,
  default: 'openshell-logo.svg',
}));
jest.mock('~/assets/openshell-logo-dark.svg', () => ({
  __esModule: true,
  default: 'openshell-logo-dark.svg',
}));

import AppLayout from '../AppLayout';
import { useGatewayCompatibility, useGatewayInfo } from '../../api/gateway';

const mockUseGatewayInfo = useGatewayInfo as jest.Mock;
const mockUseGatewayCompatibility = useGatewayCompatibility as jest.Mock;

// What a gateway with roles answers a user who is not a platform admin when
// the shell asks it for gateway info: a refusal. The health in the masthead
// must not depend on it.
const refuseGatewayInfo = () =>
  mockUseGatewayInfo.mockReturnValue({
    isLoading: false,
    isError: true,
    error: Object.assign(new Error("role 'openshell-admin' required"), {
      status: 403,
    }),
    data: undefined,
  });

const answerHealth = (healthy: boolean) =>
  mockUseGatewayCompatibility.mockReturnValue({
    isLoading: false,
    isError: false,
    error: null,
    data: {
      gatewayVersion: '0.1.2',
      healthy,
      compatibility: { status: 'supported' },
    },
  });

const renderShell = (page: React.ReactNode = <h1>Workspaces</h1>) =>
  render(
    <MemoryRouter
      initialEntries={['/workspaces']}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AppLayout>{page}</AppLayout>
    </MemoryRouter>,
  );

const masthead = () => within(screen.getByRole('banner'));

// The TUI shows the gateway's health to every user. The dashboard showed it
// on the Gateway page only, which a user who is not a platform admin cannot
// open.
describe('AppLayout gateway health', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsPlatformAdmin = false;
    refuseGatewayInfo();
  });

  // The gateway's health is on the Gateway page; the masthead doesn't repeat
  // it, and the shell doesn't ask for gateway info, which a gateway with
  // roles refuses to anyone but a platform admin.
  it('shows no gateway status in the masthead', () => {
    answerHealth(true);
    renderShell();
    expect(mockUseGatewayInfo).not.toHaveBeenCalled();
    expect(
      masthead().queryByTestId('gateway-status-indicator'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Gateway' }),
    ).not.toBeInTheDocument();
  });
});
