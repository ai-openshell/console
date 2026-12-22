import React from 'react';
import {
  Alert,
  Button,
  CodeBlock,
  CodeBlockCode,
  Content,
  DescriptionList,
  DescriptionListDescription,
  DescriptionListGroup,
  DescriptionListTerm,
  ExpandableSection,
  Flex,
  FlexItem,
  Label,
  LabelGroup,
  Popover,
  Stack,
  StackItem,
  TextArea,
  Timestamp,
} from '@patternfly/react-core';
import { ExpandableRowContent, Tbody, Td, Tr } from '@patternfly/react-table';

import { useI18n } from '../../i18n';
import { formatTimestamp } from '../../utils/formatters';
import {
  isSimpleRule,
  proposalChanges,
  proposalHeadline,
  proposalScope,
} from './proposalWords';
import { approvalAnnotation, chunkStatusColor, chunkStatusIcon } from './utils';
import type { useDraftActions } from './useDraftActions';
import type { PolicyChunk, PolicyUpdateResult } from '../../types';

// The number of columns the proposals table has, the expand toggle and the
// actions included.
export const draftColumns = (isWorkspaceAdmin: boolean): number =>
  isWorkspaceAdmin ? 5 : 4;

// "curl → pypi.org:443", what a proposal allows, for the note that follows
// an approval.
export const allowedWhat = (chunk: PolicyChunk): string => {
  const words = proposalHeadline(chunk);
  return words.program && words.target
    ? `${words.program} → ${words.target}`
    : chunk.ruleName || chunk.id;
};

type DraftChunkRowProps = {
  chunk: PolicyChunk;
  rowIndex: number;
  isOpen: boolean;
  isWorkspaceAdmin: boolean;
  // A gateway-global policy is in force on the sandbox. The gateway then
  // refuses the decisions that would change the sandbox's own policy.
  isGlobalPolicy?: boolean;
  onToggle: () => void;
  // Opens the rule as JSON.
  onEdit: (chunk: PolicyChunk) => void;
  // Opens the rule in the host form of the create-sandbox wizard.
  onChange: (chunk: PolicyChunk) => void;
  // The gateway took the approval and wrote this revision of the policy.
  onAllowed: (chunk: PolicyChunk, result: PolicyUpdateResult) => void;
  actions: ReturnType<typeof useDraftActions>;
  rejecting: string | null;
  rejectReason: string;
  onSetRejecting: (id: string | null) => void;
  onSetRejectReason: (reason: string) => void;
};

const DraftChunkRow: React.FC<DraftChunkRowProps> = ({
  chunk,
  rowIndex,
  isOpen,
  isWorkspaceAdmin,
  isGlobalPolicy = false,
  onToggle,
  onEdit,
  onChange,
  onAllowed,
  actions,
  rejecting,
  rejectReason,
  onSetRejecting,
  onSetRejectReason,
}) => {
  const { t } = useI18n('sandboxes');
  const { approve, reject, undo } = actions;
  const annotation = approvalAnnotation(chunk);
  // The gateway takes an approval for a pending or a rejected chunk, and a
  // rejection for a pending or an approved one. Under a gateway-global policy
  // it takes no approval at all, and no rejection of an approved chunk, whose
  // rule the rejection would take out of the sandbox's policy.
  const canApprove =
    !isGlobalPolicy &&
    (chunk.status === 'pending' || chunk.status === 'rejected');
  const canReject =
    chunk.status === 'pending' ||
    (chunk.status === 'approved' && !isGlobalPolicy);

  const headline = proposalHeadline(chunk);
  const scope = proposalScope(chunk);
  const changes = proposalChanges(chunk);
  const [isJsonOpen, setJsonOpen] = React.useState(false);
  const isAllowing =
    approve.isPending && approve.variables?.chunkId === chunk.id;
  const headlineKey =
    chunk.status === 'approved'
      ? 'drafts.headline.allowed'
      : chunk.status === 'rejected'
        ? 'drafts.headline.rejected'
        : headline.wasBlocked
          ? 'drafts.headline.blocked'
          : 'drafts.headline.asks';

  const startRejecting = () => {
    onSetRejecting(chunk.id);
    if (!isOpen) onToggle();
  };

  return (
    <Tbody isExpanded={isOpen}>
      <Tr data-testid={`draft-chunk-${chunk.id}`}>
        <Td
          expand={{
            rowIndex,
            isExpanded: isOpen,
            onToggle,
          }}
        />
        <Td dataLabel={t('drafts.columns.proposal')}>
          <Stack>
            <StackItem data-testid={`chunk-headline-${chunk.id}`}>
              {/* "curl was blocked from pypi.org:443": who asked for what,
                  which is how the person whose agent stopped thinks of it.
                  The rule's own name is in the details. */}
              {headline.target ? (
                <strong>
                  {t(headlineKey, {
                    program:
                      headline.program ?? t('drafts.headline.anyProgram'),
                    target: headline.target,
                  })}
                  {headline.moreTargets > 0 &&
                    t('drafts.headline.more', { count: headline.moreTargets })}
                </strong>
              ) : (
                chunk.ruleName || chunk.id
              )}
              {headline.wasBlocked && chunk.status === 'pending' && (
                <span
                  className="pf-v6-u-ml-sm pf-v6-u-font-size-sm pf-v6-u-text-color-subtle pf-v6-u-text-nowrap"
                  data-testid={`chunk-hits-${chunk.id}`}
                >
                  · {t('drafts.headline.times', { count: chunk.hitCount })}
                </span>
              )}
              {/* The one label that stays in the table: it marks the chunks
                  the gateway skips on an approve-all, so it has to be
                  readable without opening the row. */}
              {chunk.securityNotes && (
                <Label isCompact color="red" className="pf-v6-u-ml-sm">
                  flagged
                </Label>
              )}
            </StackItem>
            {/* What allowing admits, said before it is allowed: a proposal
                is scoped to the binary that was denied, so another binary
                asking for the same host is denied again. */}
            {scope && chunk.status === 'pending' && (
              <StackItem data-testid={`chunk-scope-${chunk.id}`}>
                <Content component="small">
                  {scope.programs.length > 0
                    ? t('drafts.scope.allows', {
                        programs: scope.programs.join(', '),
                        where: scope.where,
                      })
                    : t('drafts.scope.noPrograms')}
                </Content>
              </StackItem>
            )}
          </Stack>
        </Td>
        <Td dataLabel={t('drafts.columns.status')}>
          {chunk.status === 'rejected' && chunk.rejectionReason ? (
            <Popover
              headerContent="Rejection reason"
              bodyContent={chunk.rejectionReason}
            >
              <Button
                variant="plain"
                isInline
                aria-label={`Rejection reason for ${chunk.ruleName || chunk.id}`}
              >
                <Label
                  isCompact
                  color={chunkStatusColor(chunk.status)}
                  icon={chunkStatusIcon(chunk.status)}
                >
                  {chunk.status}
                </Label>
              </Button>
            </Popover>
          ) : (
            <Label
              isCompact
              color={chunkStatusColor(chunk.status)}
              icon={chunkStatusIcon(chunk.status)}
            >
              {chunk.status}
            </Label>
          )}
        </Td>
        <Td dataLabel={t('drafts.columns.lastSeen')}>
          <Timestamp date={new Date(chunk.lastSeenMs || chunk.createdAtMs)} />
        </Td>
        {isWorkspaceAdmin && (
          <Td isActionCell>
            <Flex flexWrap={{ default: 'nowrap' }} gap={{ default: 'gapSm' }}>
              {canApprove && (
                <FlexItem>
                  {/* With the review token the chunk was read with, which
                      pins the approval to the candidate shown here. */}
                  <Button
                    variant={
                      chunk.status === 'pending' ? 'primary' : 'secondary'
                    }
                    size="sm"
                    onClick={() =>
                      approve.mutate(
                        {
                          chunkId: chunk.id,
                          reviewToken: chunk.reviewToken,
                        },
                        { onSuccess: (result) => onAllowed(chunk, result) },
                      )
                    }
                    isDisabled={approve.isPending}
                    isLoading={isAllowing}
                    data-testid={`approve-chunk-${chunk.id}`}
                  >
                    {t('drafts.actions.allow')}
                  </Button>
                </FlexItem>
              )}
              {chunk.status === 'pending' && (
                <FlexItem>
                  {/* The wizard's host form when it can carry the rule whole;
                      the rule as JSON when it says more than the form has
                      fields for. */}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      isSimpleRule(chunk.proposedRule)
                        ? onChange(chunk)
                        : onEdit(chunk)
                    }
                    data-testid={`change-chunk-${chunk.id}`}
                  >
                    {t('drafts.actions.change')}
                  </Button>
                </FlexItem>
              )}
              {chunk.status === 'approved' && (
                <FlexItem>
                  <Button
                    variant="warning"
                    size="sm"
                    onClick={() => undo.mutate(chunk.id)}
                    isDisabled={undo.isPending}
                    isLoading={undo.isPending}
                    data-testid={`undo-chunk-${chunk.id}`}
                  >
                    Undo
                  </Button>
                </FlexItem>
              )}
              {canReject && (
                <FlexItem>
                  <Button
                    variant="secondary"
                    isDanger
                    size="sm"
                    onClick={startRejecting}
                    data-testid={`reject-chunk-${chunk.id}`}
                  >
                    Reject
                  </Button>
                </FlexItem>
              )}
            </Flex>
          </Td>
        )}
      </Tr>
      <Tr isExpanded={isOpen}>
        <Td dataLabel="Details" colSpan={draftColumns(isWorkspaceAdmin)}>
          <ExpandableRowContent>
            <Stack hasGutter>
              {isWorkspaceAdmin && canReject && rejecting === chunk.id && (
                <StackItem>
                  <Stack hasGutter>
                    {chunk.status === 'approved' && (
                      <StackItem>
                        <Content component="small">
                          Rejecting an approved proposal removes its rule from
                          the sandbox&apos;s policy, like Undo, and records the
                          reason.
                        </Content>
                      </StackItem>
                    )}
                    <StackItem>
                      <TextArea
                        aria-label="Rejection reason"
                        data-testid="reject-reason-input"
                        value={rejectReason}
                        onChange={(_event, value) => onSetRejectReason(value)}
                        placeholder="Optional reason — fed back to the in-sandbox agent"
                        rows={2}
                      />
                    </StackItem>
                    <StackItem>
                      <Button
                        variant="danger"
                        onClick={() =>
                          reject.mutate(
                            {
                              chunkId: chunk.id,
                              reason: rejectReason || undefined,
                            },
                            {
                              onSuccess: () => {
                                onSetRejecting(null);
                                onSetRejectReason('');
                              },
                            },
                          )
                        }
                        isLoading={reject.isPending}
                        isDisabled={reject.isPending}
                        data-testid="confirm-reject-chunk"
                      >
                        Confirm reject
                      </Button>{' '}
                      <Button
                        variant="link"
                        onClick={() => onSetRejecting(null)}
                      >
                        Cancel
                      </Button>
                    </StackItem>
                  </Stack>
                </StackItem>
              )}
              {chunk.applicationError && (
                <StackItem>
                  <Alert
                    variant="danger"
                    isInline
                    title="This proposal cannot be applied"
                  >
                    {chunk.applicationError}
                  </Alert>
                </StackItem>
              )}
              {changes.length > 0 && (
                <StackItem data-testid={`chunk-changes-${chunk.id}`}>
                  <Content component="h6">
                    {chunk.status === 'approved'
                      ? t('drafts.changes.titleApproved')
                      : t('drafts.changes.title')}
                  </Content>
                  {changes.map((change) => (
                    <Content
                      component="p"
                      key={`${change.kind}-${change.name}`}
                    >
                      <strong>{t(`drafts.changes.${change.kind}`)}</strong>{' '}
                      {change.endpoints.join('; ') || change.name}
                      <br />
                      <Content component="small">
                        {change.programs.length > 0
                          ? t('drafts.changes.from', {
                              programs: change.programs.join(', '),
                            })
                          : t('drafts.changes.fromNone')}
                      </Content>
                    </Content>
                  ))}
                </StackItem>
              )}
              <StackItem>
                <DescriptionList
                  isCompact
                  isHorizontal
                  data-testid={`chunk-details-${chunk.id}`}
                >
                  <DescriptionListGroup>
                    <DescriptionListTerm>
                      {t('drafts.details.rule')}
                    </DescriptionListTerm>
                    <DescriptionListDescription className="pf-v6-u-font-family-monospace">
                      {chunk.ruleName || '-'}
                    </DescriptionListDescription>
                  </DescriptionListGroup>
                  {chunk.rationale && (
                    <DescriptionListGroup>
                      <DescriptionListTerm>
                        {t('drafts.details.why')}
                      </DescriptionListTerm>
                      <DescriptionListDescription>
                        {chunk.rationale}
                      </DescriptionListDescription>
                    </DescriptionListGroup>
                  )}
                  <DescriptionListGroup>
                    <DescriptionListTerm>
                      {t('drafts.details.confidence')}
                    </DescriptionListTerm>
                    <DescriptionListDescription>
                      {chunk.confidence.toFixed(2)}
                    </DescriptionListDescription>
                  </DescriptionListGroup>
                  {/* What the row used to carry beside the rule name, less
                      the security flag, which stays in the table. */}
                  {(annotation || chunk.stage) && (
                    <DescriptionListGroup>
                      <DescriptionListTerm>
                        {t('drafts.chunk.labels')}
                      </DescriptionListTerm>
                      <DescriptionListDescription>
                        <LabelGroup numLabels={2}>
                          {annotation && (
                            <Label
                              isCompact
                              color={annotation.color}
                              data-testid={`chunk-annotation-${chunk.id}`}
                            >
                              {annotation.label}
                            </Label>
                          )}
                          {chunk.stage && (
                            <Label isCompact>{chunk.stage}</Label>
                          )}
                        </LabelGroup>
                      </DescriptionListDescription>
                    </DescriptionListGroup>
                  )}
                  {chunk.securityNotes && (
                    <DescriptionListGroup>
                      <DescriptionListTerm>
                        {t('drafts.chunk.securityNotes')}
                      </DescriptionListTerm>
                      <DescriptionListDescription>
                        {/* The same label the row carries, repeated against
                            the note it stands for: the table says which
                            proposals are flagged, this says what the flag
                            was raised about. */}
                        <Flex
                          gap={{ default: 'gapSm' }}
                          alignItems={{ default: 'alignItemsFlexStart' }}
                          flexWrap={{ default: 'nowrap' }}
                        >
                          <FlexItem>
                            <Label isCompact color="red">
                              flagged
                            </Label>
                          </FlexItem>
                          <FlexItem>{chunk.securityNotes}</FlexItem>
                        </Flex>
                      </DescriptionListDescription>
                    </DescriptionListGroup>
                  )}
                  {annotation && (
                    <DescriptionListGroup>
                      <DescriptionListTerm>Review</DescriptionListTerm>
                      <DescriptionListDescription>
                        {annotation.detail}
                      </DescriptionListDescription>
                    </DescriptionListGroup>
                  )}
                  {chunk.status === 'rejected' && chunk.rejectionReason && (
                    <DescriptionListGroup>
                      <DescriptionListTerm>Guidance</DescriptionListTerm>
                      <DescriptionListDescription>
                        {chunk.rejectionReason}
                      </DescriptionListDescription>
                    </DescriptionListGroup>
                  )}
                  {chunk.binary && (
                    <DescriptionListGroup>
                      <DescriptionListTerm>Binary</DescriptionListTerm>
                      <DescriptionListDescription className="pf-v6-u-font-family-monospace">
                        {chunk.binary}
                      </DescriptionListDescription>
                    </DescriptionListGroup>
                  )}
                  <DescriptionListGroup>
                    <DescriptionListTerm>Denied</DescriptionListTerm>
                    <DescriptionListDescription>
                      {chunk.hitCount}{' '}
                      {chunk.hitCount === 1 ? 'connection' : 'connections'}
                      {(chunk.firstSeenMs || chunk.lastSeenMs) &&
                        ` (first ${formatTimestamp(chunk.firstSeenMs)} / last ${formatTimestamp(chunk.lastSeenMs)})`}
                    </DescriptionListDescription>
                  </DescriptionListGroup>
                  {chunk.decidedAtMs ? (
                    <DescriptionListGroup>
                      <DescriptionListTerm>Decided</DescriptionListTerm>
                      <DescriptionListDescription>
                        {formatTimestamp(chunk.decidedAtMs)}
                      </DescriptionListDescription>
                    </DescriptionListGroup>
                  ) : null}
                  {chunk.validationResult && (
                    <DescriptionListGroup>
                      <DescriptionListTerm>Prover</DescriptionListTerm>
                      <DescriptionListDescription>
                        {chunk.validationResult}
                      </DescriptionListDescription>
                    </DescriptionListGroup>
                  )}
                  {chunk.supersedesChunkId && (
                    <DescriptionListGroup>
                      <DescriptionListTerm>Replaces</DescriptionListTerm>
                      <DescriptionListDescription className="pf-v6-u-font-family-monospace">
                        {chunk.supersedesChunkId}
                      </DescriptionListDescription>
                    </DescriptionListGroup>
                  )}
                  {(chunk.denialSummaryIds?.length ?? 0) > 0 && (
                    <DescriptionListGroup>
                      <DescriptionListTerm>
                        Denial summaries
                      </DescriptionListTerm>
                      <DescriptionListDescription className="pf-v6-u-font-family-monospace">
                        {chunk.denialSummaryIds?.join(', ')}
                      </DescriptionListDescription>
                    </DescriptionListGroup>
                  )}
                  {chunk.candidateEffectivePolicyHash && (
                    <DescriptionListGroup>
                      <DescriptionListTerm>
                        Candidate policy
                      </DescriptionListTerm>
                      <DescriptionListDescription className="pf-v6-u-font-family-monospace">
                        {chunk.candidateEffectivePolicyHash.slice(0, 12)}
                      </DescriptionListDescription>
                    </DescriptionListGroup>
                  )}
                  <DescriptionListGroup>
                    <DescriptionListTerm>Chunk</DescriptionListTerm>
                    <DescriptionListDescription className="pf-v6-u-font-family-monospace">
                      {chunk.id}
                    </DescriptionListDescription>
                  </DescriptionListGroup>
                </DescriptionList>
              </StackItem>
              {chunk.proposedRule && (
                <StackItem>
                  <ExpandableSection
                    toggleText={t('drafts.actions.ruleJson')}
                    isExpanded={isJsonOpen}
                    onToggle={(_event, open) => setJsonOpen(open)}
                    data-testid={`chunk-json-${chunk.id}`}
                  >
                    <CodeBlock
                      actions={
                        isWorkspaceAdmin && chunk.status === 'pending' ? (
                          <Button
                            variant="link"
                            isInline
                            onClick={() => onEdit(chunk)}
                            data-testid={`edit-chunk-${chunk.id}`}
                          >
                            {t('drafts.actions.editJson')}
                          </Button>
                        ) : undefined
                      }
                    >
                      <CodeBlockCode>
                        {JSON.stringify(chunk.proposedRule, null, 2)}
                      </CodeBlockCode>
                    </CodeBlock>
                  </ExpandableSection>
                </StackItem>
              )}
            </Stack>
          </ExpandableRowContent>
        </Td>
      </Tr>
    </Tbody>
  );
};

export default DraftChunkRow;
