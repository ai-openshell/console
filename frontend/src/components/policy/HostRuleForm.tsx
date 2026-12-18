import { useState } from 'react';
import {
  ActionGroup,
  Button,
  FormGroup,
  FormHelperText,
  Grid,
  GridItem,
  HelperText,
  HelperTextItem,
  Radio,
  TextInput,
} from '@patternfly/react-core';

import FieldHelp from '../FieldHelp';
import ListInput from '../ListInput';
import { generatedRuleName } from '../PolicyRuleEditor/utils';
import { hostInvalidReason, parsePorts } from './policyBuilder';
import type { NetworkEndpoint, NetworkPolicyRule } from '../../types';

type Access = 'read-only' | 'read-write' | 'tcp';

type HostRuleFormProps = {
  // A rule to change rather than a new one: its one endpoint and its
  // programs fill the fields, and every other field of the endpoint and the
  // rule is kept as it was. Mount the form afresh (a `key`) for each rule.
  initialRule?: NetworkPolicyRule;
  submitLabel: string;
  onSubmit: (name: string, rule: NetworkPolicyRule) => void;
  onCancel: () => void;
};

// The gateway admits a connection only from a program a rule names, and it
// names the program by the binary the kernel ran (`/proc/<pid>/exe`), not by
// the command or a link to it. A guessed path misses: in the community base
// image `python3` is `/sandbox/.venv/bin/python3`, which runs
// `/sandbox/.uv/python/cpython-3.14.3-…/bin/python3.14`, so a rule for
// `/usr/bin/python3` admits nothing (measured on gateway 0.1.6). No list of
// "common programs" is offered for that reason: a blocked request becomes a
// proposal that names the exact binary, which is the reliable way to get it.

const accessOf = (endpoint?: NetworkEndpoint): Access =>
  !endpoint || endpoint.protocol === 'rest'
    ? endpoint?.access === 'NETWORK_ACCESS_PRESET_READ_WRITE'
      ? 'read-write'
      : 'read-only'
    : 'tcp';

export const programInvalidReason = (path: string): string | undefined =>
  path.startsWith('/') ? undefined : 'must be a full path, starting with /';

// One host the sandbox may reach, asked the way a person thinks of it: where,
// what it may do there, and which programs may do it. Everything else the
// policy can say about an endpoint is in the policy file. It renders no form
// element, so it can sit inside the form of a page.
const HostRuleForm: React.FC<HostRuleFormProps> = ({
  initialRule,
  submitLabel,
  onSubmit,
  onCancel,
}) => {
  const initialEndpoint = initialRule?.endpoints?.[0];
  const [host, setHost] = useState(initialEndpoint?.host ?? '');
  // Every port the endpoint has, so that saving a rule for 80 and 443 keeps
  // both.
  const [port, setPort] = useState(
    (initialEndpoint?.ports?.length
      ? initialEndpoint.ports
      : [initialEndpoint?.port || 443]
    ).join(', '),
  );
  const [access, setAccess] = useState<Access>(
    initialRule ? accessOf(initialEndpoint) : 'read-only',
  );
  const [programs, setPrograms] = useState<string[]>(
    initialRule
      ? (initialRule.binaries ?? []).map((b) => b.path ?? '').filter(Boolean)
      : ['/usr/bin/curl'],
  );

  const trimmedHost = host.trim();
  const ports = parsePorts(port);
  const portInvalid = ports === undefined;
  const hostError = hostInvalidReason(trimmedHost);
  const hostInvalid = Boolean(hostError);
  const programsInvalid = programs.some((path) => programInvalidReason(path));
  const isValid =
    trimmedHost !== '' && !hostInvalid && !portInvalid && !programsInvalid;

  const submit = () => {
    if (!isValid || !ports) return;
    // What the fields say, over whatever else the endpoint being changed
    // carries. The fields that say how traffic is inspected are dropped
    // with plain TCP, which inspects nothing.
    const rest: NetworkEndpoint = { ...initialEndpoint };
    const enforcement = rest.enforcement;
    delete rest.protocol;
    delete rest.access;
    delete rest.enforcement;
    const where = { host: trimmedHost, port: ports[0], ports };
    const endpoint: NetworkEndpoint =
      access === 'tcp'
        ? { ...rest, ...where }
        : {
            ...rest,
            ...where,
            protocol: 'rest',
            enforcement: enforcement || 'NETWORK_ENFORCEMENT_MODE_ENFORCE',
            access:
              access === 'read-only'
                ? 'NETWORK_ACCESS_PRESET_READ_ONLY'
                : 'NETWORK_ACCESS_PRESET_READ_WRITE',
          };
    onSubmit(generatedRuleName(trimmedHost, ports[0]), {
      ...initialRule,
      name: initialRule?.name ?? trimmedHost,
      endpoints: [endpoint],
      binaries: programs.map((path) => ({ path })),
    });
  };

  return (
    <>
      <Grid hasGutter>
        <GridItem span={8}>
          <FormGroup label="Host" isRequired fieldId="add-host-host">
            <TextInput
              id="add-host-host"
              data-testid="add-host-host"
              value={host}
              onChange={(_event, value) => setHost(value)}
              placeholder="pypi.org"
              validated={hostInvalid ? 'error' : 'default'}
              aria-describedby="add-host-host-help"
            />
            <FormHelperText>
              <HelperText>
                <HelperTextItem
                  id="add-host-host-help"
                  variant={hostInvalid ? 'error' : 'default'}
                  data-testid="add-host-host-help"
                >
                  {hostError ??
                    'Use *.example.com for one subdomain level, or **.example.com for any depth.'}
                </HelperTextItem>
              </HelperText>
            </FormHelperText>
          </FormGroup>
        </GridItem>
        <GridItem span={4}>
          <FormGroup label="Ports" isRequired fieldId="add-host-port">
            <TextInput
              id="add-host-port"
              data-testid="add-host-port"
              value={port}
              onChange={(_event, value) => setPort(value)}
              validated={portInvalid ? 'error' : 'default'}
              aria-describedby="add-host-port-help"
            />
            <FormHelperText>
              <HelperText>
                <HelperTextItem
                  id="add-host-port-help"
                  variant={portInvalid ? 'error' : 'default'}
                  data-testid="add-host-port-help"
                >
                  {portInvalid
                    ? 'Enter ports from 1 to 65535, separated by commas.'
                    : '1 to 65535. Separate several with commas.'}
                </HelperTextItem>
              </HelperText>
            </FormHelperText>
          </FormGroup>
        </GridItem>
      </Grid>
      <FormGroup
        label="Access"
        role="radiogroup"
        fieldId="add-host-access"
        isStack
      >
        <Radio
          id="add-host-read-only"
          name="add-host-access"
          data-testid="add-host-read-only"
          label="Read-only"
          description="HTTP GET, HEAD and OPTIONS."
          isChecked={access === 'read-only'}
          onChange={() => setAccess('read-only')}
        />
        <Radio
          id="add-host-read-write"
          name="add-host-access"
          data-testid="add-host-read-write"
          label="Read-write"
          description="Also POST, PUT and PATCH. DELETE stays blocked."
          isChecked={access === 'read-write'}
          onChange={() => setAccess('read-write')}
        />
        <Radio
          id="add-host-tcp"
          name="add-host-access"
          data-testid="add-host-tcp"
          label="Any TCP traffic"
          description="For non-HTTP services such as a database or SSH. Not inspected."
          isChecked={access === 'tcp'}
          onChange={() => setAccess('tcp')}
        />
      </FormGroup>
      <FormGroup
        label="Binaries"
        labelHelp={
          <FieldHelp label="Binaries" data-testid="add-host-programs-more">
            The gateway matches the file that actually runs, not a symlink to
            it. To find it, run <code>readlink -f $(command -v python3)</code>{' '}
            in the sandbox. A blocked binary shows up under Proposals with its
            exact path.
          </FieldHelp>
        }
        fieldId="add-host-programs"
      >
        <ListInput
          id="add-host-programs"
          data-testid="add-host-programs"
          aria-label="Binaries"
          values={programs}
          onChange={setPrograms}
          placeholder="Type a path and press Enter"
          invalidReason={programInvalidReason}
        />
        <FormHelperText>
          <HelperText>
            <HelperTextItem
              variant={
                programsInvalid
                  ? 'error'
                  : programs.length === 0
                    ? 'warning'
                    : 'default'
              }
              data-testid="add-host-programs-help"
            >
              {programsInvalid
                ? 'Enter a full path, starting with /.'
                : programs.length === 0
                  ? 'With no binaries, nothing in the sandbox can connect.'
                  : 'The programs allowed to connect, by full path. Not sure? Keep curl and approve the rest from Proposals.'}
            </HelperTextItem>
          </HelperText>
        </FormHelperText>
      </FormGroup>
      <ActionGroup>
        <Button
          variant="primary"
          onClick={submit}
          isDisabled={!isValid}
          data-testid="add-host-submit"
        >
          {submitLabel}
        </Button>
        <Button variant="link" onClick={onCancel} data-testid="add-host-cancel">
          Cancel
        </Button>
      </ActionGroup>
    </>
  );
};

export default HostRuleForm;
