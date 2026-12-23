import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';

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
// the shell asks it for gateway info: a refusal. Whether the gateway is well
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

const answerUnreachable = () =>
  mockUseGatewayCompatibility.mockReturnValue({
    isLoading: false,
    isError: true,
    error: Object.assign(new Error('OpenShell gateway is unreachable'), {
      status: 502,
      code: 'gateway_unavailable',
    }),
    // The answer from before the gateway went away.
    data: {
      gatewayVersion: '0.1.2',
      healthy: true,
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

// The masthead no longer says how the gateway is. A gateway that is down or
// not healthy is raised above every page instead, to every signed-in user:
// the Gateway page, which states its status, is for platform admins only.
describe('AppLayout gateway health', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsPlatformAdmin = false;
    refuseGatewayInfo();
  });

  it('says nothing about a healthy gateway, in the masthead or above the page', () => {
    answerHealth(true);
    renderShell();

    // Gateway info is the Gateway page's, and the shell does not ask for it.
    expect(mockUseGatewayInfo).not.toHaveBeenCalled();
    expect(masthead().queryByText(/Gateway status/)).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('gateway-health-alert'),
    ).not.toBeInTheDocument();
  });

  it('tells a user who is not a platform admin that the gateway is unreachable', () => {
    answerUnreachable();
    renderShell();

    const alert = screen.getByTestId('gateway-health-alert');
    expect(alert).toHaveTextContent("Can't reach the OpenShell gateway");
    // Above the page, not in the masthead.
    expect(masthead().queryByTestId('gateway-health-alert')).toBeNull();
    // The Gateway page is still not offered to this user.
    expect(
      screen.queryByRole('link', { name: 'Gateway' }),
    ).not.toBeInTheDocument();
  });

  it('tells a platform admin that the gateway is not healthy', () => {
    mockIsPlatformAdmin = true;
    answerHealth(false);
    renderShell();

    expect(screen.getByTestId('gateway-health-alert')).toHaveTextContent(
      "The OpenShell gateway isn't healthy",
    );
  });

  // The shell stays mounted while the routes change under it, so the alert
  // is announced when it appears and not again on every page.
  it('keeps the same live region across navigation', () => {
    answerUnreachable();
    renderShell(
      <Routes>
        <Route
          path="/workspaces"
          element={
            <Link to="/workspaces/default" data-testid="open-workspace">
              default
            </Link>
          }
        />
        <Route
          path="/workspaces/:workspace"
          element={<div data-testid="workspace-page" />}
        />
      </Routes>,
    );
    const region = screen.getByTestId('gateway-health-region');

    fireEvent.click(screen.getByTestId('open-workspace'));

    expect(screen.getByTestId('workspace-page')).toBeInTheDocument();
    expect(screen.getByTestId('gateway-health-region')).toBe(region);
  });
});
