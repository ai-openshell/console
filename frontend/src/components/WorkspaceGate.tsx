import {
  Alert,
  Bullseye,
  Button,
  Content,
  PageSection,
  Spinner,
} from '@patternfly/react-core';

import type { ApiError } from '../api/client';
import { useWorkspace } from '../api/workspaces';
import { useI18n } from '../i18n';
import { isRefreshError } from './RefreshErrorAlert';

type WorkspaceGateProps = {
  workspace: string;
  children: React.ReactNode;
};

// Reads the workspace before any page of it: a section, or the create-sandbox
// wizard. Someone who is not a member is told so and how to become one,
// instead of being handed a page whose every request the gateway refuses.
// Only a first load that failed takes the page: a refresh that did not get
// through must not throw away what the page holds (a filter, an open dialog,
// a half-filled form), so the page reports that itself.
const WorkspaceGate: React.FC<WorkspaceGateProps> = ({
  workspace,
  children,
}) => {
  const { t } = useI18n('workspaces');
  const workspaceQuery = useWorkspace(workspace);

  if (workspaceQuery.isLoading) {
    return (
      <PageSection>
        <Bullseye>
          <Spinner aria-label={t('access.loading')} />
        </Bullseye>
      </PageSection>
    );
  }
  if (workspaceQuery.isError && !isRefreshError(workspaceQuery)) {
    const error = workspaceQuery.error as ApiError;
    // The gateway refuses a workspace to someone who is not its member, with
    // an instruction for the CLI. Retrying cannot help; a platform admin can.
    if (error.status === 403) {
      return (
        <PageSection>
          <Alert
            variant="warning"
            title={t('access.notMember.title', { workspace })}
            data-testid="workspace-not-member"
          >
            <Content component="p">{t('access.notMember.body')}</Content>
            <Content component="small">
              {t('access.notMember.gatewaySaid', { message: error.message })}
            </Content>
          </Alert>
        </PageSection>
      );
    }
    return (
      <PageSection>
        <Alert
          variant="danger"
          title={t('access.loadFailed', { workspace })}
          data-testid="workspace-load-error"
          actionLinks={
            <Button variant="link" onClick={() => workspaceQuery.refetch()}>
              {t('access.retry')}
            </Button>
          }
        >
          {error.message}
        </Alert>
      </PageSection>
    );
  }
  return <>{children}</>;
};

export default WorkspaceGate;
