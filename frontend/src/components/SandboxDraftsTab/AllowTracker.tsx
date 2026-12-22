import { Alert, AlertActionCloseButton, Spinner } from '@patternfly/react-core';

import { POLICY_PENDING_WATCH_MS, useSandboxPolicy } from '../../api/policy';
import { useI18n } from '../../i18n';

export type AllowedChange = {
  // The policy revision the approval wrote.
  version: number;
  // "curl → pypi.org:443", what was allowed.
  what: string;
  // When this view saw the approval go through, on the browser's clock.
  sinceMs: number;
};

type AllowTrackerProps = {
  workspace: string;
  sandboxName: string;
  change: AllowedChange;
  onClose: () => void;
};

// What happened to an approval after the gateway took it. The revision it
// wrote waits for the sandbox to load it, and only then does the blocked
// request go through: `openshell policy update --wait` waits for the same
// thing. The sandbox's policy is re-read quickly while its latest revision is
// pending (useSandboxPolicy), so this settles by itself.
const AllowTracker: React.FC<AllowTrackerProps> = ({
  workspace,
  sandboxName,
  change,
  onClose,
}) => {
  const { t } = useI18n('sandboxes');
  const policy = useSandboxPolicy(workspace, sandboxName);
  const close = <AlertActionCloseButton onClose={onClose} />;
  const revision = policy.data?.revisions.find(
    (r) => r.version === change.version,
  );
  const activeVersion = policy.data?.activeVersion ?? 0;
  const words = { what: change.what, version: change.version };

  // A later revision that loaded carries this one's rule with it.
  if (revision?.status === 'LOADED' || activeVersion >= change.version) {
    return (
      <Alert
        variant="success"
        isInline
        title={t('drafts.allow.loadedTitle', words)}
        actionClose={close}
        data-testid="allow-tracker-loaded"
      >
        {t('drafts.allow.loadedBody', words)}
      </Alert>
    );
  }
  if (revision?.status === 'FAILED') {
    return (
      <Alert
        variant="danger"
        isInline
        title={t('drafts.allow.failedTitle', words)}
        actionClose={close}
        data-testid="allow-tracker-failed"
      >
        {t('drafts.allow.failedBody', {
          ...words,
          reason: revision.loadError || t('drafts.allow.noReason'),
          active: activeVersion || '-',
        })}
      </Alert>
    );
  }
  if (Date.now() - change.sinceMs > POLICY_PENDING_WATCH_MS) {
    return (
      <Alert
        variant="warning"
        isInline
        title={t('drafts.allow.slowTitle', words)}
        actionClose={close}
        data-testid="allow-tracker-slow"
      >
        {t('drafts.allow.slowBody', words)}
      </Alert>
    );
  }
  return (
    <Alert
      variant="info"
      isInline
      customIcon={<Spinner size="md" aria-label={t('drafts.allow.loading')} />}
      title={t('drafts.allow.pendingTitle', words)}
      actionClose={close}
      data-testid="allow-tracker-pending"
    >
      {t('drafts.allow.pendingBody', words)}
    </Alert>
  );
};

export default AllowTracker;
