import React from 'react';
import { render, screen } from '@testing-library/react';
import GatewayHealthAlert, {
  gatewayHealthStateOf,
} from '../GatewayHealthAlert';
import type { GatewayCompatibilityInfo } from '../../types';

jest.mock('../../api/gateway', () => ({
  useGatewayCompatibility: jest.fn(),
}));

import { useGatewayCompatibility } from '../../api/gateway';
const mockUseGatewayCompatibility = useGatewayCompatibility as jest.Mock;

// An error as the API client throws it: the BFF's message, with the HTTP
// status and the BFF's code.
const apiError = (status: number, code: string, message: string) =>
  Object.assign(new Error(message), { status, code });

const unreachable = apiError(
  502,
  'gateway_unavailable',
  'OpenShell gateway is unreachable',
);

const answer = (healthy?: boolean): GatewayCompatibilityInfo => ({
  gatewayVersion: '0.1.2',
  ...(healthy === undefined ? {} : { healthy }),
  compatibility: { status: 'supported' },
});

const serve = (query: {
  data?: GatewayCompatibilityInfo;
  isError?: boolean;
  error?: unknown;
}) =>
  mockUseGatewayCompatibility.mockReturnValue({
    isLoading: false,
    isError: false,
    error: null,
    data: undefined,
    ...query,
  });

describe('gatewayHealthStateOf', () => {
  it.each([
    ['the gateway answered healthy', { data: answer(true) }, 'healthy'],
    [
      'the gateway answered something other than healthy',
      { data: answer(false) },
      'notHealthy',
    ],
    ['the BFF reported no health', { data: answer() }, 'unknown'],
    ['there is no answer yet', {}, undefined],
    [
      'the gateway did not answer the BFF',
      { isError: true, error: unreachable },
      'unreachable',
    ],
    [
      'the BFF itself did not answer',
      { isError: true, error: new TypeError('Failed to fetch') },
      'unknown',
    ],
    [
      'the BFF answered with an error of its own',
      { isError: true, error: apiError(500, 'internal', 'internal error') },
      'unknown',
    ],
    [
      'the BFF is behind a gateway that timed out',
      { isError: true, error: apiError(504, '', 'Request failed (504)') },
      'unreachable',
    ],
    [
      'the BFF is not ready',
      { isError: true, error: apiError(503, 'not_ready', 'not ready') },
      'unreachable',
    ],
  ])('reads %s', (_name, query, state) => {
    expect(
      gatewayHealthStateOf({ isError: false, error: null, ...query }),
    ).toBe(state);
  });

  // React Query keeps the last answer when a refresh fails. That answer is
  // from before the gateway went away and must not be what is shown.
  it.each([
    [unreachable, 'unreachable'],
    [new TypeError('Failed to fetch'), 'unknown'],
  ])(
    'does not go on reading healthy from an answer that is stale (%s)',
    (error, state) => {
      expect(
        gatewayHealthStateOf({ isError: true, error, data: answer(true) }),
      ).toBe(state);
    },
  );
});

describe('GatewayHealthAlert', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    [
      'unreachable',
      { isError: true, error: unreachable },
      "Can't reach the OpenShell gateway",
      'pf-m-danger',
    ],
    [
      'notHealthy',
      { data: answer(false) },
      "The OpenShell gateway isn't healthy",
      'pf-m-warning',
    ],
  ])('says so when the gateway is %s', (state, query, title, variant) => {
    serve(query);
    render(<GatewayHealthAlert />);

    const alert = screen.getByTestId('gateway-health-alert');
    expect(alert).toHaveAttribute('data-state', state);
    expect(alert).toHaveTextContent(title);
    expect(alert).toHaveClass(variant);
  });

  it('says the gateway is unreachable even while it still holds an older healthy answer', () => {
    serve({ isError: true, error: unreachable, data: answer(true) });
    render(<GatewayHealthAlert />);

    expect(screen.getByTestId('gateway-health-alert')).toHaveAttribute(
      'data-state',
      'unreachable',
    );
  });

  // A healthy gateway is not worth a word on every page, and nothing is
  // known while there is no answer, or when the BFF itself did not answer.
  it.each([
    ['healthy', { data: answer(true) }],
    ['not answered yet', {}],
    ['unknown', { data: answer() }],
    [
      'behind a BFF that did not answer',
      { isError: true, error: new TypeError('Failed to fetch') },
    ],
  ])('says nothing when the gateway is %s', (_name, query) => {
    serve(query);
    render(<GatewayHealthAlert />);

    expect(
      screen.queryByTestId('gateway-health-alert'),
    ).not.toBeInTheDocument();
  });

  // A live region only announces what is put into it after it exists, so it
  // is there before there is anything to say, and stays.
  it('announces a change through a live region that is always there', () => {
    serve({ data: answer(true) });
    const { rerender } = render(<GatewayHealthAlert />);
    const region = screen.getByTestId('gateway-health-region');
    expect(
      screen.queryByTestId('gateway-health-alert'),
    ).not.toBeInTheDocument();

    serve({ isError: true, error: unreachable, data: answer(true) });
    rerender(<GatewayHealthAlert />);
    expect(screen.getByTestId('gateway-health-region')).toBe(region);
    expect(region).toContainElement(screen.getByTestId('gateway-health-alert'));

    serve({ data: answer(true) });
    rerender(<GatewayHealthAlert />);
    expect(screen.getByTestId('gateway-health-region')).toBe(region);
    expect(
      screen.queryByTestId('gateway-health-alert'),
    ).not.toBeInTheDocument();
  });
});
