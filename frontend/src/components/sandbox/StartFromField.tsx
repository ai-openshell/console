import { useState } from 'react';
import {
  Divider,
  FormGroup,
  FormHelperText,
  HelperText,
  HelperTextItem,
  MenuToggle,
  Select,
  SelectGroup,
  SelectList,
  SelectOption,
  TextInput,
} from '@patternfly/react-core';

import { useDefaultSandboxImage } from '../../api/auth';
import { useTemplates } from '../../api/templates';
import type {
  CreateSandboxForm,
  StartFrom,
} from '../../hooks/useCreateSandboxForm';
import { useI18n } from '../../i18n';
import FieldHelp from '../FieldHelp';
import type { SandboxTemplate } from '../../types';

// The annotation of a template that says what it is for, in a sentence. A
// template has a name, labels and annotations and no description of its own.
export const TEMPLATE_DESCRIPTION_ANNOTATION = 'description';

type StartFromFieldProps = {
  workspace: string;
  form: CreateSandboxForm;
};

// A digest is 64 hexadecimal characters. The field shows its first twelve, as
// `docker images` does; the whole reference is what is sent, and what the
// review step and the sandbox's page show.
export const shortImage = (image: string): string =>
  image.replace(/@sha256:([0-9a-f]{12})[0-9a-f]+$/, '@sha256:$1…');

// An image reference, which is long and has no spaces to break at.
const ImageRef: React.FC<{ image: string; testId?: string }> = ({
  image,
  testId,
}) => (
  <span
    className="pf-v6-u-font-family-monospace"
    style={{ overflowWrap: 'anywhere' }}
    title={image}
    data-testid={testId}
  >
    {shortImage(image)}
  </span>
);

// The choices as the select knows them: one string to a choice.
const DEFAULT = 'default';
const OWN_IMAGE = 'image';
const templateValue = (name: string) => `template:${name}`;
const valueOf = (startFrom: StartFrom): string =>
  startFrom.kind === 'template'
    ? templateValue(startFrom.name)
    : startFrom.kind;
const startFromOf = (value: string): StartFrom =>
  value === DEFAULT
    ? { kind: 'default' }
    : value === OWN_IMAGE
      ? { kind: 'image' }
      : { kind: 'template', name: value.slice('template:'.length) };

const descriptionOf = (template: SandboxTemplate): string | undefined =>
  template.metadata.annotations?.[TEMPLATE_DESCRIPTION_ANNOTATION];

// What a template sets, in one line: its image, resources and the names of
// its environment variables.
const TemplateFacts: React.FC<{ template: SandboxTemplate }> = ({
  template,
}) => {
  const { t } = useI18n('sandboxes');
  const workload = template.spec.workload;
  const facts = [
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
    Object.keys(workload?.environment ?? {}).length > 0 &&
      t('create.startFrom.template.environment', {
        names: Object.keys(workload?.environment ?? {}).join(', '),
      }),
  ].filter(Boolean);
  // "Image <reference>", with the reference in its own type.
  const [before, after] = t('create.startFrom.template.image', {
    image: '\u0000',
  }).split('\u0000');
  return (
    <>
      {before}
      {workload?.image ? (
        <ImageRef image={workload.image} />
      ) : (
        t('create.startFrom.template.defaultImage')
      )}
      {after}
      {facts.length > 0 && ` · ${facts.join(', ')}`}
    </>
  );
};

// What the sandbox starts from, as one field of Create sandbox: the default
// image, one of the workspace's templates, or an image the person names.
// Every choice is something the gateway or the workspace holds; the dashboard
// keeps no catalog of its own (there is no list-images API, and what an image
// holds is its maintainer's to say). Under the field is what the choice is.
const StartFromField: React.FC<StartFromFieldProps> = ({ workspace, form }) => {
  const { t } = useI18n('sandboxes');
  const defaultImage = useDefaultSandboxImage();
  const templates = useTemplates(workspace);
  const [isOpen, setOpen] = useState(false);
  const { startFrom, setStartFrom } = form;
  const templateList = templates.data ?? [];
  const chosenTemplate =
    startFrom.kind === 'template'
      ? templateList.find(
          (template) => template.metadata.name === startFrom.name,
        )
      : undefined;

  const toggleText =
    startFrom.kind === 'template'
      ? t('create.startFrom.template.toggle', { name: startFrom.name })
      : startFrom.kind === 'image'
        ? t('create.startFrom.image.title')
        : t('create.startFrom.default.title');

  return (
    <>
      <FormGroup
        label={t('create.startFrom.label')}
        labelHelp={
          <FieldHelp
            label={t('create.startFrom.label')}
            data-testid="start-from-help"
          >
            {t('create.startFrom.help')}
            {!defaultImage && <> {t('create.startFrom.default.unknownHelp')}</>}
          </FieldHelp>
        }
        fieldId="sandbox-start-from"
        data-testid="sandbox-start-from"
      >
        <Select
          id="sandbox-start-from-select"
          isOpen={isOpen}
          selected={valueOf(startFrom)}
          onSelect={(_event, value) => {
            setStartFrom(startFromOf(String(value)));
            setOpen(false);
          }}
          onOpenChange={setOpen}
          // Over the page, not inside the wizard's scrolling body, which
          // clips it.
          popperProps={{ appendTo: () => document.body }}
          // PatternFly's scrollable menu scrolls each of its lists, which
          // puts a second scroll bar beside the default image. This menu
          // has three lists, so the whole menu scrolls as one instead.
          isScrollable={false}
          style={{ maxHeight: '60vh', overflowY: 'auto' }}
          toggle={(ref) => (
            <MenuToggle
              ref={ref}
              id="sandbox-start-from"
              onClick={() => setOpen((open) => !open)}
              isExpanded={isOpen}
              isFullWidth
              data-testid="sandbox-start-from-toggle"
            >
              {toggleText}
            </MenuToggle>
          )}
        >
          <SelectList>
            <SelectOption
              value={DEFAULT}
              description={
                defaultImage
                  ? (defaultImage.description ?? shortImage(defaultImage.image))
                  : t('create.startFrom.default.optionUnknown')
              }
            >
              {t('create.startFrom.default.title')}
            </SelectOption>
          </SelectList>
          {templateList.length > 0 && <Divider />}
          {templateList.length > 0 && (
            <SelectGroup label={t('create.startFrom.template.group')}>
              <SelectList>
                {templateList.map((template) => (
                  <SelectOption
                    key={template.metadata.name}
                    value={templateValue(template.metadata.name)}
                    description={
                      descriptionOf(template) ??
                      (template.spec.workload?.image
                        ? shortImage(template.spec.workload.image)
                        : t('create.startFrom.default.title'))
                    }
                  >
                    {template.metadata.name}
                  </SelectOption>
                ))}
              </SelectList>
            </SelectGroup>
          )}
          {/* Set apart, so that it does not read as one of the templates. */}
          <Divider />
          <SelectList>
            <SelectOption
              value={OWN_IMAGE}
              description={t('create.startFrom.image.body')}
            >
              {t('create.startFrom.image.title')}
            </SelectOption>
          </SelectList>
        </Select>
        <FormHelperText>
          <HelperText>
            {startFrom.kind === 'default' &&
              (defaultImage ? (
                <HelperTextItem>
                  {defaultImage.description && (
                    <span data-testid="start-from-default-description">
                      {defaultImage.description}{' '}
                    </span>
                  )}
                  <ImageRef
                    image={defaultImage.image}
                    testId="start-from-default-image"
                  />
                </HelperTextItem>
              ) : (
                <HelperTextItem data-testid="start-from-default-unknown">
                  {t('create.startFrom.default.unknown')}
                </HelperTextItem>
              ))}
            {startFrom.kind === 'template' && (
              <>
                {chosenTemplate && (
                  <HelperTextItem data-testid="start-from-template-details">
                    {descriptionOf(chosenTemplate) && (
                      <>{descriptionOf(chosenTemplate)} </>
                    )}
                    <TemplateFacts template={chosenTemplate} />
                  </HelperTextItem>
                )}
                <HelperTextItem data-testid="start-from-template-help">
                  {t('create.startFrom.template.selected')}
                </HelperTextItem>
              </>
            )}
            {templates.isError && (
              <HelperTextItem
                variant="warning"
                data-testid="start-from-templates-unavailable"
              >
                {t('create.startFrom.template.unavailable')}
              </HelperTextItem>
            )}
          </HelperText>
        </FormHelperText>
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
