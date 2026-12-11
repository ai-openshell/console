import { useMemo, useState } from 'react';
import {
  ActionGroup,
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Content,
  DescriptionList,
  DescriptionListDescription,
  DescriptionListGroup,
  DescriptionListTerm,
  Form,
  FormGroup,
  FormHelperText,
  Gallery,
  HelperText,
  HelperTextItem,
  Label,
  LabelGroup,
  PageSection,
  ProgressStep,
  ProgressStepper,
  Spinner,
  TextInput,
  Title,
} from '@patternfly/react-core';
import { useQueryClient } from '@tanstack/react-query';

import {
  offeredStarters,
  agentFromStarter,
  agentFromTemplate,
  shellWords,
  starterFor,
  templateForStarter,
  upstreamProfileText,
  type Agent,
} from '../agents/agents';
import { UPSTREAM_PROFILE_RELEASE } from '../utils/upstreamProfiles';
import {
  AgentStepError,
  runAgentPlan,
  sandboxRequestOf,
  stepsOf,
  type AgentPlan,
  type AgentProgress,
  type AgentStep,
} from '../agents/createAgent';
import {
  createProvider,
  importProviderProfiles,
  useProviderProfiles,
  useProviders,
} from '../api/providers';
import { useWorkspaceRole } from '../api/rbac';
import { getSandbox } from '../api/sandboxes';
import {
  createSandboxFromTemplate,
  createTemplate,
  useTemplates,
} from '../api/templates';
import { useAlerts } from '../app/AlertContext';
import AgentCredentialField, {
  recommendedProviders,
  type CredentialMode,
} from '../components/AgentCredentialField';
import { shortImage } from '../components/sandbox/StartFromField';
import type { CreateSandboxPrefill } from '../hooks/useCreateSandboxForm';
import { useI18n } from '../i18n';
import type {
  ImportProfileRequest,
  ProfileCredential,
  ProviderProfile,
} from '../types';
import { credentialStorageKey } from '../utils/providerCredentials';
import { uniqueProviderName } from '../utils/providerForm';
import { parseProfileFile } from '../utils/profileFile';
import { profileWorkspaceFor } from '../utils/providerProfiles';

type NewAgentPageProps = {
  workspace: string;
  // Where to go once the agent is ready: its sandbox, with the command that
  // starts the agent for the terminal to run.
  onCreated: (sandboxName: string, command: string[]) => void;
  // Advanced configuration: Create sandbox, filled in with this agent.
  onAdvanced: (prefill: CreateSandboxPrefill) => void;
  onCancel: () => void;
};

const NAME_PATTERN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

// One entry of the gallery: an agent the workspace has, or a starter it does
// not have yet.
type Choice = { agent: Agent; isStarter: boolean };

// The profile an agent's credential is for: the one the workspace sees,
// workspace scope first, or else upstream's, which creating the agent imports.
const useAgentProfile = (
  workspace: string,
  agent: Agent | undefined,
): { profile?: ProviderProfile; toImport?: ImportProfileRequest } => {
  const profiles = useProviderProfiles(workspace);
  return useMemo(() => {
    const id = agent?.profiles[0];
    if (!id) return {};
    const listed = (profiles.data ?? []).filter((p) => p.id === id);
    const seen =
      listed.find((p) => p.scope === 'workspace') ?? listed.find(Boolean);
    if (seen) return { profile: seen };
    const text = upstreamProfileText(id);
    if (!text) return {};
    const parsed = parseProfileFile(text, 'yaml', `${id}.yaml`).profile;
    if (!parsed) return {};
    return {
      toImport: parsed,
      // As the gateway will list it once imported into the workspace.
      profile: {
        ...parsed,
        credentials: (parsed.credentials ?? []).map((credential) => ({
          ...credential,
          required: credential.required ?? false,
        })) as ProfileCredential[],
        inferenceCapable: parsed.inferenceCapable ?? false,
        endpoints: (parsed.networkEndpoints ?? []).map(
          (endpoint) => `${endpoint.host}:${endpoint.port}`,
        ),
        scope: 'workspace',
        resourceVersion: 0,
      } as ProviderProfile,
    };
  }, [agent, profiles.data]);
};

const AgentTile: React.FC<{
  choice: Choice;
  isSelected: boolean;
  onSelect: () => void;
  // Shown when another agent has the same display name.
  showTemplateName?: boolean;
}> = ({ choice, isSelected, onSelect, showTemplateName }) => {
  const { t } = useI18n('sandboxes');
  const id = `agent-${choice.agent.templateName}`;
  return (
    <Card
      id={id}
      isSelectable
      isSelected={isSelected}
      isCompact
      isFullHeight
      data-testid={id}
    >
      <CardHeader
        selectableActions={{
          variant: 'single',
          name: 'new-agent',
          selectableActionId: `${id}-input`,
          selectableActionAriaLabelledby: `${id}-title`,
          onChange: onSelect,
          selectableActionProps: { 'data-testid': `${id}-input` },
        }}
      >
        <CardTitle id={`${id}-title`}>
          {choice.agent.displayName}{' '}
          {choice.isStarter && (
            <Label isCompact color="purple">
              {t('newAgent.starter')}
            </Label>
          )}
        </CardTitle>
      </CardHeader>
      {(choice.agent.description || showTemplateName) && (
        <CardBody>
          {showTemplateName && (
            <Content
              component="small"
              className="pf-v6-u-display-block pf-v6-u-font-family-monospace"
              data-testid={`${id}-template`}
            >
              {choice.agent.templateName}
            </Content>
          )}
          {choice.agent.description && (
            <Content component="small">{choice.agent.description}</Content>
          )}
        </CardBody>
      )}
    </Card>
  );
};

const SummaryRow: React.FC<{
  term: string;
  testId?: string;
  children: React.ReactNode;
}> = ({ term, testId, children }) => (
  <DescriptionListGroup>
    <DescriptionListTerm>{term}</DescriptionListTerm>
    <DescriptionListDescription data-testid={testId}>
      {children}
    </DescriptionListDescription>
  </DescriptionListGroup>
);

const NewAgentPage: React.FC<NewAgentPageProps> = ({
  workspace,
  onCreated,
  onAdvanced,
  onCancel,
}) => {
  const { t } = useI18n('sandboxes');
  const queryClient = useQueryClient();
  const { addSuccess } = useAlerts();
  const templates = useTemplates(workspace);
  const providers = useProviders(workspace);
  const { isWorkspaceAdmin } = useWorkspaceRole(workspace);

  // The gallery: the workspace's agents, then the starters it does not have.
  const choices = useMemo((): Choice[] => {
    const list = templates.data ?? [];
    const agents = list.flatMap((template) => {
      const agent = agentFromTemplate(template);
      return agent ? [{ agent, isStarter: false }] : [];
    });
    const taken = new Set(list.map((template) => template.metadata.name));
    const starters = offeredStarters()
      .filter((starter) => !taken.has(starter.id))
      .map((starter) => ({
        agent: agentFromStarter(starter),
        isStarter: true,
      }));
    return [...agents, ...starters];
  }, [templates.data]);

  const [selectedName, setSelectedName] = useState<string | null>(null);
  const choice =
    choices.find((c) => c.agent.templateName === selectedName) ?? choices[0];
  const agent = choice?.agent;
  const { profile, toImport } = useAgentProfile(workspace, agent);

  const providerList = providers.data ?? [];
  const profiles = useProviderProfiles(workspace);
  const suited = recommendedProviders(
    providerList,
    profile,
    profiles.data ?? [],
    agent?.command[0],
  );
  const [mode, setMode] = useState<CredentialMode | null>(null);
  // A provider that suits the agent is chosen for it, else none.
  const credentialMode: CredentialMode =
    mode ??
    (suited[0]
      ? { kind: 'existing', name: suited[0].metadata.name }
      : { kind: 'none' });
  const [values, setValues] = useState<Record<string, string>>({});
  const [name, setName] = useState('');

  const [progress, setProgress] = useState<AgentProgress | null>(null);
  const [running, setRunning] = useState<AgentStep | undefined>();
  const [failure, setFailure] = useState<AgentStepError | null>(null);
  const [plan, setPlan] = useState<AgentPlan | null>(null);

  const select = (templateName: string) => {
    setSelectedName(templateName);
    setMode(null);
    setValues({});
  };

  const credentials = profile?.credentials ?? [];
  const newProviderName = profile
    ? uniqueProviderName(
        profile.id,
        providerList.map((provider) => provider.metadata.name),
      )
    : '';
  const missingCredential =
    credentialMode.kind === 'new' &&
    credentials.some(
      (credential) =>
        credential.required &&
        !(values[credentialStorageKey(credential)] ?? '').trim(),
    );
  const nameInvalid = name !== '' && !NAME_PATTERN.test(name);
  const needsAdmin = Boolean(choice?.isStarter) && !isWorkspaceAdmin;
  const canCreate =
    Boolean(agent) && !needsAdmin && !missingCredential && !nameInvalid;

  const buildPlan = (): AgentPlan | null => {
    if (!agent || !choice) return null;
    const starter = choice.isStarter ? starterFor(agent.starterId) : undefined;
    const typed = Object.fromEntries(
      Object.entries(values).filter(([, value]) => value.trim() !== ''),
    );
    return {
      workspace,
      agent,
      // A starter brings its profile; any agent imports it to hold a new
      // credential when the workspace does not have it yet.
      profile:
        toImport && (starter || credentialMode.kind === 'new')
          ? toImport
          : undefined,
      template: starter ? templateForStarter(starter) : undefined,
      provider:
        profile && credentialMode.kind === 'new'
          ? {
              name: newProviderName,
              type: profile.id,
              // Imported into the workspace now, or seen there already.
              profileWorkspace: toImport
                ? workspace
                : profileWorkspaceFor(profile, workspace),
              credentials: typed,
            }
          : undefined,
      existingProviders:
        credentialMode.kind === 'existing' ? [credentialMode.name] : [],
      sandboxName: name || undefined,
    };
  };

  const start = async (next: AgentPlan, from: AgentProgress) => {
    setPlan(next);
    setFailure(null);
    setProgress(from);
    try {
      const done = await runAgentPlan(
        next,
        {
          importProfiles: importProviderProfiles,
          createTemplate,
          createProvider,
          createSandbox: createSandboxFromTemplate,
          getSandbox,
          wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        },
        from,
        (state, step) => {
          setProgress(state);
          setRunning(step);
        },
      );
      void queryClient.invalidateQueries();
      addSuccess(t('newAgent.toast', { name: next.agent.displayName }));
      if (done.sandboxName) onCreated(done.sandboxName, next.agent.command);
    } catch (error) {
      void queryClient.invalidateQueries();
      setFailure(
        error instanceof AgentStepError
          ? error
          : new AgentStepError('sandbox', (error as Error).message),
      );
    } finally {
      setRunning(undefined);
    }
  };

  const header = (
    <PageSection>
      <Title headingLevel="h1">{t('newAgent.title')}</Title>
      <Content component="p">{t('newAgent.intro')}</Content>
    </PageSection>
  );

  // Creating, or stopped on a step.
  if (plan && progress) {
    const steps = stepsOf(plan);
    return (
      <>
        {header}
        <PageSection>
          <Title headingLevel="h2" size="lg" className="pf-v6-u-mb-md">
            {t('newAgent.progress.title', { name: plan.agent.displayName })}
          </Title>
          <ProgressStepper
            isVertical
            aria-label={t('newAgent.progress.title', {
              name: plan.agent.displayName,
            })}
            data-testid="new-agent-progress"
          >
            {steps.map((step) => {
              const isDone = progress.done.includes(step);
              const isFailed = failure?.step === step;
              const isRunning = running === step;
              return (
                <ProgressStep
                  key={step}
                  id={`new-agent-step-${step}`}
                  titleId={`new-agent-step-${step}-title`}
                  variant={
                    isDone
                      ? 'success'
                      : isFailed
                        ? 'danger'
                        : isRunning
                          ? 'info'
                          : 'pending'
                  }
                  isCurrent={isRunning || isFailed}
                  icon={isRunning ? <Spinner size="md" /> : undefined}
                  data-testid={`new-agent-step-${step}`}
                >
                  {t(`newAgent.progress.${step}`)}
                </ProgressStep>
              );
            })}
          </ProgressStepper>
          {failure && (
            <Alert
              variant="danger"
              isInline
              className="pf-v6-u-mt-md"
              title={t('newAgent.progress.failed', {
                step: t(`newAgent.progress.${failure.step}`),
              })}
              data-testid="new-agent-failure"
              actionLinks={
                <>
                  <Button
                    variant="link"
                    isInline
                    onClick={() => void start(plan, progress)}
                    data-testid="new-agent-retry"
                  >
                    {t('newAgent.progress.retry')}
                  </Button>
                  {progress.sandboxName ? (
                    <Button
                      variant="link"
                      isInline
                      className="pf-v6-u-ml-md"
                      onClick={() => onCreated(progress.sandboxName ?? '', [])}
                      data-testid="new-agent-open-anyway"
                    >
                      {t('newAgent.progress.openSandbox')}
                    </Button>
                  ) : (
                    <Button
                      variant="link"
                      isInline
                      className="pf-v6-u-ml-md"
                      onClick={() => {
                        setPlan(null);
                        setProgress(null);
                      }}
                      data-testid="new-agent-back"
                    >
                      {t('newAgent.progress.back')}
                    </Button>
                  )}
                </>
              }
            >
              {failure.message}
            </Alert>
          )}
        </PageSection>
      </>
    );
  }

  const draft = buildPlan();
  const starter = choice?.isStarter ? starterFor(agent?.starterId) : undefined;
  const advanced = (): CreateSandboxPrefill | undefined =>
    agent && draft
      ? {
          name: draft.sandboxName,
          // A starter's template is not in the workspace yet: its image.
          ...(draft.template
            ? { image: agent.image }
            : { templateName: agent.templateName }),
          providers: draft.existingProviders,
          labels: sandboxRequestOf(draft).labels,
          annotations: sandboxRequestOf(draft).annotations,
        }
      : undefined;

  return (
    <>
      {header}
      <PageSection>
        {templates.isError && (
          <Alert
            variant="warning"
            isInline
            isPlain
            className="pf-v6-u-mb-md"
            title={t('newAgent.templatesError')}
          />
        )}
        <Gallery
          hasGutter
          minWidths={{ default: '220px' }}
          aria-label={t('newAgent.gallery')}
          data-testid="new-agent-gallery"
        >
          {choices.map((c) => (
            <AgentTile
              key={c.agent.templateName}
              choice={c}
              isSelected={c.agent.templateName === agent?.templateName}
              onSelect={() => select(c.agent.templateName)}
              showTemplateName={
                choices.filter(
                  (other) => other.agent.displayName === c.agent.displayName,
                ).length > 1
              }
            />
          ))}
        </Gallery>
        <Content component="small" className="pf-v6-u-mt-sm">
          {t('newAgent.customHelp')}
        </Content>
      </PageSection>
      {agent && choice && (
        <PageSection>
          <Form
            onSubmit={(event) => {
              event.preventDefault();
              if (canCreate && draft) void start(draft, { done: [] });
            }}
            data-testid="new-agent-form"
          >
            <Title headingLevel="h2" size="lg">
              {agent.displayName}
            </Title>
            {needsAdmin && (
              <Alert
                variant="info"
                isInline
                title={t('newAgent.adminOnly')}
                data-testid="new-agent-admin-only"
              />
            )}

            <AgentCredentialField
              workspace={workspace}
              agentName={agent.displayName}
              program={agent.command[0]}
              profile={profile}
              providers={providerList}
              profiles={profiles.data ?? []}
              canCreate={isWorkspaceAdmin}
              value={credentialMode}
              onChange={setMode}
              values={values}
              onValues={setValues}
              credentialHint={starterFor(agent.starterId)?.credentialHint}
            />

            <FormGroup label={t('newAgent.name')} fieldId="new-agent-name">
              <TextInput
                id="new-agent-name"
                data-testid="new-agent-name"
                value={name}
                onChange={(_event, value) => setName(value)}
                validated={nameInvalid ? 'error' : 'default'}
              />
              <FormHelperText>
                <HelperText>
                  <HelperTextItem variant={nameInvalid ? 'error' : 'default'}>
                    {nameInvalid
                      ? t('newAgent.nameInvalid')
                      : t('newAgent.nameHelp')}
                  </HelperTextItem>
                </HelperText>
              </FormHelperText>
            </FormGroup>

            {draft && (
              <Card isCompact data-testid="new-agent-summary">
                <CardBody>
                  {starter && (
                    <LabelGroup className="pf-v6-u-mb-md">
                      <Label isCompact color="blue">
                        {t('newAgent.summary.starter')}
                      </Label>
                      {starter.verified && (
                        <Label isCompact variant="outline">
                          {t('newAgent.summary.verified', {
                            gateway: starter.verified.gateway,
                          })}
                        </Label>
                      )}
                    </LabelGroup>
                  )}
                  <DescriptionList
                    isHorizontal
                    isCompact
                    horizontalTermWidthModifier={{ default: '12ch' }}
                    aria-label={t('newAgent.summary.label')}
                  >
                    <SummaryRow term={t('newAgent.summary.template')}>
                      <code>{agent.templateName}</code>
                      {draft.template && ` (${t('newAgent.summary.added')})`}
                    </SummaryRow>
                    <SummaryRow term={t('newAgent.summary.image')}>
                      {agent.image ? (
                        <code title={agent.image}>
                          {shortImage(agent.image)}
                        </code>
                      ) : (
                        t('newAgent.summary.defaultImage')
                      )}
                    </SummaryRow>
                    {agent.command.length > 0 && (
                      <SummaryRow term={t('newAgent.summary.command')}>
                        <code>{shellWords(agent.command)}</code>
                      </SummaryRow>
                    )}
                    <SummaryRow
                      term={t('newAgent.summary.credential')}
                      testId="new-agent-summary-credential"
                    >
                      {draft.provider
                        ? t('newAgent.summary.newProvider', {
                            provider: draft.provider.name,
                          })
                        : (draft.existingProviders[0] ??
                          t('newAgent.summary.none'))}
                    </SummaryRow>
                    {profile && (
                      <SummaryRow term={t('newAgent.summary.profile')}>
                        <code>{profile.id}</code>
                        {draft.profile &&
                          ` (${t('newAgent.summary.imported', {
                            release: UPSTREAM_PROFILE_RELEASE,
                          })})`}
                      </SummaryRow>
                    )}
                    <SummaryRow
                      term={t('newAgent.summary.policy')}
                      testId="new-agent-summary-network"
                    >
                      {draft.provider || draft.existingProviders.length > 0
                        ? t('newAgent.summary.providerEndpoints')
                        : t('newAgent.summary.noEndpoints')}
                    </SummaryRow>
                  </DescriptionList>
                </CardBody>
              </Card>
            )}

            <ActionGroup>
              <Button
                type="submit"
                variant="primary"
                isDisabled={!canCreate}
                data-testid="new-agent-submit"
              >
                {t('newAgent.submit')}
              </Button>
              <Button
                variant="secondary"
                isDisabled={!advanced() || needsAdmin}
                onClick={() => {
                  const prefill = advanced();
                  if (prefill) onAdvanced(prefill);
                }}
                data-testid="new-agent-advanced"
              >
                {t('newAgent.advanced')}
              </Button>
              <Button variant="link" onClick={onCancel}>
                {t('newAgent.cancel')}
              </Button>
            </ActionGroup>
          </Form>
        </PageSection>
      )}
    </>
  );
};

export default NewAgentPage;
