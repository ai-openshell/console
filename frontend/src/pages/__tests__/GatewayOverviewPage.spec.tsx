import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import GatewayOverviewPage from '../GatewayOverviewPage';
import type { GatewayInfo, Sandbox, SandboxCondition } from '../../types';

jest.mock('../../api/gateway', () => ({
  useGatewayInfo: jest.fn(),
  useGatewayCompatibility: jest.fn(),
}));
jest.mock('../../api/allWorkspaces', () => ({
  useAllSandboxes: jest.fn(),
  useAllProviders: jest.fn(),
}));
// Get started asks whether the platform has a provider profile yet.
let mockPlatformProfiles: unknown[] = [];
jest.mock('../../api/providers', () => ({
  PLATFORM_PROFILE_SCOPE: jest.requireActual('../../api/providers')
    .PLATFORM_PROFILE_SCOPE,
  useProviderProfiles: jest.fn(() => ({ data: mockPlatformProfiles })),
}));

import { useAllProviders, useAllSandboxes } from '../../api/allWorkspaces';
import { useGatewayCompatibility, useGatewayInfo } from '../../api/gateway';
import {
  GATEWAY_PAGE_POLL_MS,
  GATEWAY_PAGE_PROVIDERS_POLL_MS,
} from '../../constants';

const mockUseGatewayInfo = useGatewayInfo as jest.Mock;
const mockUseGatewayCompatibility = useGatewayCompatibility as jest.Mock;
const mockUseAllSandboxes = useAllSandboxes as jest.Mock;
const mockUseAllProviders = useAllProviders as jest.Mock;

const answered = (data: unknown) => ({
  isLoading: false,
  isError: false,
  data,
});

const loading = () => ({ isLoading: true, isError: false, data: undefined });

const minutesAgo = (minutes: number) => Date.now() - minutes * 60_000;

const sandbox = (
  name: string,
  phase: Sandbox['status']['phase'],
  conditions?: SandboxCondition[],
  createdAtMs = minutesAgo(60 * 24 * 30),
): Sandbox => ({
  metadata: {
    id: name,
    name,
    workspace: 'team-a',
    createdAtMs,
    resourceVersion: 1,
  },
  spec: { image: 'example.com/base:latest' },
  status: { phase, currentPolicyVersion: 1, conditions },
});

const healthy = () =>
  mockUseGatewayInfo.mockReturnValue(
    answered({ status: 'HEALTHY', gatewayVersion: '0.1.2' }),
  );

// Everything the page reads besides the gateway's own info, answered. Each
// test overrides what it is about.
const answerEverythingElse = () => {
  mockUseGatewayCompatibility.mockReturnValue(answered(undefined));
  mockUseAllSandboxes.mockReturnValue(answered([sandbox('worker', 'READY')]));
  mockUseAllProviders.mockReturnValue(answered([{}]));
};

// A new element each time, so that a rerender renders the page again rather
// than bailing out on the same element.
const page = () => (
  <MemoryRouter
    future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
  >
    <GatewayOverviewPage />
  </MemoryRouter>
);

const renderPage = () => render(page());

describe('GatewayOverviewPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    answerEverythingElse();
  });

  it('shows spinner during loading', () => {
    mockUseGatewayInfo.mockReturnValue({
      isLoading: true,
      isError: false,
      data: undefined,
    });
    renderPage();
    expect(screen.getByLabelText('Loading gateway info')).toBeInTheDocument();
  });

  // The page a platform admin lands on and leaves open: what it reads across
  // workspaces costs more the more sandboxes there are, so it reads at its
  // own pace.
  it('reads the lists across workspaces at its own pace', () => {
    healthy();
    renderPage();

    expect(mockUseAllSandboxes).toHaveBeenCalledWith(undefined, {
      refetchInterval: GATEWAY_PAGE_POLL_MS,
    });
    expect(mockUseAllProviders).toHaveBeenCalledWith({
      refetchInterval: GATEWAY_PAGE_PROVIDERS_POLL_MS,
    });
  });

  it('shows error alert on fetch failure', () => {
    mockUseGatewayInfo.mockReturnValue({
      isLoading: false,
      isError: true,
      error: new Error('Connection refused'),
      refetch: jest.fn(),
    });
    renderPage();
    expect(
      screen.getByText("Couldn't reach the OpenShell gateway"),
    ).toBeInTheDocument();
    expect(screen.getByText('Connection refused')).toBeInTheDocument();
    expect(screen.getByText('Retry')).toBeInTheDocument();
  });

  // One strip: the status the gateway reports for itself, both versions and
  // the verdict that relates them. The masthead's indicator is the health
  // check only, so DEGRADED would be said nowhere else.
  it('states the status, both versions and the verdict together', () => {
    const info: GatewayInfo = {
      status: 'HEALTHY',
      gatewayVersion: '0.1.2',
      computeDrivers: [
        { name: 'local-podman', driverName: 'podman', driverVersion: '5.2.0' },
      ],
    };
    mockUseGatewayInfo.mockReturnValue(answered(info));
    mockUseGatewayCompatibility.mockReturnValue(
      answered({
        gatewayVersion: '0.1.2',
        compatibility: {
          status: 'supported',
          supportedLine: '0.1',
        },
      }),
    );
    renderPage();

    const strip = screen.getByTestId('gateway-facts');
    expect(within(strip).getByTestId('gateway-status')).toHaveTextContent(
      'HEALTHY',
    );
    expect(strip).toHaveTextContent(
      'HEALTHYGateway version: 0.1.2Dashboard: for 0.1.xCompatibility: Supported (0.1.x)',
    );
    expect(within(strip).getByTestId('gateway-version')).toHaveTextContent(
      'Gateway version: 0.1.2',
    );
    expect(within(strip).getByTestId('dashboard-version')).toHaveTextContent(
      'Dashboard: for 0.1.x',
    );
    expect(
      within(strip).getByTestId('gateway-compatibility'),
    ).toHaveTextContent('Compatibility: Supported (0.1.x)');
  });

  it('shows a degraded gateway as degraded', () => {
    mockUseGatewayInfo.mockReturnValue(
      answered({ status: 'DEGRADED', gatewayVersion: '0.1.2' }),
    );
    renderPage();

    const status = screen.getByTestId('gateway-status');
    expect(status).toHaveTextContent('DEGRADED');
    expect(status).toHaveClass('pf-m-orange');
  });

  it('says so when there is no verdict to report', () => {
    healthy();
    renderPage();

    expect(screen.getByTestId('gateway-compatibility')).toHaveTextContent(
      'Not known',
    );
  });

  // A gateway starts with a `default` workspace, so having workspaces is not
  // having been used, and the first step is already done.
  it('walks through getting started on an empty gateway', () => {
    healthy();
    mockUseAllSandboxes.mockReturnValue(answered([]));
    mockUseAllProviders.mockReturnValue(answered([]));
    renderPage();

    const started = within(screen.getByTestId('gateway-get-started'));
    expect(
      started.getByRole('heading', { name: 'Get started' }),
    ).toBeInTheDocument();
    expect(started.getByTestId('get-started-workspace-link')).toHaveAttribute(
      'href',
      '/workspaces',
    );
    expect(
      started.getByText(/starts with one called default/),
    ).toBeInTheDocument();
    expect(started.getByTestId('get-started-provider-link')).toHaveAttribute(
      'href',
      '/workspaces/default?tab=providers',
    );
    expect(started.getByTestId('get-started-sandbox-link')).toHaveAttribute(
      'href',
      '/workspaces/default',
    );
    // The workspace step is done. A gateway 0.1.x has no provider profiles
    // until one is imported, and no provider can be created without one, so
    // importing a profile is the current step.
    const step = (testId: string) =>
      started.getByTestId(testId).closest('.pf-v6-c-progress-stepper__step');
    expect(step('get-started-workspace-link')).toHaveClass('pf-m-success');
    expect(step('get-started-profile-link')).toHaveClass('pf-m-current');
    expect(started.getByTestId('get-started-profile-link')).toHaveAttribute(
      'href',
      '/provider-profiles',
    );
    expect(step('get-started-provider-link')).not.toHaveClass('pf-m-current');
    // Nothing about an agent: there is none.
    expect(screen.getByTestId('gateway-get-started')).not.toHaveTextContent(
      /agent/i,
    );
  });

  it('moves on to adding a provider once the platform has a profile', () => {
    healthy();
    mockUseAllSandboxes.mockReturnValue(answered([]));
    mockUseAllProviders.mockReturnValue(answered([]));
    mockPlatformProfiles = [{ id: 'github', scope: 'platform' }];
    renderPage();
    mockPlatformProfiles = [];

    const started = within(screen.getByTestId('gateway-get-started'));
    const step = (testId: string) =>
      started.getByTestId(testId).closest('.pf-v6-c-progress-stepper__step');
    expect(step('get-started-profile-link')).toHaveClass('pf-m-success');
    expect(step('get-started-provider-link')).toHaveClass('pf-m-current');
  });

  // Counts that are not known are not zeros.
  it('does not offer getting started while the counts are not known', () => {
    healthy();
    mockUseAllSandboxes.mockReturnValue(loading());
    mockUseAllProviders.mockReturnValue(answered([]));
    renderPage();

    expect(screen.queryByTestId('gateway-get-started')).not.toBeInTheDocument();
  });

  it('displays compute drivers table', () => {
    const info: GatewayInfo = {
      status: 'HEALTHY',
      gatewayVersion: '0.0.92',
      computeDrivers: [
        { name: 'local-podman', driverName: 'podman', driverVersion: '5.2.0' },
        {
          name: 'k8s-cluster',
          driverName: 'kubernetes',
          driverVersion: '1.30',
        },
      ],
    };
    mockUseGatewayInfo.mockReturnValue(answered(info));
    renderPage();
    expect(screen.getByTestId('gateway-drivers-count')).toHaveTextContent('2');
    expect(screen.getByTestId('gateway-drivers-card')).toBeInTheDocument();
    expect(screen.getByText('local-podman')).toBeInTheDocument();
    expect(screen.getByText('k8s-cluster')).toBeInTheDocument();
  });

  // What `openshell gateway info` lists under "Extensions": the configured
  // name and kind, the implementation with its version and protocol, what it
  // can do and what it needs from the gateway.
  it('displays the extensions the gateway negotiated', () => {
    const info: GatewayInfo = {
      status: 'HEALTHY',
      gatewayVersion: '0.1.2',
      computeDrivers: [{ name: 'podman', driverName: 'podman' }],
      extensions: [
        {
          kind: 'COMPUTE_DRIVER',
          configuredName: 'podman',
          implementationName: 'example-driver',
          implementationVersion: '0.1.2',
          protocolMajor: 1,
          protocolMinor: 3,
          supportedCapabilities: ['capability-a', 'capability-b'],
          requiredCapabilities: ['gateway-capability'],
        },
        {
          kind: 'CREDENTIAL_DRIVER',
          configuredName: 'vault',
          protocolMajor: 2,
          protocolMinor: 0,
        },
      ],
    };
    mockUseGatewayInfo.mockReturnValue(answered(info));
    renderPage();

    expect(screen.getByTestId('gateway-extensions-count')).toHaveTextContent(
      '2',
    );

    const card = within(screen.getByTestId('gateway-extensions-card'));
    expect(
      card.getAllByRole('columnheader').map((header) => header.textContent),
    ).toEqual([
      'Name',
      'Kind',
      'Implementation',
      'Protocol',
      'Capabilities',
      'Requires from gateway',
    ]);
    const rows = card
      .getAllByRole('row')
      .slice(1)
      .map((row) =>
        within(row)
          .getAllByRole('cell')
          .map((cell) => cell.textContent),
      );
    expect(rows).toEqual([
      [
        'podman',
        'Compute driver',
        'example-driver 0.1.2',
        '1.3',
        'capability-acapability-b',
        'gateway-capability',
      ],
      ['vault', 'Credential driver', '-', '2.0', '-', '-'],
    ]);
  });

  it('names every extension kind, and shows one it does not know as sent', () => {
    const kinds = [
      ['COMPUTE_DRIVER', 'Compute driver'],
      ['CREDENTIAL_DRIVER', 'Credential driver'],
      ['GATEWAY_INTERCEPTOR', 'Gateway interceptor'],
      ['SUPERVISOR_MIDDLEWARE', 'Supervisor middleware'],
      ['UNSPECIFIED', 'Unspecified'],
      ['SOMETHING_NEW', 'SOMETHING_NEW'],
    ];
    mockUseGatewayInfo.mockReturnValue(
      answered({
        status: 'HEALTHY',
        gatewayVersion: '0.1.2',
        computeDrivers: [],
        extensions: kinds.map(([kind], index) => ({
          kind,
          configuredName: `extension-${index}`,
          protocolMajor: 1,
          protocolMinor: 0,
        })),
      }),
    );
    renderPage();

    for (const [index, [, label]] of kinds.entries()) {
      const row = screen.getByText(`extension-${index}`).closest('tr');
      expect(row).toHaveTextContent(label);
    }
  });

  // A gateway without extensions, and a response without the field, both
  // leave the card saying so instead of breaking the page.
  it.each([
    ['an empty list', []],
    ['no extensions field', undefined],
  ])('shows that none were reported for %s', (_name, extensions) => {
    mockUseGatewayInfo.mockReturnValue(
      answered({
        status: 'HEALTHY',
        gatewayVersion: '0.1.0',
        computeDrivers: [],
        extensions,
      }),
    );
    renderPage();

    expect(screen.getByTestId('gateway-extensions-count')).toHaveTextContent(
      '0',
    );
    expect(
      within(screen.getByTestId('gateway-extensions-card')).getByText(
        'No extensions reported',
      ),
    ).toBeInTheDocument();
  });

  it('shows empty driver message when none reported', () => {
    const info: GatewayInfo = {
      status: 'HEALTHY',
      gatewayVersion: '0.0.92',
      computeDrivers: [],
    };
    mockUseGatewayInfo.mockReturnValue(answered(info));
    renderPage();
    expect(screen.getByText('No compute drivers reported')).toBeInTheDocument();
  });
});
