import { useEffect, useRef, useState } from 'react';
import {
  ActionGroup,
  Alert,
  Button,
  Form,
  FormGroup,
  FormHelperText,
  FormSelect,
  FormSelectOption,
  HelperText,
  HelperTextItem,
  PageSection,
  Spinner,
  TextInput,
  Title,
} from '@patternfly/react-core';
import { Link, useNavigate } from 'react-router-dom';

import { useProviders, useProviderProfiles } from '../api/providers';
import { useWorkspaceRole } from '../api/rbac';
import { getSandbox } from '../api/sandboxes';
import { useTemplates } from '../api/templates';
import { useWorkspace } from '../api/workspaces';
import {
  AGENT_ANNOTATIONS,
  SANDBOX_AGENT_LABEL,
  isStarterProfile,
  isStarterProvider,
  isStarterTemplate,
  starterEnvironment,
} from '../agents/agents';
import {
  createAgent,
  newAgentAttempt,
  saveAgentProvider,
  type AgentAttempt,
} from '../agents/createAgent';
import { queueAgentLaunch } from '../agents/launchIntent';
import { agentSandboxPolicy, offeredStarters } from '../agents/starters';
import { offeredBindings, resolveChoice } from '../agents/catalog';
import { useI18n } from '../i18n';

type NewAgentPageProps = { workspace: string };

type ProviderSelection =
  | { kind: 'none' }
  | { kind: 'new' }
  | { kind: 'existing'; name: string }
  | { kind: 'created'; name: string };

const NEW_PROVIDER = 'new';
const EXISTING_PROVIDER = 'existing:';

const NewAgentPage: React.FC<NewAgentPageProps> = ({ workspace }) => {
  const { t } = useI18n('agents');
  const navigate = useNavigate();
  const workspaceQuery = useWorkspace(workspace);
  const templatesQuery = useTemplates(workspace);
  const providersQuery = useProviders(workspace);
  const profilesQuery = useProviderProfiles(workspace);
  const { isWorkspaceAdmin, isLoading: roleLoading } =
    useWorkspaceRole(workspace);
  const [choice, setChoice] = useState('');
  const [bindingId, setBindingId] = useState('');
  const [modelId, setModelId] = useState('');
  const [providerSelection, setProviderSelection] = useState<ProviderSelection>(
    {
      kind: 'none',
    },
  );
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [sandboxName, setSandboxName] = useState('');
  const attempt = useRef<AgentAttempt | null>(null);
  const lifecycle = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    lifecycle.current = controller;
    return () => {
      controller.abort();
      if (lifecycle.current === controller) lifecycle.current = null;
    };
  }, [workspace]);

  useEffect(() => {
    if (!roleLoading && !isWorkspaceAdmin && providerSelection.kind === 'new') {
      setProviderSelection({ kind: 'none' });
      setApiKey('');
      attempt.current = null;
    }
  }, [roleLoading, isWorkspaceAdmin, providerSelection.kind]);

  if (!offeredStarters().length)
    return (
      <PageSection>
        <Alert variant="info" title={t('noStarters')} />
      </PageSection>
    );
  const starters = offeredStarters();
  const availableStarters = starters.filter((item) =>
    offeredBindings(item).some(
      (binding) =>
        !(profilesQuery.data ?? []).some(
          (profile) =>
            profile.id === binding.profile.id &&
            profile.scope === 'workspace' &&
            !isStarterProfile(profile, binding),
        ),
    ),
  );
  const profileConflict = starters.some((item) =>
    offeredBindings(item).some((binding) =>
      (profilesQuery.data ?? []).some(
        (profile) =>
          profile.id === binding.profile.id &&
          profile.scope === 'workspace' &&
          !isStarterProfile(profile, binding),
      ),
    ),
  );
  const matchingTemplateOptions = (templatesQuery.data ?? []).flatMap((item) =>
    availableStarters
      .filter((starter) => isStarterTemplate(item, starter))
      .map((starter) => ({ starter, template: item })),
  );
  // Workspace users cannot create the missing profile/provider/template. Only
  // offer a starter if they already have everything needed to launch it.
  const selectableStarters = availableStarters.filter(
    (item) =>
      isWorkspaceAdmin ||
      (matchingTemplateOptions.some(({ starter }) => starter.id === item.id) &&
        offeredBindings(item).some((binding) =>
          (providersQuery.data ?? []).some((provider) =>
            isStarterProvider(
              provider,
              profilesQuery.data ?? [],
              binding,
              workspace,
            ),
          ),
        )),
  );
  const templateOptions = matchingTemplateOptions.filter(
    ({ starter }) => isWorkspaceAdmin || selectableStarters.includes(starter),
  );
  const templatesBlockChoices = availableStarters.some((item) =>
    (templatesQuery.data ?? []).some(
      (template) =>
        template.metadata.name === item.id &&
        !isStarterTemplate(template, item),
    ),
  );
  const selectedOption = templateOptions.find(
    ({ template }) => template.metadata.name === choice,
  );
  const starter =
    selectedOption?.starter ??
    selectableStarters.find((item) => item.id === choice);
  const template = selectedOption?.template;
  const advancedTemplate = template;
  const bindings = starter
    ? offeredBindings(starter).filter(
        (binding) =>
          !(profilesQuery.data ?? []).some(
            (profile) =>
              profile.id === binding.profile.id &&
              profile.scope === 'workspace' &&
              !isStarterProfile(profile, binding),
          ),
      )
    : [];
  const selectedBinding =
    bindings.find((item) => item.id === bindingId) ?? bindings[0];
  const selectedModel =
    selectedBinding?.models.find((item) => item.id === modelId) ??
    selectedBinding?.models.find(
      (item) => item.id === selectedBinding.defaultModelId,
    );
  const selectedChoice =
    starter && selectedBinding && selectedModel
      ? resolveChoice(starter.id, selectedBinding.id, selectedModel.id)
      : undefined;
  const compatibleProviders = (providersQuery.data ?? []).filter(
    (provider) =>
      !!selectedBinding &&
      isStarterProvider(
        provider,
        profilesQuery.data ?? [],
        selectedBinding,
        workspace,
      ),
  );
  const selectedProvider =
    providerSelection.kind === 'existing' ||
    providerSelection.kind === 'created'
      ? providerSelection.name
      : '';
  const addingProvider = isWorkspaceAdmin && providerSelection.kind === 'new';
  const providerValue = selectedProvider
    ? `${EXISTING_PROVIDER}${selectedProvider}`
    : addingProvider
      ? NEW_PROVIDER
      : '';
  const templateConflict = (templatesQuery.data ?? []).some(
    (item) =>
      !!starter &&
      item.metadata.name === starter.id &&
      !isStarterTemplate(item, starter),
  );
  const conflict =
    templateConflict && choice === starter?.id ? t('templateConflict') : '';
  const isLoading =
    workspaceQuery.isLoading ||
    templatesQuery.isLoading ||
    providersQuery.isLoading ||
    profilesQuery.isLoading ||
    roleLoading;
  const queryError =
    workspaceQuery.error ||
    templatesQuery.error ||
    providersQuery.error ||
    profilesQuery.error;
  const loadError =
    (!workspaceQuery.data && workspaceQuery.error) ||
    (!templatesQuery.data && templatesQuery.error) ||
    (!providersQuery.data && providersQuery.error) ||
    (!profilesQuery.data && profilesQuery.error);
  const canSubmit =
    !!selectedChoice &&
    !!(selectedProvider || (addingProvider && apiKey.trim())) &&
    !busy &&
    !isLoading &&
    !queryError &&
    !conflict &&
    (isWorkspaceAdmin || !!template);

  const resetProviderSelection = () => {
    setProviderSelection({ kind: 'none' });
    setApiKey('');
    attempt.current = null;
  };

  const prepareAttempt = () => {
    if (!selectedChoice) throw new Error(t('selectVerified'));
    attempt.current ??= newAgentAttempt(selectedChoice);
    return attempt.current;
  };

  const waitForReady = async (name: string, signal: AbortSignal) => {
    const deadline = Date.now() + 10 * 60 * 1000;
    while (Date.now() < deadline) {
      if (signal.aborted) return false;
      const sandbox = await getSandbox(workspace, name);
      if (signal.aborted) return false;
      if (sandbox.status.phase === 'READY') return true;
      if (
        ['ERROR', 'DELETING', 'COMPLETED', 'STOPPED'].includes(
          sandbox.status.phase,
        )
      ) {
        throw new Error(t('readinessFailed', { phase: sandbox.status.phase }));
      }
      await new Promise<void>((resolve) => {
        const timeout = setTimeout(done, 3000);
        function done() {
          clearTimeout(timeout);
          signal.removeEventListener('abort', done);
          resolve();
        }
        signal.addEventListener('abort', done, { once: true });
        if (signal.aborted) done();
      });
    }
    throw new Error(t('readinessTimeout'));
  };

  const refreshProfiles = async () => {
    const result = await profilesQuery.refetch();
    if (result.isError || !result.data)
      throw result.error ?? new Error(t('loadFailed'));
  };

  const create = async () => {
    if (!canSubmit || !selectedChoice) return;
    const signal = lifecycle.current?.signal;
    if (!signal || signal.aborted) return;
    setBusy(true);
    setError('');
    try {
      const sandbox = await createAgent({
        workspace,
        choice: selectedChoice,
        template,
        providerName: selectedProvider || undefined,
        key: addingProvider ? apiKey : undefined,
        t,
        attempt: prepareAttempt(),
        onProgress: (step) => {
          if (signal.aborted) return;
          if (step === 'template') {
            // The provider write has completed. Keep its name selectable so
            // a later template/sandbox failure can retry without the key.
            if (addingProvider && attempt.current)
              setProviderSelection({
                kind: 'created',
                name: attempt.current.providerName,
              });
            setApiKey('');
          }
          setProgress(t(`step.${step}`));
        },
      });
      if (signal.aborted) return;
      setApiKey('');
      setSandboxName(sandbox.metadata.name);
      setProgress(t('step.ready'));
      if (!(await waitForReady(sandbox.metadata.name, signal))) return;
      // The profile list was read before provisioning. Refresh it before the
      // terminal verifies the new sandbox, including when no profile existed.
      await refreshProfiles();
      if (signal.aborted) return;
      queueAgentLaunch(workspace, sandbox.metadata.name, {
        type: 'start',
        command: selectedChoice.starter.command,
        environment: starterEnvironment(selectedChoice),
      });
      navigate(
        `/workspaces/${encodeURIComponent(workspace)}/sandboxes/${encodeURIComponent(sandbox.metadata.name)}?tab=terminal`,
      );
    } catch (cause) {
      if (!signal.aborted) setError((cause as Error).message);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };

  const retryOpening = async () => {
    if (!sandboxName || busy || !selectedChoice) return;
    const signal = lifecycle.current?.signal;
    if (!signal || signal.aborted) return;
    setBusy(true);
    setError('');
    try {
      if (!(await waitForReady(sandboxName, signal))) return;
      await refreshProfiles();
      if (signal.aborted) return;
      queueAgentLaunch(workspace, sandboxName, {
        type: 'start',
        command: selectedChoice.starter.command,
        environment: starterEnvironment(selectedChoice),
      });
      navigate(
        `/workspaces/${encodeURIComponent(workspace)}/sandboxes/${encodeURIComponent(sandboxName)}?tab=terminal`,
      );
    } catch (cause) {
      if (!signal.aborted) setError((cause as Error).message);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };

  const saveProviderForAdvanced = async () => {
    if (!selectedChoice || !addingProvider || busy || !apiKey.trim()) return;
    setBusy(true);
    setError('');
    try {
      const saved = await saveAgentProvider({
        workspace,
        choice: selectedChoice,
        key: apiKey,
        t,
        attempt: prepareAttempt(),
        onProgress: (step) => setProgress(t(`step.${step}`)),
      });
      setProviderSelection({ kind: 'created', name: saved });
      setApiKey('');
      await providersQuery.refetch();
      await refreshProfiles();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const openAdvanced = () => {
    if (!starter || busy) return;
    if (!selectedProvider) {
      setError(t('saveProviderFirst'));
      return;
    }
    setError('');
    navigate(`/workspaces/${encodeURIComponent(workspace)}/create-sandbox`, {
      state: {
        initial: {
          ...(advancedTemplate
            ? { templateName: advancedTemplate.metadata.name }
            : { image: starter.image }),
          policy: agentSandboxPolicy(starter),
          providers: [selectedProvider],
          labels: {
            [SANDBOX_AGENT_LABEL]:
              advancedTemplate?.metadata.name ?? starter.id,
          },
          annotations: {
            [AGENT_ANNOTATIONS.displayName]:
              advancedTemplate?.metadata.annotations?.[
                AGENT_ANNOTATIONS.displayName
              ] ?? starter.displayName,
            [AGENT_ANNOTATIONS.command]: JSON.stringify(starter.command),
          },
        },
      },
    });
  };

  return (
    <PageSection>
      <Title headingLevel="h1">{t('title')}</Title>
      <p className="pf-v6-u-my-md">{t('description')}</p>
      {isLoading && <Spinner aria-label={t('loading')} />}
      {loadError && (
        <Alert variant="danger" isInline title={t('loadFailed')}>
          {(loadError as Error).message}
        </Alert>
      )}
      {!loadError && queryError && (
        <Alert variant="warning" isInline title={t('loadFailed')}>
          {(queryError as Error).message}
        </Alert>
      )}
      {!isLoading && !loadError && workspaceQuery.data && (
        <Form
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          {profileConflict && (
            <Alert variant="warning" isInline title={t('conflict')}>
              {t('profileConflict')}{' '}
              {isWorkspaceAdmin && (
                <Link
                  to={`/workspaces/${encodeURIComponent(workspace)}/profiles`}
                >
                  {t('providerProfilesLink')}
                </Link>
              )}
            </Alert>
          )}
          {templatesBlockChoices && (
            <Alert variant="warning" isInline title={t('conflict')}>
              {t('templateConflict')}
            </Alert>
          )}
          {!isWorkspaceAdmin &&
            (profileConflict ||
              templatesBlockChoices ||
              selectableStarters.length < availableStarters.length ||
              (selectedChoice &&
                (!template || !compatibleProviders.length))) && (
              <Alert variant="info" isInline title={t('adminSetupTitle')}>
                {t('adminSetupRequired')}
              </Alert>
            )}
          <FormGroup label={t('agent')} fieldId="agent-choice">
            <FormSelect
              id="agent-choice"
              data-testid="agent-choice"
              value={choice}
              isDisabled={busy || !!sandboxName}
              onChange={(_event, value) => {
                setChoice(value);
                setBindingId('');
                setModelId('');
                resetProviderSelection();
              }}
            >
              <FormSelectOption value="" label={t('chooseAgent')} />
              {selectableStarters
                .filter(
                  (item) =>
                    !(templatesQuery.data ?? []).some(
                      (template) =>
                        template.metadata.name === item.id &&
                        !isStarterTemplate(template, item),
                    ),
                )
                .map((item) => (
                  <FormSelectOption
                    key={item.id}
                    value={item.id}
                    label={item.displayName}
                  />
                ))}
              {templateOptions
                .filter(
                  ({ template }) =>
                    !starters.some(
                      (item) => item.id === template.metadata.name,
                    ),
                )
                .map(({ template: item }) => (
                  <FormSelectOption
                    key={item.metadata.name}
                    value={item.metadata.name}
                    label={
                      item.metadata.annotations?.[
                        AGENT_ANNOTATIONS.displayName
                      ] || item.metadata.name
                    }
                  />
                ))}
            </FormSelect>
          </FormGroup>
          {starter && bindings.length > 1 && (
            <FormGroup label={t('providerType')} fieldId="agent-binding">
              <FormSelect
                id="agent-binding"
                value={selectedBinding?.id ?? ''}
                onChange={(_event, value) => {
                  setBindingId(value);
                  setModelId('');
                  resetProviderSelection();
                }}
              >
                {bindings.map((item) => (
                  <FormSelectOption
                    key={item.id}
                    value={item.id}
                    label={item.displayName}
                  />
                ))}
              </FormSelect>
            </FormGroup>
          )}
          {selectedModel &&
            (selectedBinding && selectedBinding.models.length > 1 ? (
              <FormGroup label={t('model')} fieldId="agent-model">
                <FormSelect
                  id="agent-model"
                  value={selectedModel.id}
                  onChange={(_event, value) => {
                    setModelId(value);
                    attempt.current = null;
                  }}
                >
                  {selectedBinding.models.map((item) => (
                    <FormSelectOption
                      key={item.id}
                      value={item.id}
                      label={`${item.displayName} (${item.id})${item.id === selectedBinding.defaultModelId ? ` — ${t('default')}` : ''}`}
                    />
                  ))}
                </FormSelect>
              </FormGroup>
            ) : (
              <p data-testid="agent-default-model" className="pf-v6-u-my-sm">
                {t('defaultModel')}: {selectedModel.displayName} (
                <code>{selectedModel.id}</code>)
              </p>
            ))}
          <FormGroup label={t('provider')} fieldId="agent-provider">
            <FormSelect
              id="agent-provider"
              data-testid="agent-provider"
              value={providerValue}
              isDisabled={busy || !!sandboxName}
              aria-describedby="agent-provider-help"
              onChange={(_event, value) => {
                setProviderSelection(
                  value === NEW_PROVIDER
                    ? { kind: 'new' }
                    : value.startsWith(EXISTING_PROVIDER)
                      ? {
                          kind: 'existing',
                          name: value.slice(EXISTING_PROVIDER.length),
                        }
                      : { kind: 'none' },
                );
                setApiKey('');
                attempt.current = null;
              }}
            >
              <FormSelectOption
                value=""
                label={
                  selectedChoice ? t('chooseProvider') : t('selectAgentFirst')
                }
                isPlaceholder
              />
              {selectedBinding && isWorkspaceAdmin && (
                <FormSelectOption
                  value={NEW_PROVIDER}
                  label={t('newProviderFor', {
                    provider: selectedBinding.displayName,
                  })}
                />
              )}
              {compatibleProviders.map((provider) => (
                <FormSelectOption
                  key={provider.metadata.name}
                  value={`${EXISTING_PROVIDER}${provider.metadata.name}`}
                  label={provider.metadata.name}
                />
              ))}
              {providerSelection.kind === 'created' &&
                !compatibleProviders.some(
                  (provider) =>
                    provider.metadata.name === providerSelection.name,
                ) && (
                  <FormSelectOption
                    value={`${EXISTING_PROVIDER}${providerSelection.name}`}
                    label={providerSelection.name}
                  />
                )}
            </FormSelect>
            <FormHelperText>
              <HelperText>
                <HelperTextItem id="agent-provider-help">
                  {selectedChoice
                    ? t(
                        isWorkspaceAdmin
                          ? 'providerHelp'
                          : 'existingProviderHelp',
                      )
                    : t('providerBeforeAgentHelp')}
                </HelperTextItem>
              </HelperText>
            </FormHelperText>
          </FormGroup>
          {addingProvider && (
            <FormGroup
              label={selectedBinding?.credentialLabel ?? t('apiKey')}
              fieldId="agent-key"
              isRequired
            >
              <TextInput
                id="agent-key"
                data-testid="agent-key"
                type="password"
                autoComplete="off"
                isRequired
                aria-describedby="agent-key-help"
                value={apiKey}
                isDisabled={busy || !!sandboxName}
                onChange={(_event, value) => setApiKey(value)}
              />
              <FormHelperText>
                <HelperText>
                  <HelperTextItem id="agent-key-help">
                    {t('apiKeyHelp')}
                  </HelperTextItem>
                </HelperText>
              </FormHelperText>
            </FormGroup>
          )}
          {progress && (
            <p role="status" aria-live="polite" data-testid="agent-progress">
              {progress}
            </p>
          )}
          {conflict && (
            <Alert variant="warning" isInline title={t('conflict')}>
              {conflict}
            </Alert>
          )}
          {error && (
            <Alert variant="danger" isInline title={t('createFailed')}>
              {error}
            </Alert>
          )}
          {sandboxName && (
            <Alert variant="info" isInline title={t('sandboxCreated')}>
              <Link
                to={`/workspaces/${encodeURIComponent(workspace)}/sandboxes/${encodeURIComponent(sandboxName)}`}
              >
                {sandboxName}
              </Link>
            </Alert>
          )}
          <ActionGroup>
            {sandboxName && error && (
              <Button
                variant="secondary"
                onClick={() => void retryOpening()}
                isDisabled={busy}
                data-testid="agent-retry-opening"
              >
                {t('retryOpening')}
              </Button>
            )}
            {!sandboxName && (
              <Button
                type="submit"
                isLoading={busy}
                isDisabled={!canSubmit}
                data-testid="create-agent"
              >
                {t('create')}
              </Button>
            )}
            {!sandboxName && addingProvider && !!apiKey.trim() && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void saveProviderForAdvanced()}
                isDisabled={busy || !choice || !!sandboxName}
                data-testid="agent-save-provider"
              >
                {t('saveProvider')}
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              onClick={openAdvanced}
              isDisabled={!choice || busy || !!sandboxName}
              data-testid="agent-advanced"
            >
              {t('advanced')}
            </Button>
            <Link to={`/workspaces/${encodeURIComponent(workspace)}`}>
              {t('cancel')}
            </Link>
          </ActionGroup>
        </Form>
      )}
    </PageSection>
  );
};

export default NewAgentPage;
