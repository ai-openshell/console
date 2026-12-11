import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Content,
  ExpandableSection,
  Form,
  FormGroup,
  FormHelperText,
  FormSection,
  FormSelect,
  FormSelectOption,
  HelperText,
  HelperTextItem,
  List,
  ListItem,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  TextInput,
} from '@patternfly/react-core';

import { useProviders } from '../api/providers';
import { useApplyApprovalMode } from '../api/sandboxSettings';
import {
  AGENT_ANNOTATIONS,
  SANDBOX_AGENT_LABEL,
  agentFromTemplate,
  shellWords,
  starterFor,
} from '../agents/agents';
import { useCreateSandboxFromTemplate, useTemplate } from '../api/templates';
import { useAlerts } from '../app/AlertContext';
import { useI18n } from '../i18n';
import { POLICY_REQUIRED, parseLabels } from '../hooks/useCreateSandboxForm';
import { usePolicyText } from '../hooks/usePolicyText';
import { useSandboxLaunchOptions } from '../hooks/useSandboxLaunchOptions';
import KeyValueEditor from './KeyValueEditor';
import { policyTemplates } from './policy/policyTemplates';
import PolicyTextField from './policy/PolicyTextField';
import ApprovalModeFailureAlert from './sandbox/ApprovalModeFailureAlert';
import SandboxLaunchFields from './sandbox/SandboxLaunchFields';
import { rowsToRecord, type KeyValueRow } from '../utils/sandboxOptions';

type CreateSandboxFromTemplateModalProps = {
  workspace: string;
  templateName: string;
  isOpen: boolean;
  onClose: () => void;
};

const CreateSandboxFromTemplateModal: React.FC<
  CreateSandboxFromTemplateModalProps
> = ({ workspace, templateName, isOpen, onClose }) => {
  const { t } = useI18n('sandboxes');
  const providers = useProviders(workspace);
  const createFromTemplate = useCreateSandboxFromTemplate(workspace);
  const { addSuccess } = useAlerts();
  const [name, setName] = useState('');
  // A template that is an agent says what it runs and what it needs; a
  // starter's also says what was tested. None of it is created here: the
  // providers are the workspace's, chosen below.
  const template = useTemplate(workspace, templateName);
  const agent = template.data ? agentFromTemplate(template.data) : undefined;
  const starter = starterFor(agent?.starterId);
  const [selectedProviders, setSelectedProviders] = useState<string[]>([]);
  const [policyTemplateId, setPolicyTemplateId] = useState(
    policyTemplates[0].id,
  );
  const [policyText, setPolicyText] = useState(
    JSON.stringify(policyTemplates[0].policy, null, 2),
  );
  const [isPolicyExpanded, setPolicyExpanded] = useState(false);
  // What a template does not hold and the sandbox can still be given: its own
  // labels and annotations, its main command, the services to expose and the
  // approval mode. The workload stays the template's.
  const [labelsText, setLabelsText] = useState('');
  const [isGeneratedExpanded, setGeneratedExpanded] = useState(false);
  const [annotationRows, setAnnotationRows] = useState<KeyValueRow[]>([]);
  const [isAdvancedExpanded, setAdvancedExpanded] = useState(false);
  const launch = useSandboxLaunchOptions();
  const approvalMode = useApplyApprovalMode(workspace);

  // The policy is read from whatever it was given as: the JSON of a preset,
  // or a policy file, YAML or JSON, pasted or loaded over it.
  const { error: readError, parsed: parsedPolicy } = usePolicyText(policyText);
  const policyError = policyText.trim() ? readError : POLICY_REQUIRED;
  const activeTemplate = useMemo(
    () =>
      policyTemplates.find((candidate) => candidate.id === policyTemplateId),
    [policyTemplateId],
  );
  const labels = parseLabels(labelsText);
  // A field of the folded section that holds a value keeps the section
  // open: whatever it holds is sent, so it is never sent out of sight.
  const hasOptionalValues = name !== '' || labelsText !== '';
  const { record: annotations, error: annotationsError } =
    rowsToRecord(annotationRows);
  // The section opens by itself around a field that needs correcting.
  const hasAdvancedError = Boolean(annotationsError) || !launch.isValid;
  const isValid =
    !policyError &&
    Boolean(parsedPolicy) &&
    labels !== null &&
    !hasAdvancedError;

  const applyPolicyTemplate = (id: string) => {
    setPolicyTemplateId(id);
    const template = policyTemplates.find((candidate) => candidate.id === id);
    if (template) {
      setPolicyText(JSON.stringify(template.policy, null, 2));
    }
  };

  const toggleProvider = (providerName: string, checked: boolean) => {
    setSelectedProviders((current) =>
      checked
        ? [...current, providerName]
        : current.filter((item) => item !== providerName),
    );
  };

  const reset = () => {
    setName('');
    setSelectedProviders([]);
    setPolicyExpanded(false);
    setLabelsText('');
    setGeneratedExpanded(false);
    setAnnotationRows([]);
    setAdvancedExpanded(false);
    launch.reset();
    applyPolicyTemplate(policyTemplates[0].id);
  };

  const close = () => {
    reset();
    createFromTemplate.reset();
    approvalMode.reset();
    onClose();
  };

  // What a sandbox of an agent carries, so that its page offers to start
  // the agent: what the person typed wins over it.
  const agentLabels = (typed: Record<string, string>) => {
    const all = agent
      ? { [SANDBOX_AGENT_LABEL]: agent.templateName, ...typed }
      : typed;
    return Object.keys(all).length > 0 ? all : undefined;
  };
  const agentAnnotations = (typed: Record<string, string>) => {
    const all =
      agent && agent.command.length > 0
        ? {
            [AGENT_ANNOTATIONS.displayName]: agent.displayName,
            [AGENT_ANNOTATIONS.command]: JSON.stringify(agent.command),
            ...typed,
          }
        : typed;
    return Object.keys(all).length > 0 ? all : undefined;
  };

  const submit = () => {
    if (!isValid || !parsedPolicy || labels === null) {
      return;
    }
    const mode = launch.approvalMode;
    createFromTemplate.mutate(
      {
        name: name || undefined,
        templateName,
        providers: selectedProviders.length > 0 ? selectedProviders : undefined,
        policy: parsedPolicy,
        labels: agentLabels(labels),
        annotations: agentAnnotations(annotations),
        ...launch.payload,
      },
      {
        onSuccess: async (sandbox) => {
          // The approval mode is a setting of the sandbox, written once the
          // sandbox exists. If that fails the sandbox stays and the modal
          // says so instead of closing.
          if (await approvalMode.apply(sandbox, mode)) {
            addSuccess(`Sandbox created from template "${templateName}"`);
            close();
          }
        },
      },
    );
  };

  if (approvalMode.failure) {
    return (
      <Modal
        variant="medium"
        isOpen={isOpen}
        onClose={close}
        aria-label="Create sandbox from template"
      >
        <ModalHeader title={`Create sandbox from "${templateName}"`} />
        <ModalBody>
          <ApprovalModeFailureAlert failure={approvalMode.failure} />
        </ModalBody>
        <ModalFooter>
          <Button
            variant="primary"
            onClick={close}
            data-testid="create-from-template-done"
          >
            Close
          </Button>
        </ModalFooter>
      </Modal>
    );
  }

  // While the create is in flight the form cannot be closed. Closing it
  // lets go of the request, and what follows a create that succeeds (the
  // approval mode, which is written once the sandbox exists) would then never
  // run: the sandbox would be created without it and nothing would say so.
  const isBusy = createFromTemplate.isPending || approvalMode.isApplying;

  return (
    <Modal
      variant="medium"
      isOpen={isOpen}
      onClose={isBusy ? undefined : close}
      aria-label="Create sandbox from template"
    >
      <ModalHeader
        title={`Create sandbox from "${templateName}"`}
        description="The template sets the image, environment and resources. You add providers, a policy and a command."
      />
      <ModalBody>
        {agent && (
          <Alert
            variant="info"
            isInline
            className="pf-v6-u-mb-md"
            title={
              agent.command.length > 0
                ? `${agent.displayName}: start it from the sandbox's terminal with ${shellWords(agent.command)}`
                : agent.displayName
            }
            data-testid="from-template-agent"
          >
            {starter?.prerequisites.length ? (
              <List>
                {starter.prerequisites.map((item) => (
                  <ListItem key={item}>{item}</ListItem>
                ))}
              </List>
            ) : agent.profiles.length > 0 ? (
              <Content component="p">
                Attach a provider of the {agent.profiles.join(', ')} profile.
              </Content>
            ) : null}
            <Content component="p" data-testid="from-template-agent-verified">
              {starter?.verified
                ? `Tested on gateway ${starter.verified.gateway} with the ${starter.verified.drivers.join(', ')} driver (${starter.verified.date}).`
                : 'Not verified end to end by the console.'}{' '}
              Nothing here creates a provider or a credential: attach one the
              workspace has.
            </Content>
          </Alert>
        )}
        <Form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <FormGroup
            label="Policy"
            isRequired
            fieldId="from-template-policy-template"
          >
            <FormSelect
              id="from-template-policy-template"
              data-testid="from-template-policy-template-select"
              value={policyTemplateId}
              onChange={(_event, value) => applyPolicyTemplate(value)}
            >
              {policyTemplates.map((template) => (
                <FormSelectOption
                  key={template.id}
                  value={template.id}
                  label={template.name}
                />
              ))}
            </FormSelect>
            {activeTemplate && (
              <FormHelperText>
                <HelperText>
                  <HelperTextItem>{activeTemplate.description}</HelperTextItem>
                </HelperText>
              </FormHelperText>
            )}
          </FormGroup>
          <ExpandableSection
            toggleText="Edit policy file"
            isExpanded={isPolicyExpanded || Boolean(policyError)}
            onToggle={(_event, expanded) => setPolicyExpanded(expanded)}
            data-testid="from-template-policy-expand"
          >
            <PolicyTextField
              id="from-template-policy"
              data-testid="from-template-policy-input"
              value={policyText}
              onChange={setPolicyText}
              error={policyError}
            />
          </ExpandableSection>
          <FormGroup
            label="Providers"
            fieldId="from-template-providers"
            role="group"
          >
            {(providers.data ?? []).length === 0 ? (
              <FormHelperText>
                <HelperText>
                  <HelperTextItem>
                    No providers in this workspace.
                  </HelperTextItem>
                </HelperText>
              </FormHelperText>
            ) : (
              <>
                {(providers.data ?? []).map((provider) => (
                  <Checkbox
                    key={provider.metadata.name}
                    id={`from-template-provider-${provider.metadata.name}`}
                    data-testid={`from-template-provider-${provider.metadata.name}`}
                    label={`${provider.metadata.name} (${provider.type})`}
                    isChecked={selectedProviders.includes(
                      provider.metadata.name,
                    )}
                    onChange={(_event, checked) =>
                      toggleProvider(provider.metadata.name, checked)
                    }
                  />
                ))}
                <FormHelperText>
                  <HelperText>
                    <HelperTextItem>
                      Optional. Each provider adds a credential and the
                      endpoints it&apos;s for.
                    </HelperTextItem>
                  </HelperText>
                </FormHelperText>
              </>
            )}
          </FormGroup>
          {/* Optional fields, folded away as in the Create sandbox form.
              Only the name is generated when left empty. The section opens
              by itself around a field that needs correcting, and stays open
              while any of its fields holds a value. */}
          <ExpandableSection
            toggleText={t('create.optionalSectionFromTemplate')}
            isExpanded={
              isGeneratedExpanded || labels === null || hasOptionalValues
            }
            onToggle={(_event, expanded) => setGeneratedExpanded(expanded)}
            data-testid="from-template-generated-expand"
          >
            <FormSection>
              <FormGroup label="Name" fieldId="from-template-name">
                <TextInput
                  id="from-template-name"
                  data-testid="from-template-name-input"
                  value={name}
                  onChange={(_event, value) => setName(value)}
                  placeholder="Leave empty for a generated name"
                />
                <FormHelperText>
                  <HelperText>
                    <HelperTextItem>{t('create.nameHelper')}</HelperTextItem>
                  </HelperText>
                </FormHelperText>
              </FormGroup>
              <FormGroup label="Labels" fieldId="from-template-labels">
                <TextInput
                  id="from-template-labels"
                  data-testid="from-template-labels-input"
                  value={labelsText}
                  onChange={(_event, value) => setLabelsText(value)}
                  placeholder="team=ml, kind=agent"
                  validated={labels === null ? 'error' : 'default'}
                />
                <FormHelperText>
                  <HelperText>
                    <HelperTextItem
                      variant={labels === null ? 'error' : 'default'}
                    >
                      {labels === null
                        ? 'Enter comma-separated key=value pairs.'
                        : 'Optional. Comma-separated key=value pairs, used to filter the sandbox list.'}
                    </HelperTextItem>
                  </HelperText>
                </FormHelperText>
              </FormGroup>
            </FormSection>
          </ExpandableSection>
          <ExpandableSection
            toggleText="Advanced options"
            isExpanded={isAdvancedExpanded || hasAdvancedError}
            onToggle={(_event, expanded) => setAdvancedExpanded(expanded)}
            data-testid="from-template-advanced-expand"
          >
            <FormSection>
              <FormGroup
                label="Annotations"
                fieldId="from-template-annotations"
                role="group"
              >
                <KeyValueEditor
                  rows={annotationRows}
                  onChange={setAnnotationRows}
                  testIdPrefix="from-template-annotation"
                  addLabel="Add annotation"
                  itemLabel="Annotation"
                />
                <FormHelperText>
                  <HelperText>
                    <HelperTextItem
                      variant={annotationsError ? 'error' : 'default'}
                      data-testid="from-template-annotations-help"
                    >
                      {annotationsError ??
                        "Free-form metadata. Unlike labels, you can't filter by annotations."}
                    </HelperTextItem>
                  </HelperText>
                </FormHelperText>
              </FormGroup>
              <SandboxLaunchFields
                workspace={workspace}
                options={launch}
                idPrefix="from-template"
              />
            </FormSection>
          </ExpandableSection>
          {createFromTemplate.isError && (
            <Alert
              variant="danger"
              isInline
              title="Couldn't create the sandbox"
            >
              {(createFromTemplate.error as Error).message}
            </Alert>
          )}
        </Form>
      </ModalBody>
      <ModalFooter>
        <Button
          variant="primary"
          onClick={submit}
          isDisabled={!isValid || isBusy}
          isLoading={isBusy}
          data-testid="create-from-template-submit"
        >
          Create
        </Button>
        <Button
          variant="link"
          onClick={close}
          isDisabled={isBusy}
          data-testid="create-from-template-cancel"
        >
          Cancel
        </Button>
      </ModalFooter>
    </Modal>
  );
};

export default CreateSandboxFromTemplateModal;
