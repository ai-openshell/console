import { useState } from 'react';
import {
  Button,
  Toolbar,
  ToolbarContent,
  ToolbarItem,
} from '@patternfly/react-core';

import { useSandboxes } from '../api/sandboxes';
import type { ServiceEndpoint } from '../types';
import type { ResourceTableQuery } from './ResourceTable';
import ServiceEndpointsTable from './ServiceEndpointsTable';
import ExposeServiceModal from './sandbox/ExposeServiceModal';

type WorkspaceServicesProps = {
  workspace: string;
  query: ResourceTableQuery<ServiceEndpoint>;
  onSelectSandbox: (sandboxName: string) => void;
};

// A workspace's Services page: its endpoints, and a way to expose one without
// first going to the sandbox.
const WorkspaceServices: React.FC<WorkspaceServicesProps> = ({
  workspace,
  query,
  onSelectSandbox,
}) => {
  const [isOpen, setOpen] = useState(false);
  const sandboxes = useSandboxes(workspace);
  const names = (sandboxes.data ?? []).map((sandbox) => sandbox.metadata.name);
  const expose = (testId: string) => (
    <Button onClick={() => setOpen(true)} data-testid={testId}>
      Expose service
    </Button>
  );
  const isEmpty = !query.isLoading && (query.data ?? []).length === 0;

  return (
    <>
      {!isEmpty && (
        <Toolbar aria-label="Service actions">
          <ToolbarContent>
            <ToolbarItem>{expose('workspace-expose-service')}</ToolbarItem>
          </ToolbarContent>
        </Toolbar>
      )}
      <ServiceEndpointsTable
        query={query}
        workspace={workspace}
        onSelectSandbox={(_workspace, name) => onSelectSandbox(name)}
        emptyActions={expose('workspace-expose-service-empty')}
      />
      {isOpen && (
        <ExposeServiceModal
          workspace={workspace}
          sandboxes={names}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};

export default WorkspaceServices;
