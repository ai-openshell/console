import {
  Alert,
  Bullseye,
  Button,
  Content,
  Flex,
  FlexItem,
  Label,
  PageSection,
  Spinner,
  Title,
} from '@patternfly/react-core';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';

import { useFeatureFlags } from '../api/auth';
import type { ApiError } from '../api/client';
import { useWorkspace, useWorkspaceServices } from '../api/workspaces';
import PhaseLabel from '../components/PhaseLabel';
import ProfilesTab from '../components/provider/ProfilesTab';
import RefreshErrorAlert, {
  isRefreshError,
} from '../components/RefreshErrorAlert';
import WorkspaceServices from '../components/WorkspaceServices';
import TemplatesTab from '../components/TemplatesTab';
import WorkspaceProposals from '../components/WorkspaceProposals';
import { useSlots } from '../slots';
import MemberListPage from './MemberListPage';
import ProviderListPage from './ProviderListPage';
import SandboxListPage from './SandboxListPage';
import type { CredentialInputSlot } from '../types';

// The things of a workspace, each a page of its own under the workspace
// that the navigation is in.
export type WorkspaceSection =
  | 'sandboxes'
  | 'providers'
  | 'profiles'
  | 'proposals'
  | 'templates'
  | 'services'
  | 'members';

const SECTIONS: Record<WorkspaceSection, { title: string; intro: string }> = {
  sandboxes: {
    title: 'Sandboxes',
    intro:
      "Secure environments for agents and tools. Each reaches only what it's allowed to.",
  },
  providers: {
    title: 'Providers',
    intro: 'The credentials sandboxes use to reach models and services.',
  },
  profiles: {
    title: 'Provider profiles',
    intro:
      "What a provider is made from: the keys its credential holds, the hosts it may reach and the programs allowed to use it. This workspace's own, and the platform's.",
  },
  proposals: {
    title: 'Proposals',
    intro:
      'Policy changes sandboxes asked for when something was blocked, waiting to be approved or rejected.',
  },
  templates: {
    title: 'Templates',
    intro:
      'Reusable sandbox setups: an image, a command, an environment and resources.',
  },
  services: {
    title: 'Services',
    intro: 'Ports that sandboxes expose.',
  },
  members: {
    title: 'Members',
    intro: 'Who can use this workspace, and in which role.',
  },
};

type WorkspaceDetailPageProps = {
  workspace: string;
  // Which of the workspace's things the page shows.
  section?: WorkspaceSection;
  onSelectSandbox?: (name: string) => void;
  onViewSandbox?: (name: string, tab?: string) => void;
  onSelectProvider?: (name: string) => void;
  renderCredentialInput?: CredentialInputSlot;
};

const WorkspaceDetailPage: React.FC<WorkspaceDetailPageProps> = ({
  workspace,
  section = 'sandboxes',
  onSelectSandbox,
  onViewSandbox,
  onSelectProvider,
  renderCredentialInput,
}) => {
  const slots = useSlots();
  const resolvedCredentialInput =
    renderCredentialInput ?? slots.credentialInput;
  const workspaceQuery = useWorkspace(workspace);
  const features = useFeatureFlags();
  const services = useWorkspaceServices(workspace, {
    enabled: features.services && section === 'services',
  });
  const navigate = useNavigate();
  // Profiles were once a tab of Providers (?tab=profiles); a link to that
  // still opens them.
  const [searchParams] = useSearchParams();
  const legacyProfilesTab =
    section === 'providers' && searchParams.get('tab') === 'profiles';

  // A service endpoint is exposed and deleted on its sandbox's Services tab.
  const viewSandboxServices = (name: string) => {
    if (onViewSandbox) {
      onViewSandbox(name, 'services');
    } else {
      navigate(`/workspaces/${workspace}/sandboxes/${name}?tab=services`);
    }
  };

  if (legacyProfilesTab) {
    return (
      <Navigate
        to={`/workspaces/${encodeURIComponent(workspace)}/profiles`}
        replace
      />
    );
  }

  if (workspaceQuery.isLoading) {
    return (
      <PageSection>
        <Bullseye>
          <Spinner aria-label="Loading workspace" />
        </Bullseye>
      </PageSection>
    );
  }

  // The workspace is re-read while the page is open. Only a first load that
  // failed takes the page: every tab below, and any dialog open in one, lives
  // in this component, and a refresh that did not get through must not throw
  // them away. It is reported above the details instead.
  const refreshFailed = isRefreshError(workspaceQuery);
  // The gateway refuses a workspace to someone who is not its member, with
  // an instruction for the CLI. Retrying cannot help; a platform admin can.
  const notMember =
    workspaceQuery.isError &&
    !refreshFailed &&
    (workspaceQuery.error as ApiError | null)?.status === 403;
  if (notMember) {
    return (
      <PageSection>
        <Alert
          variant="warning"
          title={`You're not a member of ${workspace}`}
          data-testid="workspace-not-member"
        >
          <Content component="p">
            Ask a platform admin to add you under Members in this workspace.
            Send them your subject ID: copy it from the user menu (Copy my
            subject ID).
          </Content>
          <Content component="small">
            The gateway said: {(workspaceQuery.error as Error).message}
          </Content>
        </Alert>
      </PageSection>
    );
  }
  if (workspaceQuery.isError && !refreshFailed) {
    return (
      <PageSection>
        <Alert
          variant="danger"
          title={`Couldn't load workspace ${workspace}`}
          actionLinks={
            <Button variant="link" onClick={() => workspaceQuery.refetch()}>
              Retry
            </Button>
          }
        >
          {(workspaceQuery.error as Error).message}
        </Alert>
      </PageSection>
    );
  }

  const { title, intro } = SECTIONS[section];
  const details = workspaceQuery.data;

  return (
    <>
      <PageSection>
        {refreshFailed && (
          <RefreshErrorAlert
            title={`Couldn't refresh workspace ${workspace}`}
            error={workspaceQuery.error}
            onRetry={() => workspaceQuery.refetch()}
            className="pf-v6-u-mb-md"
            data-testid="workspace-refresh-error"
          />
        )}
        <Flex
          alignItems={{ default: 'alignItemsCenter' }}
          gap={{ default: 'gapMd' }}
        >
          <FlexItem>
            <Title headingLevel="h1" data-testid="workspace-section-title">
              {title}
            </Title>
          </FlexItem>
          <FlexItem>
            <Label isCompact variant="outline" data-testid="workspace-name">
              {workspace}
            </Label>
          </FlexItem>
          {details && details.phase !== 'ACTIVE' && (
            <FlexItem>
              <PhaseLabel phase={details.phase} />
            </FlexItem>
          )}
        </Flex>
        <Content component="p">{intro}</Content>
      </PageSection>
      <PageSection>
        {section === 'sandboxes' && (
          <SandboxListPage
            workspace={workspace}
            onSelect={onSelectSandbox}
            onViewSandbox={onViewSandbox}
          />
        )}
        {section === 'providers' && (
          <ProviderListPage
            workspace={workspace}
            onSelect={onSelectProvider}
            renderCredentialInput={resolvedCredentialInput}
          />
        )}
        {section === 'profiles' && <ProfilesTab workspace={workspace} />}
        {section === 'proposals' && (
          <WorkspaceProposals workspace={workspace} />
        )}
        {section === 'templates' && <TemplatesTab workspace={workspace} />}
        {section === 'services' && (
          <WorkspaceServices
            workspace={workspace}
            query={services}
            onSelectSandbox={viewSandboxServices}
          />
        )}
        {section === 'members' && <MemberListPage workspace={workspace} />}
      </PageSection>
    </>
  );
};

export default WorkspaceDetailPage;
