import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardTitle,
  Content,
  FormGroup,
  FormHelperText,
  HelperText,
  HelperTextItem,
  Label,
  LabelGroup,
  Tooltip,
} from '@patternfly/react-core';
import { PlusCircleIcon } from '@patternfly/react-icons';
import { Table, Tbody, Td, Th, Thead, Tr } from '@patternfly/react-table';
import { Link } from 'react-router-dom';

import { useProviderProfiles, useProviders } from '../../api/providers';
import type { CreateSandboxForm } from '../../hooks/useCreateSandboxForm';
import { profileForProvider } from '../../utils/providerProfiles';
import FieldHelp from '../FieldHelp';
import ListInput from '../ListInput';
import { isSimpleRule } from '../SandboxDraftsTab/proposalWords';
import ProviderSelect from '../sandbox/ProviderSelect';
import HostRuleForm from './HostRuleForm';
import { describeEndpoint } from './policyBuilder';

// The pieces of what a sandbox may reach and touch, as the create wizard asks
// them: the providers it gets keys and access from, the hosts it may reach
// besides, and the paths it may read and write. The hosts and the paths are
// views of the policy file (useCreateSandboxForm): what they change is
// written there, and what the file says is what they show.

type FieldProps = {
  workspace: string;
  form: CreateSandboxForm;
};

// What attaching each chosen provider lets the sandbox reach: the hosts of
// its type's profile, from the programs that profile names.
const useProviderAccess = (workspace: string, names: string[]) => {
  const providers = useProviders(workspace);
  const profiles = useProviderProfiles(workspace);
  return names.map((name) => {
    const provider = (providers.data ?? []).find(
      (candidate) => candidate.metadata.name === name,
    );
    const profile = provider
      ? profileForProvider(profiles.data ?? [], provider)
      : undefined;
    return {
      name,
      hosts: profile?.endpoints ?? [],
      programs: (profile?.binaries ?? [])
        .map((binary) => binary.path)
        .filter(Boolean),
    };
  });
};

export const ProvidersField: React.FC<FieldProps> = ({ workspace, form }) => {
  const providers = useProviders(workspace);
  const profiles = useProviderProfiles(workspace);
  const providerList = providers.data ?? [];

  return (
    <FormGroup
      label="Providers"
      labelHelp={
        <FieldHelp label="Providers" data-testid="sandbox-providers-more">
          A provider holds a credential, such as an API key, and the endpoints
          it&apos;s used with. The sandbox never sees the credential: it gets a
          placeholder, and the gateway swaps in the real value on outgoing
          requests.
        </FieldHelp>
      }
      fieldId="sandbox-providers"
    >
      {providerList.length === 0 ? (
        <FormHelperText>
          <HelperText>
            <HelperTextItem data-testid="sandbox-providers-empty">
              No providers in this workspace yet. A workspace admin can add one
              on the{' '}
              <Link
                to={`/workspaces/${workspace}/providers`}
                data-testid="sandbox-providers-link"
              >
                Providers page
              </Link>
              .
            </HelperTextItem>
          </HelperText>
        </FormHelperText>
      ) : (
        <>
          <ProviderSelect
            providers={providerList}
            selected={form.selectedProviders}
            onToggle={form.toggleProvider}
            onClear={() => form.setSelectedProviders([])}
            describe={(provider) => {
              const hosts =
                profileForProvider(profiles.data ?? [], provider)?.endpoints ??
                [];
              return hosts.length > 0
                ? `Allows ${hosts.join(', ')}`
                : undefined;
            }}
          />
          <FormHelperText>
            <HelperText>
              <HelperTextItem data-testid="sandbox-providers-help">
                Optional. Each provider adds a credential and the endpoints
                it&apos;s for.
              </HelperTextItem>
            </HelperText>
          </FormHelperText>
        </>
      )}
    </FormGroup>
  );
};

// What the form shows while the policy file does not read as a policy: its
// fields would not be what is sent, so they wait for the file to be fixed.
export const PolicyFileBroken: React.FC<{ onShowFile: () => void }> = ({
  onShowFile,
}) => (
  <Alert
    variant="warning"
    isInline
    title="The policy file has an error"
    data-testid="sandbox-policy-file-broken"
    actionLinks={
      <Button variant="link" isInline onClick={onShowFile}>
        Show the file
      </Button>
    }
  >
    Fix the file to edit these fields. They show the last valid policy.
  </Alert>
);

// The programs a host may be reached from, or that none is named.
const Programs: React.FC<{ paths: string[]; testId: string }> = ({
  paths,
  testId,
}) =>
  paths.length > 0 ? (
    <LabelGroup numLabels={2}>
      {paths.map((path) => (
        <Label key={path} isCompact variant="outline">
          {path}
        </Label>
      ))}
    </LabelGroup>
  ) : (
    <HelperText>
      <HelperTextItem variant="warning" data-testid={testId}>
        No binaries, so nothing can connect
      </HelperTextItem>
    </HelperText>
  );

// Everything the sandbox can reach when it starts, in one table: the hosts
// its providers bring, and the hosts added here. It answers what is allowed
// before it asks for anything, and the one thing to do is add a host. The
// providers' rows are read from their profiles and are not part of the
// policy file; the rows added here are the file's network rules.
export const AccessField: React.FC<FieldProps> = ({ workspace, form }) => {
  // The rule being added ('new') or changed (its name), shown in place.
  const [editing, setEditing] = useState<string | null>(null);
  const provided = useProviderAccess(workspace, form.selectedProviders);
  const providerRows = provided.flatMap(({ name, hosts, programs }) =>
    hosts.map((host) => ({ provider: name, host, programs })),
  );
  const ruleEntries = Object.entries(form.rules);
  const editingRule =
    editing && editing !== 'new' ? form.rules[editing] : undefined;
  const isDisabled = !form.canEditPolicy;
  const isEmpty = providerRows.length === 0 && ruleEntries.length === 0;

  return (
    <FormGroup
      label="Allowed endpoints"
      labelHelp={
        <FieldHelp label="Allowed endpoints" data-testid="sandbox-allowed-more">
          An endpoint is a host and port. Binaries are the programs allowed to
          connect to it, by full path. A provider&apos;s endpoints come from its
          profile and aren&apos;t part of the policy file.
        </FieldHelp>
      }
      fieldId="sandbox-rules"
      role="group"
    >
      {isEmpty ? (
        <Content component="p" data-testid="sandbox-allowed-empty">
          None. The sandbox starts with no network access.
        </Content>
      ) : (
        <Table
          variant="compact"
          aria-label="Allowed endpoints"
          data-testid="sandbox-allowed-table"
        >
          <Thead>
            <Tr>
              <Th width={35}>Endpoint</Th>
              <Th>Binaries</Th>
              <Th modifier="nowrap">Allowed by</Th>
              <Th screenReaderText="Actions" />
            </Tr>
          </Thead>
          <Tbody>
            {providerRows.map(({ provider, host, programs }) => (
              <Tr
                key={`${provider}-${host}`}
                data-testid={`sandbox-allowed-provider-${provider}`}
              >
                <Td dataLabel="Endpoint">{host}</Td>
                <Td dataLabel="Binaries">
                  <Programs
                    paths={programs}
                    testId={`sandbox-provider-no-binaries-${provider}`}
                  />
                </Td>
                <Td dataLabel="Allowed by" modifier="nowrap">
                  Provider {provider}
                </Td>
                <Td />
              </Tr>
            ))}
            {ruleEntries.map(([name, rule]) => {
              const binaries = (rule.binaries ?? [])
                .map((b) => b.path ?? '')
                .filter(Boolean);
              const editable = isSimpleRule(rule);
              return (
                <Tr key={name} data-testid={`sandbox-rule-${name}`}>
                  <Td dataLabel="Endpoint">
                    {(rule.endpoints ?? []).map((endpoint, index) => (
                      <div key={index}>{describeEndpoint(endpoint)}</div>
                    ))}
                  </Td>
                  <Td dataLabel="Binaries">
                    <Programs
                      paths={binaries}
                      testId={`sandbox-rule-no-binaries-${name}`}
                    />
                  </Td>
                  <Td dataLabel="Allowed by" modifier="nowrap">
                    Added here
                  </Td>
                  <Td isActionCell modifier="nowrap">
                    {editable ? (
                      <Button
                        variant="link"
                        isInline
                        onClick={() => setEditing(name)}
                        isDisabled={isDisabled || editing !== null}
                        data-testid={`sandbox-rule-edit-${name}`}
                      >
                        Edit
                      </Button>
                    ) : (
                      <Tooltip content="This rule has settings the form can't show. Edit it in the policy file.">
                        <Button
                          variant="link"
                          isInline
                          isAriaDisabled
                          data-testid={`sandbox-rule-edit-${name}`}
                        >
                          Edit
                        </Button>
                      </Tooltip>
                    )}{' '}
                    <Button
                      variant="link"
                      isInline
                      onClick={() => form.removeRule(name)}
                      isDisabled={isDisabled}
                      data-testid={`sandbox-rule-remove-${name}`}
                    >
                      Remove
                    </Button>
                  </Td>
                </Tr>
              );
            })}
          </Tbody>
        </Table>
      )}
      {providerRows.length > 0 && (
        <FormHelperText>
          <HelperText>
            <HelperTextItem data-testid="sandbox-allowed-provider-help">
              To remove a provider&apos;s endpoints, remove the provider on
              Basics.
            </HelperTextItem>
          </HelperText>
        </FormHelperText>
      )}
      {editing ? (
        <Card isCompact className="pf-v6-u-mt-md" data-testid="add-host-card">
          <CardTitle>
            {editing === 'new' ? 'Add endpoint' : 'Edit endpoint'}
          </CardTitle>
          <CardBody>
            <HostRuleForm
              key={editing}
              initialRule={editingRule}
              submitLabel={editing === 'new' ? 'Add' : 'Save'}
              onSubmit={(name, rule) => {
                if (editing === 'new') form.addRule(name, rule);
                else form.replaceRule(editing, rule);
                setEditing(null);
              }}
              onCancel={() => setEditing(null)}
            />
          </CardBody>
        </Card>
      ) : (
        <div className="pf-v6-u-mt-md">
          <Button
            variant="secondary"
            icon={<PlusCircleIcon />}
            onClick={() => setEditing('new')}
            isDisabled={isDisabled}
            data-testid="sandbox-add-host"
          >
            Add endpoint
          </Button>
        </div>
      )}
    </FormGroup>
  );
};

const pathInvalidReason = (path: string): string | undefined =>
  path.startsWith('/') ? undefined : 'must start with /';

export const FilesField: React.FC<Pick<FieldProps, 'form'>> = ({ form }) => {
  const invalid = [...form.readWrite, ...form.readOnly].some((path) =>
    pathInvalidReason(path),
  );
  return (
    <>
      <FormGroup label="Read-write paths" fieldId="sandbox-fs-rw">
        <ListInput
          id="sandbox-fs-rw"
          data-testid="sandbox-fs-rw"
          aria-label="Paths to read and write"
          values={form.readWrite}
          onChange={(paths) => form.setPaths('readWrite', paths)}
          placeholder="Type a path and press Enter"
          invalidReason={pathInvalidReason}
          isDisabled={!form.canEditPolicy}
          isClearable={false}
        />
      </FormGroup>
      <FormGroup label="Read-only paths" fieldId="sandbox-fs-ro">
        <ListInput
          id="sandbox-fs-ro"
          data-testid="sandbox-fs-ro"
          aria-label="Paths to read"
          values={form.readOnly}
          onChange={(paths) => form.setPaths('readOnly', paths)}
          placeholder="Type a path and press Enter"
          invalidReason={pathInvalidReason}
          isDisabled={!form.canEditPolicy}
          isClearable={false}
        />
        <FormHelperText>
          <HelperText>
            <HelperTextItem
              variant={invalid ? 'error' : 'default'}
              data-testid="sandbox-fs-help"
            >
              {invalid
                ? 'Enter a full path, starting with /.'
                : `Paths not listed can't be read.${form.policy.filesystem?.includeWorkdir ? ' The working directory is also writable.' : ''} You can't change these after the sandbox is created.`}
            </HelperTextItem>
          </HelperText>
        </FormHelperText>
      </FormGroup>
    </>
  );
};

// What the policy file sets that the form has no field for. The form keeps
// it as it is; this says so, so that nothing in what is sent is out of sight.
export const PolicyExtras: React.FC<{
  extras: string[];
  onShowFile: () => void;
}> = ({ extras, onShowFile }) =>
  extras.length === 0 ? null : (
    <Alert
      variant="info"
      isInline
      isPlain
      title={`The policy file also sets: ${extras.join('; ')}`}
      data-testid="sandbox-policy-extras"
      actionLinks={
        <Button variant="link" isInline onClick={onShowFile}>
          Show the file
        </Button>
      }
    >
      The form doesn&apos;t show these. They&apos;re kept as written.
    </Alert>
  );
