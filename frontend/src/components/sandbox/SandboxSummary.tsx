import {
  Button,
  DescriptionList,
  DescriptionListDescription,
  DescriptionListGroup,
  DescriptionListTerm,
  Label,
  LabelGroup,
} from '@patternfly/react-core';

import { useI18n } from '../../i18n';
import type { DraftSandboxSummary, PolicySource } from '../../types';

type SandboxSummaryProps = {
  sandboxName: string;
  providers: string[];
  // The revision of its own policy the sandbox has loaded (0: none yet).
  policyVersion: number;
  // Where the policy the sandbox enforces comes from, once read. While a
  // gateway-global policy is set, it and not the sandbox's own is enforced.
  policySource?: PolicySource;
  globalPolicyVersion?: number;
  // The proposals waiting for a decision. Undefined when there are none;
  // left out entirely (showProposals false) when the feature is off.
  draftSummary?: DraftSandboxSummary;
  showProposals: boolean;
  onOpenTab: (tab: string) => void;
};

// Three things worth knowing about a sandbox before choosing a tab: what it
// can use, whose policy it enforces, and what is waiting for a decision. Each
// leads to the tab that says more.
const SandboxSummary: React.FC<SandboxSummaryProps> = ({
  sandboxName,
  providers,
  policyVersion,
  policySource,
  globalPolicyVersion,
  draftSummary,
  showProposals,
  onOpenTab,
}) => {
  const { t } = useI18n('sandboxes');
  const policyText =
    policySource === 'GLOBAL'
      ? globalPolicyVersion
        ? t('summary.policyGlobal', { version: globalPolicyVersion })
        : t('summary.policyGlobalNoVersion')
      : policyVersion
        ? t('summary.policySandbox', { version: policyVersion })
        : t('summary.policySandboxNone');
  const pending = draftSummary?.unavailable
    ? 0
    : (draftSummary?.pendingCount ?? 0);

  const link = (tab: string, children: React.ReactNode, testId: string) => (
    <Button
      variant="link"
      isInline
      onClick={() => onOpenTab(tab)}
      data-testid={testId}
    >
      {children}
    </Button>
  );

  return (
    <DescriptionList
      isCompact
      isHorizontal
      isAutoFit
      aria-label={t('summary.ariaLabel')}
      data-testid="sandbox-summary"
    >
      <DescriptionListGroup>
        <DescriptionListTerm>{t('summary.providers')}</DescriptionListTerm>
        <DescriptionListDescription data-testid="sandbox-summary-providers">
          {providers.length > 0 ? (
            <LabelGroup numLabels={3}>
              {providers.map((provider) => (
                <Label
                  key={provider}
                  color="teal"
                  isCompact
                  onClick={() => onOpenTab('providers')}
                >
                  {provider}
                </Label>
              ))}
            </LabelGroup>
          ) : (
            link(
              'providers',
              t('summary.noProviders'),
              'sandbox-summary-providers-link',
            )
          )}
        </DescriptionListDescription>
      </DescriptionListGroup>
      <DescriptionListGroup>
        <DescriptionListTerm>{t('summary.policy')}</DescriptionListTerm>
        <DescriptionListDescription data-testid="sandbox-summary-policy">
          {link('policy', policyText, 'sandbox-summary-policy-link')}
        </DescriptionListDescription>
      </DescriptionListGroup>
      {showProposals && (
        <DescriptionListGroup>
          <DescriptionListTerm>{t('summary.proposals')}</DescriptionListTerm>
          <DescriptionListDescription data-testid="sandbox-summary-proposals">
            {draftSummary?.unavailable ? (
              t('summary.unavailable')
            ) : pending > 0 ? (
              <Label
                color={draftSummary?.hasSecurityFlags ? 'orange' : 'blue'}
                isCompact
                onClick={() => onOpenTab('proposals')}
                data-testid={`sandbox-summary-pending-${sandboxName}`}
              >
                {draftSummary?.hasSecurityFlags
                  ? t('summary.pendingFlagged', { count: pending })
                  : t('summary.pending', { count: pending })}
              </Label>
            ) : (
              t('summary.noneWaiting')
            )}
          </DescriptionListDescription>
        </DescriptionListGroup>
      )}
    </DescriptionList>
  );
};

export default SandboxSummary;
