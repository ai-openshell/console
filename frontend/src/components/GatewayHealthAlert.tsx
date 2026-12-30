import { Alert, AlertGroup } from '@patternfly/react-core';
import type { AlertProps } from '@patternfly/react-core';

import { useGatewayCompatibility } from '../api/gateway';
import type { ApiError } from '../api/client';
import { useI18n } from '../i18n';

// What can be said about the gateway's health.
//   healthy     — the gateway answered its health check with "healthy"
//   notHealthy  — it answered with anything else
//   unreachable — the BFF could not reach it
//   unknown     — the answer could not be read: the BFF itself did not answer,
//                 or it reported no health
export type GatewayHealthState =
  'healthy' | 'notHealthy' | 'unreachable' | 'unknown';

// The part of the health query that is read.
type GatewayHealthQuery = {
  data?: { healthy?: boolean };
  isError: boolean;
  error: unknown;
};

// The statuses a BFF answers with when the gateway behind it did not answer.
const UNREACHABLE_STATUSES = [502, 503, 504];

// Reads the gateway's health from the health query, or undefined while there
// is nothing to say yet.
//
// A failed request is judged before the data. React Query keeps the last
// answer when a refresh fails, and that answer is from before the failure: a
// gateway that has stopped answering must not go on being treated as healthy.
export const gatewayHealthStateOf = (
  query: GatewayHealthQuery,
): GatewayHealthState | undefined => {
  if (query.isError) {
    const status = (query.error as Partial<ApiError> | null)?.status;
    return status !== undefined && UNREACHABLE_STATUSES.includes(status)
      ? 'unreachable'
      : 'unknown';
  }
  if (!query.data) {
    return undefined;
  }
  if (query.data.healthy === undefined) {
    return 'unknown';
  }
  return query.data.healthy ? 'healthy' : 'notHealthy';
};

type GatewayHealthAlertProps = {
  /**
   * The element the alert's title is rendered as. Pass a non-heading such as
   * `div` when the alert sits above the page's `h1`.
   */
  component?: AlertProps['component'];
  /**
   * Wraps the alert when one is shown, so that nothing but an empty live
   * region is left behind when there is nothing to say.
   */
  wrapper?: (alert: React.ReactElement) => React.ReactElement;
};

// Says so, above every page and to every signed-in user, when the gateway
// cannot be reached or reports that it is not healthy. A healthy gateway is
// not worth a word on every page; the Gateway page states its status for
// platform admins.
//
// The health comes from GET /gateway/compatibility, which the BFF answers
// from the gateway's health check for anyone. Nothing is said while the
// answer is loading, or when it cannot be read: then the BFF itself is not
// answering, which every request on the page shows already.
//
// Like GatewayCompatibilityAlert, it always renders an empty live region and
// the alert appears inside it, so that a screen reader announces it when it
// arrives. AppLayout mounts it once, above the routes, so it is announced
// once per change and not again on every route change.
const GatewayHealthAlert: React.FC<GatewayHealthAlertProps> = ({
  component,
  wrapper,
}) => {
  const { t } = useI18n('common');
  const state = gatewayHealthStateOf(useGatewayCompatibility());

  // No close button: it stays until the gateway is back, and it explains the
  // errors the rest of the page shows meanwhile.
  const alert =
    state === 'unreachable' || state === 'notHealthy' ? (
      <Alert
        variant={state === 'unreachable' ? 'danger' : 'warning'}
        isInline
        component={component}
        title={t(`gatewayHealth.${state}.title`)}
        data-testid="gateway-health-alert"
        data-state={state}
      >
        {t(`gatewayHealth.${state}.body`)}
      </Alert>
    ) : null;

  // PatternFly's way to have an alert that appears later announced: an alert
  // group that is a polite live region and is in the DOM from the start.
  return (
    <AlertGroup
      isLiveRegion
      hasAnimations={false}
      data-testid="gateway-health-region"
    >
      {alert && (wrapper ? wrapper(alert) : alert)}
    </AlertGroup>
  );
};

export default GatewayHealthAlert;
