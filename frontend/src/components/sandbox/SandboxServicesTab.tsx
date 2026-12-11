import { useState } from 'react';
import {
  Alert,
  Bullseye,
  Button,
  Label,
  Spinner,
  Toolbar,
  ToolbarContent,
  ToolbarItem,
} from '@patternfly/react-core';
import {
  ActionsColumn,
  Table,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
} from '@patternfly/react-table';
import { ExternalLinkAltIcon } from '@patternfly/react-icons';

import { useDeleteService, useServices } from '../../api/sandboxes';
import RefreshErrorAlert, { isRefreshError } from '../RefreshErrorAlert';
import { serviceDisplayName } from '../ServiceEndpointsTable';
import ExposeServiceModal from './ExposeServiceModal';

type SandboxServicesTabProps = {
  workspace: string;
  sandboxName: string;
};

const SandboxServicesTab: React.FC<SandboxServicesTabProps> = ({
  workspace,
  sandboxName,
}) => {
  const services = useServices(workspace, sandboxName);
  const remove = useDeleteService(workspace, sandboxName);
  const [isModalOpen, setIsModalOpen] = useState(false);

  if (services.isLoading) {
    return (
      <Bullseye>
        <Spinner aria-label="Loading services" />
      </Bullseye>
    );
  }

  // The services are re-read every few seconds. A refresh that fails leaves
  // them, and an open Expose service form, as they were, with a note above;
  // only a list that never loaded is replaced by the error.
  const refreshFailed = isRefreshError(services);
  if (services.isError && !refreshFailed) {
    return (
      <Alert
        variant="danger"
        title="Couldn't load services"
        actionLinks={
          <Button variant="link" onClick={() => services.refetch()}>
            Retry
          </Button>
        }
      >
        {(services.error as Error).message}
      </Alert>
    );
  }

  const rows = services.data ?? [];

  return (
    <>
      {refreshFailed && (
        <RefreshErrorAlert
          title="Couldn't refresh services"
          error={services.error}
          onRetry={() => services.refetch()}
          className="pf-v6-u-mb-md"
          data-testid="services-refresh-error"
        />
      )}
      <Toolbar aria-label="Service actions">
        <ToolbarContent>
          <ToolbarItem>
            <Button
              onClick={() => setIsModalOpen(true)}
              data-testid="expose-service-button"
            >
              Expose service
            </Button>
          </ToolbarItem>
        </ToolbarContent>
      </Toolbar>
      {remove.isError && (
        <Alert variant="danger" isInline title="Couldn't delete the service">
          {(remove.error as Error).message}
        </Alert>
      )}
      <Table
        aria-label="Exposed services"
        variant="compact"
        data-testid="services-table"
      >
        <Thead>
          <Tr>
            <Th>Service</Th>
            <Th>Target port</Th>
            <Th>URL</Th>
            <Th>Domain</Th>
            <Th screenReaderText="Actions" />
          </Tr>
        </Thead>
        <Tbody>
          {rows.map((svc) => (
            <Tr key={svc.serviceName}>
              <Td dataLabel="Service">{serviceDisplayName(svc.serviceName)}</Td>
              <Td dataLabel="Target port">{svc.targetPort}</Td>
              <Td dataLabel="URL">
                {svc.url ? (
                  <a href={svc.url} target="_blank" rel="noopener noreferrer">
                    {svc.url} <ExternalLinkAltIcon />
                  </a>
                ) : (
                  '-'
                )}
              </Td>
              <Td dataLabel="Domain">
                {svc.domain ? <Label color="green">Enabled</Label> : '-'}
              </Td>
              <Td isActionCell>
                <ActionsColumn
                  items={[
                    {
                      title: 'Delete',
                      onClick: () => remove.mutate(svc.serviceName),
                      isDisabled: remove.isPending,
                    },
                  ]}
                />
              </Td>
            </Tr>
          ))}
          {rows.length === 0 && (
            <Tr>
              <Td colSpan={5}>No services exposed on this sandbox</Td>
            </Tr>
          )}
        </Tbody>
      </Table>

      {isModalOpen && (
        <ExposeServiceModal
          workspace={workspace}
          sandboxName={sandboxName}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </>
  );
};

export default SandboxServicesTab;
