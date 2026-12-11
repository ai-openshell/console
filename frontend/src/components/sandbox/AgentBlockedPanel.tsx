import {
  Alert,
  Button,
  DataList,
  DataListAction,
  DataListCell,
  DataListItem,
  DataListItemCells,
  DataListItemRow,
} from '@patternfly/react-core';
import { Link } from 'react-router-dom';

import { useApproveDraftChunk } from '../../api/policy';
import { proposalHeadline } from '../SandboxDraftsTab/proposalWords';
import type { PolicyChunk } from '../../types';

type AgentBlockedPanelProps = {
  workspace: string;
  sandboxName: string;
  agentName: string;
  chunks: PolicyChunk[];
};

// The prover's verdict on a rule that adds no risk it can see. Only such a
// proposal is allowed from here, in one click; anything with findings, notes
// or an error is decided on the Proposals tab, where they are shown.
const CLEAN = 'prover: no new findings';

const canAllowHere = (chunk: PolicyChunk): boolean =>
  (chunk.validationResult ?? '').trim() === CLEAN &&
  !(chunk.applicationError ?? '').trim() &&
  !(chunk.securityNotes ?? '').trim();

// What an agent was blocked from, beside the terminal it runs in. An agent
// that cannot reach something stops or complains in the terminal; the gateway
// has turned each blocked connection into a proposal, and this puts them next
// to the complaint, so that the policy is learned where it bites.
const AgentBlockedPanel: React.FC<AgentBlockedPanelProps> = ({
  workspace,
  sandboxName,
  agentName,
  chunks,
}) => {
  const approve = useApproveDraftChunk(workspace, sandboxName);
  const pending = chunks.filter((chunk) => chunk.status === 'pending');
  if (pending.length === 0) return null;

  return (
    <Alert
      variant="warning"
      isInline
      title={`${agentName} was blocked from ${pending.length === 1 ? 'an endpoint' : `${pending.length} endpoints`}`}
      data-testid="agent-blocked"
    >
      Allow what it needs, then start it again. Anything else stays blocked.
      <DataList
        aria-label={`What ${agentName} was blocked from`}
        isCompact
        className="pf-v6-u-mt-sm"
      >
        {pending.map((chunk) => {
          const headline = proposalHeadline(chunk);
          return (
            <DataListItem key={chunk.id}>
              <DataListItemRow>
                <DataListItemCells
                  dataListCells={[
                    <DataListCell key="what">
                      <span className="pf-v6-u-font-family-monospace">
                        {headline.program ?? 'A binary'}
                      </span>{' '}
                      → {headline.target ?? 'an endpoint'}
                    </DataListCell>,
                  ]}
                />
                <DataListAction
                  id={`agent-blocked-${chunk.id}-action`}
                  aria-labelledby={`agent-blocked-${chunk.id}-action`}
                  aria-label="Decide"
                >
                  {canAllowHere(chunk) ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      isLoading={
                        approve.isPending &&
                        approve.variables?.chunkId === chunk.id
                      }
                      isDisabled={approve.isPending}
                      onClick={() =>
                        approve.mutate({
                          chunkId: chunk.id,
                          reviewToken: chunk.reviewToken,
                        })
                      }
                      data-testid={`agent-blocked-allow-${chunk.id}`}
                    >
                      Allow
                    </Button>
                  ) : (
                    <Link
                      to={`/workspaces/${workspace}/sandboxes/${sandboxName}?tab=proposals`}
                      data-testid={`agent-blocked-review-${chunk.id}`}
                    >
                      Review
                    </Link>
                  )}
                </DataListAction>
              </DataListItemRow>
            </DataListItem>
          );
        })}
      </DataList>
      {approve.isError && (
        <Alert
          variant="danger"
          isInline
          isPlain
          className="pf-v6-u-mt-sm"
          title="Couldn't allow it"
          data-testid="agent-blocked-error"
        >
          {(approve.error as Error).message}
        </Alert>
      )}
    </Alert>
  );
};

export default AgentBlockedPanel;
