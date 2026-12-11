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

import { useI18n } from '../i18n';
import type { Provider, ProviderProfile } from '../types';
import { credentialStorageKey } from '../utils/providerCredentials';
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
  // True when creating a credential imports the profile first.
  importsProfile: boolean;
  providers: Provider[];
  // The profiles the workspace sees, to tell which providers serve models.
  profiles: ProviderProfile[];
  canCreate: boolean;
  value: CredentialMode;
  onChange: (value: CredentialMode) => void;
  // The values typed for a new credential, by storage key.
  values: Record<string, string>;
  onValues: (values: Record<string, string>) => void;
  newProviderName: string;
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

// One dropdown for every agent: the providers that suit it first, then the
// workspace's others, then a new one, then none.
const AgentCredentialField: React.FC<AgentCredentialFieldProps> = ({
  workspace,
  agentName,
  program,
  profile,
  importsProfile,
  providers,
  profiles,
  canCreate,
  value,
  onChange,
  values,
  onValues,
  newProviderName,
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
  const others = providers.filter(
    (provider) => !recommended.includes(provider),
  );
  const selected =
    value.kind === 'existing'
      ? providers.find((provider) => provider.metadata.name === value.name)
      : undefined;
  const isRecommended = selected ? recommended.includes(selected) : false;
  const hosts = (profile?.endpoints ?? []).join(', ');
  const profileName = (type: string) =>
    profiles.find((candidate) => candidate.id === type)?.displayName ?? type;

  const newLabel = profile
    ? t('newAgent.credential.newFor', { profile: profile.displayName })
    : t('newAgent.credential.newProvider');
  const toggleText =
    value.kind === 'existing'
      ? value.name
      : value.kind === 'new'
        ? newLabel
        : t('newAgent.credential.none');

  const option = (provider: Provider) => (
    <SelectOption
      key={provider.metadata.name}
      value={provider.metadata.name}
      description={t('newAgent.credential.ofProfile', {
        profile: profileName(provider.type),
      })}
      data-testid={`new-agent-existing-${provider.metadata.name}`}
    >
      {provider.metadata.name}
    </SelectOption>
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
      ? profile
        ? t('newAgent.credential.noneHelp', { hosts })
        : t('newAgent.credential.noneAnyHelp')
      : value.kind === 'existing'
        ? isRecommended
          ? t('newAgent.credential.existingHelp')
          : profile
            ? t('newAgent.credential.otherHelp', {
                profile: profile.displayName,
                agent: agentName,
              })
            : t('newAgent.credential.noProfile')
        : undefined;

  return (
    <FormGroup
      label={t('newAgent.credential.label')}
      labelHelp={
        <FieldHelp label={t('newAgent.credential.label')}>
          {profile
            ? t('newAgent.credential.whyProfile', {
                agent: agentName,
                profile: profile.id,
              })
            : t('newAgent.credential.whyAny', { agent: agentName })}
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
            {toggleText}
            {isRecommended && ` · ${t('newAgent.credential.recommended')}`}
          </MenuToggle>
        )}
      >
        {recommended.length > 0 && (
          <SelectGroup
            label={
              profile
                ? t('newAgent.credential.forAgent', { agent: agentName })
                : t('newAgent.credential.lists', { program })
            }
          >
            <SelectList>{recommended.map(option)}</SelectList>
          </SelectGroup>
        )}
        {others.length > 0 && (
          <SelectGroup
            label={
              recommended.length > 0
                ? t('newAgent.credential.others')
                : t('newAgent.credential.inWorkspace', { workspace })
            }
          >
            <SelectList>{others.map(option)}</SelectList>
          </SelectGroup>
        )}
        {providers.length > 0 && <Divider />}
        <SelectList>
          {canCreate && (
            <SelectOption
              value={NEW}
              description={
                profile
                  ? importsProfile
                    ? t('newAgent.credential.newImportsHelp', {
                        profile: profile.id,
                      })
                    : t('newAgent.credential.newHelp')
                  : t('newAgent.credential.newProviderHelp')
              }
              data-testid="new-agent-add-credential"
            >
              {newLabel}
            </SelectOption>
          )}
          <SelectOption value={NONE} data-testid="new-agent-no-credential">
            {t('newAgent.credential.none')}
          </SelectOption>
        </SelectList>
      </Select>
      {help && (
        <FormHelperText>
          <HelperText>
            <HelperTextItem
              variant={
                value.kind === 'existing' && !isRecommended && profile
                  ? 'warning'
                  : 'default'
              }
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
                  onChange={(_event, typed) =>
                    onValues({ ...values, [key]: typed })
                  }
                />
              </FormGroup>
            );
          })}
          <HelperText>
            <HelperTextItem>
              {credentialHint ? `${credentialHint} ` : ''}
              {t('newAgent.credential.saved', {
                provider: newProviderName,
                profile: profile.id,
              })}
              {importsProfile &&
                ` ${t('newAgent.credential.imports', { profile: profile.id })}`}
            </HelperTextItem>
          </HelperText>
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
