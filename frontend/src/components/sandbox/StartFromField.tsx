import {
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Content,
  DescriptionList,
  DescriptionListDescription,
  DescriptionListGroup,
  DescriptionListTerm,
  FormGroup,
  FormHelperText,
  Gallery,
  HelperText,
  HelperTextItem,
  Label,
  TextInput,
} from '@patternfly/react-core';

import { useDefaultSandboxImage } from '../../api/auth';
import { useTemplates } from '../../api/templates';
import type {
  CreateSandboxForm,
  StartFrom,
} from '../../hooks/useCreateSandboxForm';
import { useI18n } from '../../i18n';
import type { SandboxTemplate } from '../../types';

// The annotation of a template that says what it is for, in a sentence. A
// template has a name, labels and annotations and no description of its own.
export const TEMPLATE_DESCRIPTION_ANNOTATION = 'description';

type StartFromFieldProps = {
  workspace: string;
  form: CreateSandboxForm;
};

type OptionCardProps = {
  id: string;
  title: React.ReactNode;
  isSelected: boolean;
  onSelect: () => void;
  children: React.ReactNode;
};

// One thing to start from. The whole card is the radio button.
const OptionCard: React.FC<OptionCardProps> = ({
  id,
  title,
  isSelected,
  onSelect,
  children,
}) => (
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
        name: 'sandbox-start-from',
        selectableActionId: `${id}-input`,
        selectableActionAriaLabelledby: `${id}-title`,
        onChange: onSelect,
        selectableActionProps: { 'data-testid': `${id}-input` },
      }}
    >
      <CardTitle id={`${id}-title`}>{title}</CardTitle>
    </CardHeader>
    <CardBody>{children}</CardBody>
  </Card>
);

// A digest is 64 hexadecimal characters. A card shows its first twelve, as
// `docker images` does; the whole reference is what is sent, and what the
// review step and the sandbox's page show.
export const shortImage = (image: string): string =>
  image.replace(/@sha256:([0-9a-f]{12})[0-9a-f]+$/, '@sha256:$1…');

// An image reference, which is long and has no spaces to break at.
const ImageRef: React.FC<{ image: string; testId?: string }> = ({
  image,
  testId,
}) => (
  <Content
    component="small"
    className="pf-v6-u-font-family-monospace"
    style={{ overflowWrap: 'anywhere' }}
    title={image}
    data-testid={testId}
  >
    {shortImage(image)}
  </Content>
);

const TemplateBody: React.FC<{ template: SandboxTemplate }> = ({
  template,
}) => {
  const { t } = useI18n('sandboxes');
  const workload = template.spec.workload;
  const description =
    template.metadata.annotations?.[TEMPLATE_DESCRIPTION_ANNOTATION];
  const resources = [
    workload?.resources?.cpu &&
      t('create.startFrom.template.cpu', { value: workload.resources.cpu }),
    workload?.resources?.memory &&
      t('create.startFrom.template.memory', {
        value: workload.resources.memory,
      }),
    workload?.resources?.gpu?.count &&
      t('create.startFrom.template.gpu', {
        count: workload.resources.gpu.count,
      }),
  ].filter(Boolean);
  const variables = Object.keys(workload?.environment ?? {});

  return (
    <>
      {description && <Content component="p">{description}</Content>}
      <DescriptionList isCompact>
        <DescriptionListGroup>
          <DescriptionListTerm>
            {t('create.startFrom.template.image')}
          </DescriptionListTerm>
          <DescriptionListDescription>
            {workload?.image ? (
              <ImageRef image={workload.image} />
            ) : (
              t('create.startFrom.template.defaultImage')
            )}
          </DescriptionListDescription>
        </DescriptionListGroup>
        {resources.length > 0 && (
          <DescriptionListGroup>
            <DescriptionListTerm>
              {t('create.startFrom.template.resources')}
            </DescriptionListTerm>
            <DescriptionListDescription>
              {resources.join(', ')}
            </DescriptionListDescription>
          </DescriptionListGroup>
        )}
        {variables.length > 0 && (
          <DescriptionListGroup>
            <DescriptionListTerm>
              {t('create.startFrom.template.environment')}
            </DescriptionListTerm>
            <DescriptionListDescription>
              {t('create.startFrom.template.environmentValue', {
                names: variables.join(', '),
              })}
            </DescriptionListDescription>
          </DescriptionListGroup>
        )}
      </DescriptionList>
    </>
  );
};

// What the sandbox starts from, as the first choice of Create sandbox: the
// default image, one of the workspace's templates, or an image the person
// names. Every card is something the gateway or the workspace holds; the
// dashboard keeps no catalog of its own (there is no list-images API, and
// what an image holds is its maintainer's to say).
const StartFromField: React.FC<StartFromFieldProps> = ({ workspace, form }) => {
  const { t } = useI18n('sandboxes');
  const defaultImage = useDefaultSandboxImage();
  const templates = useTemplates(workspace);
  const { startFrom, setStartFrom } = form;
  const isSelected = (candidate: StartFrom): boolean =>
    candidate.kind === startFrom.kind &&
    (candidate.kind !== 'template' ||
      (startFrom.kind === 'template' && startFrom.name === candidate.name));

  return (
    <>
      <FormGroup
        label={t('create.startFrom.label')}
        role="radiogroup"
        fieldId="sandbox-start-from"
        data-testid="sandbox-start-from"
      >
        <Gallery
          hasGutter
          minWidths={{ default: '260px' }}
          maxWidths={{ default: '1fr' }}
        >
          <OptionCard
            id="start-from-default"
            title={t('create.startFrom.default.title')}
            isSelected={isSelected({ kind: 'default' })}
            onSelect={() => setStartFrom({ kind: 'default' })}
          >
            {defaultImage ? (
              <>
                {defaultImage.description && (
                  <Content
                    component="p"
                    data-testid="start-from-default-description"
                  >
                    {defaultImage.description}
                  </Content>
                )}
                <ImageRef
                  image={defaultImage.image}
                  testId="start-from-default-image"
                />
              </>
            ) : (
              <Content component="p" data-testid="start-from-default-unknown">
                {t('create.startFrom.default.unknown')}
              </Content>
            )}
          </OptionCard>
          {(templates.data ?? []).map((template) => {
            const name = template.metadata.name;
            return (
              <OptionCard
                key={name}
                id={`start-from-template-${name}`}
                title={
                  <>
                    {name}{' '}
                    <Label isCompact color="blue">
                      {t('create.startFrom.template.badge')}
                    </Label>
                  </>
                }
                isSelected={isSelected({ kind: 'template', name })}
                onSelect={() => setStartFrom({ kind: 'template', name })}
              >
                <TemplateBody template={template} />
              </OptionCard>
            );
          })}
          <OptionCard
            id="start-from-image"
            title={t('create.startFrom.image.title')}
            isSelected={isSelected({ kind: 'image' })}
            onSelect={() => setStartFrom({ kind: 'image' })}
          >
            <Content component="p">{t('create.startFrom.image.body')}</Content>
          </OptionCard>
        </Gallery>
        {templates.isError && (
          <FormHelperText>
            <HelperText>
              <HelperTextItem
                variant="warning"
                data-testid="start-from-templates-unavailable"
              >
                {t('create.startFrom.template.unavailable')}
              </HelperTextItem>
            </HelperText>
          </FormHelperText>
        )}
        {startFrom.kind === 'template' && (
          <FormHelperText>
            <HelperText>
              <HelperTextItem data-testid="start-from-template-help">
                {t('create.startFrom.template.selected')}
              </HelperTextItem>
            </HelperText>
          </FormHelperText>
        )}
      </FormGroup>
      {startFrom.kind === 'image' && (
        <FormGroup
          label={t('create.startFrom.image.fieldLabel')}
          isRequired
          fieldId="sandbox-image"
        >
          <TextInput
            id="sandbox-image"
            data-testid="sandbox-image-input"
            value={form.image}
            onChange={(_event, value) => form.setImage(value)}
            placeholder={t('create.startFrom.image.placeholder')}
          />
          <FormHelperText>
            <HelperText>
              <HelperTextItem data-testid="sandbox-image-help">
                {form.isResolved
                  ? t('create.startFrom.image.resolved', {
                      image: form.resolvedImage,
                    })
                  : t('create.startFrom.image.help')}
              </HelperTextItem>
            </HelperText>
          </FormHelperText>
        </FormGroup>
      )}
    </>
  );
};

export default StartFromField;
