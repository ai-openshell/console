import { useState } from 'react';
import {
  Button,
  Content,
  Label,
  LabelGroup,
  PageSection,
  Title,
} from '@patternfly/react-core';
import { useNavigate, useSearchParams } from 'react-router-dom';

import {
  useAllProviders,
  useAllServices,
  useAllTemplates,
} from '../api/allWorkspaces';
import { useFeatureFlags } from '../api/auth';
import {
  ImageReference,
  scopedName,
  workspaceOf,
} from '../components/AllWorkspaceCells';
import LabelsList from '../components/LabelsList';
import ResourceTable from '../components/ResourceTable';
import type { ResourceTableColumn } from '../components/ResourceTable';
import ServiceEndpointsTable from '../components/ServiceEndpointsTable';
import { formatAge } from '../utils/formatters';
import type { Provider, SandboxTemplate } from '../types';

type AllWorkspacesPageProps = {
  onSelectWorkspace?: (workspace: string) => void;
  // tab is the tab of the sandbox page to open, when not its first.
  onSelectSandbox?: (workspace: string, name: string, tab?: string) => void;
  onSelectProvider?: (workspace: string, name: string) => void;
};

// The providers, templates and service endpoints of every workspace on the
// gateway: `--all-workspaces` on those three CLI lists. Sandboxes are a page
// of their own. The gateway answers these for platform admins only, and its
// refusal is shown as it is. Each row names its workspace and leads to the
// workspace-scoped page for the resource, which is where it is acted on.
const AllWorkspacesPage: React.FC<AllWorkspacesPageProps> = ({
  onSelectWorkspace,
  onSelectSandbox,
  onSelectProvider,
}) => {
  const navigate = useNavigate();
  const features = useFeatureFlags();
  // The section is in the URL, so that the navigation's Providers,
  // Templates and Services entries each open theirs.
  const [searchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'providers';
  const [templateSelector, setTemplateSelector] = useState('');
  const providers = useAllProviders();
  const templates = useAllTemplates(templateSelector || undefined);
  const services = useAllServices({ enabled: features.services });

  const selectWorkspace =
    onSelectWorkspace ??
    ((workspace: string) => navigate(`/workspaces/${workspace}`));
  const selectSandbox =
    onSelectSandbox ??
    ((workspace: string, name: string, tab?: string) =>
      navigate(
        `/workspaces/${workspace}/sandboxes/${name}${tab ? `?tab=${tab}` : ''}`,
      ));
  const selectProvider =
    onSelectProvider ??
    ((workspace: string, name: string) =>
      navigate(`/workspaces/${workspace}/providers/${name}`));

  const workspaceColumn = <
    T extends { metadata: { workspace?: string; name: string } },
  >(): ResourceTableColumn<T> => ({
    title: 'Workspace',
    modifier: 'nowrap',
    render: (item) => (
      <Button
        variant="link"
        isInline
        onClick={() => selectWorkspace(workspaceOf(item))}
      >
        {workspaceOf(item)}
      </Button>
    ),
  });

  const providerColumns: ResourceTableColumn<Provider>[] = [
    workspaceColumn<Provider>(),
    {
      title: 'Name',
      modifier: 'nowrap',
      render: (provider) => (
        <Button
          variant="link"
          isInline
          onClick={() =>
            selectProvider(workspaceOf(provider), provider.metadata.name)
          }
          data-testid={`provider-link-${scopedName(provider)}`}
        >
          {provider.metadata.name}
        </Button>
      ),
    },
    {
      title: 'Type',
      render: (provider) => <Label color="purple">{provider.type}</Label>,
    },
    {
      title: 'Credentials',
      render: (provider) =>
        (provider.credentialNames ?? []).length > 0 ? (
          <LabelGroup numLabels={2}>
            {(provider.credentialNames ?? []).map((name) => (
              <Label key={name} color="grey" isCompact>
                {name}
              </Label>
            ))}
          </LabelGroup>
        ) : (
          '-'
        ),
    },
    {
      title: 'Config keys',
      render: (provider) => Object.keys(provider.config ?? {}).length,
    },
    {
      title: 'Age',
      render: (provider) => formatAge(provider.metadata.createdAtMs),
    },
  ];

  const templateColumns: ResourceTableColumn<SandboxTemplate>[] = [
    workspaceColumn<SandboxTemplate>(),
    {
      title: 'Name',
      modifier: 'nowrap',
      render: (template) => <strong>{template.metadata.name}</strong>,
    },
    {
      title: 'Image',
      modifier: 'truncate',
      render: (template) => (
        <ImageReference image={template.spec.workload?.image} />
      ),
    },
    {
      title: 'Labels',
      render: (template) => (
        <LabelsList labels={template.metadata.labels} numLabels={2} />
      ),
    },
    {
      title: 'Age',
      render: (template) => formatAge(template.metadata.createdAtMs),
    },
  ];

  // One page per section, titled as a workspace's own page is: the sidebar's
  // Providers, Templates and Services each open theirs.
  const section =
    activeTab === 'templates' || (activeTab === 'services' && features.services)
      ? activeTab
      : 'providers';
  const heading = {
    providers: {
      title: 'Providers',
      body: 'The credentials sandboxes use, in every workspace on the gateway.',
    },
    templates: {
      title: 'Templates',
      body: 'Sandbox templates, in every workspace on the gateway.',
    },
    services: {
      title: 'Services',
      body: 'Ports that sandboxes expose, in every workspace on the gateway.',
    },
  }[section];

  return (
    <>
      <PageSection>
        <Title headingLevel="h1" className="pf-v6-u-mb-sm">
          {heading.title}
        </Title>
        <Content component="p">{heading.body}</Content>
      </PageSection>
      <PageSection data-testid={`all-tab-${section}`}>
        {section === 'providers' && (
          <ResourceTable
            title="Providers"
            testId="all-providers"
            query={providers}
            columns={providerColumns}
            rowKey={scopedName}
            filterText={(provider) =>
              `${scopedName(provider)} ${provider.type}`
            }
            filterPlaceholder="Filter by workspace, name or type"
            emptyBody="No workspace on this gateway has a provider."
          />
        )}
        {section === 'templates' && (
          <ResourceTable
            title="Templates"
            testId="all-templates"
            query={templates}
            columns={templateColumns}
            rowKey={scopedName}
            filterText={scopedName}
            filterPlaceholder="Filter by workspace or name"
            emptyBody="No workspace on this gateway has a sandbox template."
            labelSelector={{
              value: templateSelector,
              onApply: setTemplateSelector,
            }}
          />
        )}
        {section === 'services' && (
          <ServiceEndpointsTable
            query={services}
            onSelectWorkspace={selectWorkspace}
            onSelectSandbox={(workspace, name) =>
              selectSandbox(workspace, name, 'services')
            }
          />
        )}
      </PageSection>
    </>
  );
};

export default AllWorkspacesPage;
