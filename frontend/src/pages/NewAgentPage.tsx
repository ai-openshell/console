import { useMemo, useState } from 'react';
import {
  ActionGroup,
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  ClipboardCopyButton,
  CodeBlock,
  CodeBlockAction,
  CodeBlockCode,
  Content,
  ExpandableSection,
  Flex,
  FlexItem,
  Form,
  FormGroup,
  FormHelperText,
  Gallery,
  HelperText,
  HelperTextItem,
  Label,
  List,
  ListItem,
  PageSection,
  ProgressStep,
  ProgressStepper,
  Radio,
  Spinner,
  TextInput,
  Title,
} from '@patternfly/react-core';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import {
  AGENT_ANNOTATIONS,
  AGENT_SELECTOR,
  offeredStarters,
  agentFromStarter,
  agentFromTemplate,
  credentialEnvVar,
  shellWords,
  starterFor,
  templateForStarter,
  upstreamProfileText,
  upstreamProfileUrl,
  type Agent,
} from '../agents/agents';
import {
  AgentStepError,
  runAgentPlan,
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
import ProviderSelect from '../components/sandbox/ProviderSelect';
import { shortImage } from '../components/sandbox/StartFromField';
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
}> = ({ choice, isSelected, onSelect }) => {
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
      {choice.agent.description && (
        <CardBody>
          <Content component="small">{choice.agent.description}</Content>
        </CardBody>
      )}
    </Card>
  );
};

type CredentialMode =
  | { kind: 'existing'; name: string }
  | { kind: 'new' }
  | {
      kind: 'none';
    };

const NewAgentPage: React.FC<NewAgentPageProps> = ({
  workspace,
  onCreated,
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
  const forProfile = profile
    ? providerList.filter((provider) => provider.type === profile.id)
    : [];
  const [mode, setMode] = useState<CredentialMode | null>(null);
  const credentialMode: CredentialMode =
    mode ??
    (forProfile[0]
      ? { kind: 'existing', name: forProfile[0].metadata.name }
      : isWorkspaceAdmin
        ? { kind: 'new' }
        : { kind: 'none' });
  const [values, setValues] = useState<Record<string, string>>({});
  const [attached, setAttached] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [copied, setCopied] = useState(false);

  const [progress, setProgress] = useState<AgentProgress | null>(null);
  const [running, setRunning] = useState<AgentStep | undefined>();
  const [failure, setFailure] = useState<AgentStepError | null>(null);
  const [plan, setPlan] = useState<AgentPlan | null>(null);

  const select = (templateName: string) => {
    setSelectedName(templateName);
    setMode(null);
    setValues({});
    setAttached([]);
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
      profile: starter && toImport ? toImport : undefined,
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
      existingProviders: profile
        ? credentialMode.kind === 'existing'
          ? [credentialMode.name]
          : []
        : attached,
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
  const hosts = (profile?.endpoints ?? []).join(', ');
  const attachedNames = draft
    ? [
        ...(draft.provider ? [draft.provider.name] : []),
        ...draft.existingProviders,
      ]
    : [];
  const cli = draft
    ? [
        ...(draft.profile && agent?.profiles[0]
          ? [
              `openshell profile import --workspace ${workspace} \\\n  --url ${upstreamProfileUrl(agent.profiles[0])}`,
            ]
          : []),
        ...(draft.template && agent
          ? [
              `openshell sandbox template create ${agent.templateName} --workspace ${workspace} \\\n  --image ${agent.image ?? ''} \\\n  --label ${AGENT_SELECTOR} \\\n${Object.entries(
                draft.template.annotations ?? {},
              )
                .filter(([key]) => key !== AGENT_ANNOTATIONS.starter)
                .map(
                  ([key, value]) =>
                    `  --annotation ${shellWords([`${key}=${value}`])}`,
                )
                .join(' \\\n')}`,
            ]
          : []),
        ...(draft.provider && profile
          ? [
              `openshell provider create --workspace ${workspace} \\\n  --name ${draft.provider.name} --type ${profile.id} \\\n${credentials
                .filter((c) => c.required)
                .map(
                  (c) =>
                    `  --credential ${credentialEnvVar(c)}=$${credentialEnvVar(c)}`,
                )
                .join(' \\\n')}`,
            ]
          : []),
        `${t('newAgent.creates.cliPolicy')}\nopenshell sandbox create --workspace ${workspace} \\\n  ${draft.sandboxName ? `--name ${draft.sandboxName} ` : ''}--template ${agent?.templateName ?? ''} \\\n${attachedNames.map((n) => `  --provider ${n} \\\n`).join('')}  --policy policy.yaml`,
        ...(agent && agent.command.length > 0
          ? [
              `openshell sandbox exec --workspace ${workspace} -n ${draft.sandboxName || '<name>'} --tty -- ${shellWords(agent.command)}`,
            ]
          : []),
      ].join('\n\n')
    : '';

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
            <Flex
              direction={{ default: 'column' }}
              spaceItems={{ default: 'spaceItemsXs' }}
            >
              <FlexItem>
                <Title headingLevel="h2" size="lg">
                  {agent.displayName}
                </Title>
              </FlexItem>
              <FlexItem>
                <Content component="small" data-testid="new-agent-facts">
                  {t('newAgent.image')}{' '}
                  <span
                    className="pf-v6-u-font-family-monospace"
                    title={agent.image}
                  >
                    {agent.image
                      ? shortImage(agent.image)
                      : t('newAgent.defaultImage')}
                  </span>
                  {agent.command.length > 0 && (
                    <>
                      {' · '}
                      {t('newAgent.runs')}{' '}
                      <span className="pf-v6-u-font-family-monospace">
                        {shellWords(agent.command)}
                      </span>
                    </>
                  )}
                </Content>
              </FlexItem>
              {choice.isStarter && (
                <FlexItem>
                  <Content component="small">
                    {t('newAgent.starterHelp')}
                  </Content>
                </FlexItem>
              )}
            </Flex>
            {needsAdmin && (
              <Alert
                variant="info"
                isInline
                title={t('newAgent.adminOnly')}
                data-testid="new-agent-admin-only"
              />
            )}

            {profile ? (
              <FormGroup
                label={t('newAgent.credential.label')}
                role="radiogroup"
                fieldId="new-agent-credential"
                isStack
              >
                {forProfile.map((provider) => (
                  <Radio
                    key={provider.metadata.name}
                    id={`new-agent-existing-${provider.metadata.name}`}
                    name="new-agent-credential"
                    data-testid={`new-agent-existing-${provider.metadata.name}`}
                    label={t('newAgent.credential.existing', {
                      name: provider.metadata.name,
                    })}
                    description={t('newAgent.credential.existingHelp')}
                    isChecked={
                      credentialMode.kind === 'existing' &&
                      credentialMode.name === provider.metadata.name
                    }
                    onChange={() =>
                      setMode({
                        kind: 'existing',
                        name: provider.metadata.name,
                      })
                    }
                  />
                ))}
                {isWorkspaceAdmin && (
                  <Radio
                    id="new-agent-add-credential"
                    name="new-agent-credential"
                    data-testid="new-agent-add-credential"
                    label={t('newAgent.credential.add')}
                    isChecked={credentialMode.kind === 'new'}
                    onChange={() => setMode({ kind: 'new' })}
                  />
                )}
                {credentialMode.kind === 'new' && (
                  <div className="pf-v6-u-ml-lg">
                    {credentials.map((credential) => {
                      const key = credentialStorageKey(credential);
                      return (
                        <FormGroup
                          key={credential.name}
                          label={credential.description || credential.name}
                          isRequired={credential.required}
                          fieldId={`new-agent-credential-${credential.name}`}
                          className="pf-v6-u-mb-sm"
                        >
                          <TextInput
                            id={`new-agent-credential-${credential.name}`}
                            data-testid={`new-agent-credential-${credential.name}`}
                            type="password"
                            autoComplete="off"
                            value={values[key] ?? ''}
                            onChange={(_event, value) =>
                              setValues({ ...values, [key]: value })
                            }
                          />
                        </FormGroup>
                      );
                    })}
                    <HelperText>
                      <HelperTextItem>
                        {starterFor(agent.starterId)?.credentialHint
                          ? `${starterFor(agent.starterId)?.credentialHint} `
                          : ''}
                        {t('newAgent.credential.saved')}
                      </HelperTextItem>
                    </HelperText>
                  </div>
                )}
                <Radio
                  id="new-agent-no-credential"
                  name="new-agent-credential"
                  data-testid="new-agent-no-credential"
                  label={t('newAgent.credential.none')}
                  description={
                    credentialMode.kind === 'none'
                      ? t('newAgent.credential.noneHelp', { hosts })
                      : undefined
                  }
                  isChecked={credentialMode.kind === 'none'}
                  onChange={() => setMode({ kind: 'none' })}
                />
              </FormGroup>
            ) : (
              <FormGroup
                label={t('newAgent.credential.label')}
                fieldId="new-agent-providers"
              >
                {providerList.length > 0 ? (
                  <ProviderSelect
                    providers={providerList}
                    selected={attached}
                    onToggle={(providerName, checked) =>
                      setAttached(
                        checked
                          ? [...attached, providerName]
                          : attached.filter((n) => n !== providerName),
                      )
                    }
                    onClear={() => setAttached([])}
                    describe={() => undefined}
                  />
                ) : (
                  <Content component="small">
                    {t('newAgent.credential.noProviders')}
                  </Content>
                )}
                <FormHelperText>
                  <HelperText>
                    <HelperTextItem>
                      {t('newAgent.credential.noProfile')}{' '}
                      <Link to={`/workspaces/${workspace}/providers`}>
                        {t('newAgent.credential.addCustom')}
                      </Link>
                    </HelperTextItem>
                  </HelperText>
                </FormHelperText>
              </FormGroup>
            )}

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
              <ExpandableSection
                toggleText={t('newAgent.creates.toggle')}
                data-testid="new-agent-creates"
              >
                <List component="ol">
                  {draft.profile && (
                    <ListItem>
                      {t('newAgent.creates.profile', {
                        profile: draft.profile.id,
                        workspace,
                      })}
                    </ListItem>
                  )}
                  {draft.template && (
                    <ListItem>
                      {t('newAgent.creates.template', {
                        template: draft.template.name,
                        image: shortImage(agent.image ?? ''),
                      })}
                    </ListItem>
                  )}
                  {draft.provider && (
                    <ListItem>
                      {t('newAgent.creates.provider', {
                        provider: draft.provider.name,
                      })}
                    </ListItem>
                  )}
                  <ListItem>
                    {t('newAgent.creates.sandbox', {
                      providers:
                        attachedNames.length > 0
                          ? attachedNames.join(', ')
                          : t('newAgent.creates.noProviders'),
                    })}
                  </ListItem>
                  {agent.command.length > 0 && (
                    <ListItem>
                      {t('newAgent.creates.terminal', {
                        command: shellWords(agent.command),
                      })}
                    </ListItem>
                  )}
                </List>
                <Content component="p" className="pf-v6-u-mt-md">
                  {t('newAgent.creates.cli')}
                </Content>
                <CodeBlock
                  actions={
                    <CodeBlockAction>
                      <ClipboardCopyButton
                        id="new-agent-cli-copy"
                        textId="new-agent-cli"
                        aria-label="Copy the commands"
                        variant="plain"
                        onClick={() => {
                          void navigator.clipboard?.writeText(cli);
                          setCopied(true);
                        }}
                        onTooltipHidden={() => setCopied(false)}
                      >
                        {copied ? 'Copied' : 'Copy'}
                      </ClipboardCopyButton>
                    </CodeBlockAction>
                  }
                >
                  <CodeBlockCode id="new-agent-cli" data-testid="new-agent-cli">
                    {cli}
                  </CodeBlockCode>
                </CodeBlock>
              </ExpandableSection>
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
            </ActionGroup>
          </Form>
        </PageSection>
      )}
    </>
  );
};

export default NewAgentPage;
