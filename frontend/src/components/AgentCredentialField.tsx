import { useState } from 'react';
import {
  Divider,
  Flex,
  FlexItem,
  FormGroup,
  FormHelperText,
  HelperText,
  HelperTextItem,
  Label,
  MenuToggle,
  Select,
  SelectList,
  SelectOption,
  TextInput,
} from '@patternfly/react-core';
import { CheckCircleIcon, PlusCircleIcon } from '@patternfly/react-icons';

import { useI18n } from '../i18n';
import type { Provider, ProviderProfile } from '../types';
import {
  credentialLabel,
  credentialStorageKey,
} from '../utils/providerCredentials';
import FieldHelp from './FieldHelp';
import CustomEndpointProviderModal from './provider/CustomEndpointProviderModal';
import ProviderFormModal from './provider/ProviderFormModal';

// What the agent's sandbox gets as its credential.
export type CredentialMode =
  { kind: 'existing'; name: string } | { kind: 'new' } | { kind: 'none' };

type AgentCredentialFieldProps = {
  workspace: string;
  // The agent's display name.
  agentName: string;
  // The program the agent runs, the first word of its command.
  program?: string;
  // The profile the agent's template names, as the workspace sees it or as
  // it will be once imported. Absent for an agent that works with any model
  // provider.
  profile?: ProviderProfile;
  providers: Provider[];
  // The profiles the workspace sees, to tell which providers serve models.
  profiles: ProviderProfile[];
  canCreate: boolean;
  value: CredentialMode;
  onChange: (value: CredentialMode) => void;
  // The values typed for a new credential, by storage key.
  values: Record<string, string>;
  onValues: (values: Record<string, string>) => void;
  credentialHint?: string;
};

const NEW = '\u0000new';
const NONE = '\u0000none';

// Whether a profile lets the agent's program through: one of its binaries is
// the program, by name, as the image installs it.
const listsProgram = (profile: ProviderProfile, program: string): boolean => {
  const name = program.split('/').pop();
  return (
    Boolean(name) &&
    (profile.binaries ?? []).some(
      (binary) =>
        binary.path === program ||
        binary.path.split('/').pop() === name ||
        binary.path.split('/').some((part) => part.startsWith(`${name}-`)),
    )
  );
};

// The providers that suit the agent: those of its profile, or, for an agent
// that names none, those whose profile lets its program through.
export const recommendedProviders = (
  providers: Provider[],
  profile: ProviderProfile | undefined,
  profiles: ProviderProfile[],
  program: string | undefined,
): Provider[] =>
  profile
    ? providers.filter((provider) => provider.type === profile.id)
    : program
      ? providers.filter((provider) => {
          const of = profiles.find(
            (candidate) => candidate.id === provider.type,
          );
          return of ? listsProgram(of, program) : false;
        })
      : [];

// One dropdown for every agent: none at the top, the workspace's providers
// with the ones that suit the agent first and marked, a new one at the
// bottom.
const AgentCredentialField: React.FC<AgentCredentialFieldProps> = ({
  workspace,
  agentName,
  program,
  profile,
  providers,
  profiles,
  canCreate,
  value,
  onChange,
  values,
  onValues,
  credentialHint,
}) => {
  const { t } = useI18n('sandboxes');
  const [isOpen, setOpen] = useState(false);
  const [isFormOpen, setFormOpen] = useState(false);
  const [isCustomOpen, setCustomOpen] = useState(false);

  const recommended = recommendedProviders(
    providers,
    profile,
    profiles,
    program,
  );
  const ordered = [
    ...recommended,
    ...providers.filter((provider) => !recommended.includes(provider)),
  ];
  const selected =
    value.kind === 'existing'
      ? providers.find((provider) => provider.metadata.name === value.name)
      : undefined;
  const isRecommended = selected ? recommended.includes(selected) : false;
  const profileName = (type: string) =>
    profiles.find((candidate) => candidate.id === type)?.displayName ?? type;

  const badge = (
    <Label
      isCompact
      color="green"
      icon={<CheckCircleIcon />}
      data-testid="new-agent-recommended"
    >
      {t('newAgent.credential.recommended')}
    </Label>
  );

  const onSelect = (picked: string) => {
    setOpen(false);
    if (picked === NONE) onChange({ kind: 'none' });
    else if (picked === NEW) {
      // An agent with a profile takes the credential right here. One without
      // gets the Add provider form, which knows every profile.
      if (profile) onChange({ kind: 'new' });
      else setFormOpen(true);
    } else onChange({ kind: 'existing', name: picked });
  };

  const help =
    value.kind === 'none'
      ? t('newAgent.credential.noneHelp')
      : value.kind === 'existing' && !isRecommended
        ? profile
          ? t('newAgent.credential.otherHelp', { agent: agentName })
          : t('newAgent.credential.noProfile', { program })
        : undefined;

  return (
    <FormGroup
      label={t('newAgent.credential.label')}
      labelHelp={
        <FieldHelp label={t('newAgent.credential.label')}>
          {profile
            ? t('newAgent.credential.whyProfile', { profile: profile.id })
            : t('newAgent.credential.whyAny', { agent: agentName, program })}
        </FieldHelp>
      }
      fieldId="new-agent-credential"
      data-testid="new-agent-credential"
    >
      <Select
        isOpen={isOpen}
        selected={
          value.kind === 'existing'
            ? value.name
            : value.kind === 'new'
              ? NEW
              : NONE
        }
        onSelect={(_event, picked) => onSelect(String(picked))}
        onOpenChange={setOpen}
        popperProps={{ appendTo: () => document.body }}
        toggle={(ref) => (
          <MenuToggle
            ref={ref}
            id="new-agent-credential"
            isFullWidth
            isExpanded={isOpen}
            onClick={() => setOpen((open) => !open)}
            data-testid="new-agent-credential-toggle"
          >
            <Flex
              spaceItems={{ default: 'spaceItemsSm' }}
              alignItems={{ default: 'alignItemsCenter' }}
              flexWrap={{ default: 'nowrap' }}
            >
              <FlexItem>
                {value.kind === 'existing'
                  ? value.name
                  : value.kind === 'new'
                    ? t('newAgent.credential.creating')
                    : t('newAgent.credential.none')}
              </FlexItem>
              {isRecommended && <FlexItem>{badge}</FlexItem>}
            </Flex>
          </MenuToggle>
        )}
      >
        <SelectList>
          <SelectOption value={NONE} data-testid="new-agent-no-credential">
            {t('newAgent.credential.none')}
          </SelectOption>
        </SelectList>
        {ordered.length > 0 && <Divider />}
        <SelectList>
          {ordered.map((provider) => (
            <SelectOption
              key={provider.metadata.name}
              value={provider.metadata.name}
              description={t('newAgent.credential.ofProfile', {
                profile: profileName(provider.type),
              })}
              data-testid={`new-agent-existing-${provider.metadata.name}`}
            >
              <Flex
                spaceItems={{ default: 'spaceItemsSm' }}
                alignItems={{ default: 'alignItemsCenter' }}
                flexWrap={{ default: 'nowrap' }}
              >
                <FlexItem>{provider.metadata.name}</FlexItem>
                {recommended.includes(provider) && <FlexItem>{badge}</FlexItem>}
              </Flex>
            </SelectOption>
          ))}
        </SelectList>
        {canCreate && (
          <>
            <Divider />
            <SelectList>
              <SelectOption
                value={NEW}
                icon={<PlusCircleIcon />}
                description={
                  profile
                    ? t('newAgent.credential.ofProfile', {
                        profile: profile.displayName,
                      })
                    : undefined
                }
                data-testid="new-agent-add-credential"
              >
                {t('newAgent.credential.create')}
              </SelectOption>
            </SelectList>
          </>
        )}
      </Select>
      {help && (
        <FormHelperText>
          <HelperText>
            <HelperTextItem
              variant={value.kind === 'existing' ? 'warning' : 'default'}
              data-testid="new-agent-credential-help"
            >
              {help}
            </HelperTextItem>
          </HelperText>
        </FormHelperText>
      )}
      {value.kind === 'new' && profile && (
        <div className="pf-v6-u-mt-md">
          {profile.credentials.map((credential) => {
            const key = credentialStorageKey(credential);
            return (
              <FormGroup
                key={credential.name}
                label={credentialLabel(credential.name)}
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
                  onChange={(_event, typed) =>
                    onValues({ ...values, [key]: typed })
                  }
                />
              </FormGroup>
            );
          })}
          {credentialHint && (
            <HelperText>
              <HelperTextItem data-testid="new-agent-credential-hint">
                {credentialHint}
              </HelperTextItem>
            </HelperText>
          )}
        </div>
      )}
      {isFormOpen && (
        <ProviderFormModal
          mode="create"
          workspace={workspace}
          isOpen
          onClose={() => setFormOpen(false)}
          onSuccess={(name) => {
            if (name) onChange({ kind: 'existing', name });
          }}
          onCustomEndpoint={() => setCustomOpen(true)}
        />
      )}
      {isCustomOpen && (
        <CustomEndpointProviderModal
          workspace={workspace}
          isOpen
          onClose={() => setCustomOpen(false)}
          onCreated={(name) => onChange({ kind: 'existing', name })}
        />
      )}
    </FormGroup>
  );
};

export default AgentCredentialField;
