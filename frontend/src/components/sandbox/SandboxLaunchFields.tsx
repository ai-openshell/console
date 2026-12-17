import {
  Checkbox,
  FormGroup,
  FormHelperText,
  HelperText,
  HelperTextItem,
  TextArea,
} from '@patternfly/react-core';

import type { SandboxLaunchOptions } from '../../hooks/useSandboxLaunchOptions';
import { useI18n } from '../../i18n';
import { isUnsplitCommand } from '../../utils/sandboxOptions';
import FieldHelp from '../FieldHelp';
import ApprovalModeField from './ApprovalModeField';
import ServiceExposureEditor from './ServiceExposureEditor';

type SandboxLaunchFieldsProps = {
  workspace: string;
  options: SandboxLaunchOptions;
  // Prefix for element ids and data-testids, so the two create forms differ.
  idPrefix: string;
};

// The fields both create forms share: what the sandbox runs, the services it
// exposes from the start, and how proposals from its agent are approved. They
// map onto `openshell sandbox create -- <command>`, `--tty`, `--expose` and
// `--approval-mode`.
const SandboxLaunchFields: React.FC<SandboxLaunchFieldsProps> = ({
  workspace,
  options,
  idPrefix,
}) => {
  const { t } = useI18n('sandboxes');
  const hasCommand = options.command.length > 0;
  const unsplit = isUnsplitCommand(options.command);

  return (
    <>
      <FormGroup
        label="Command"
        labelHelp={
          <FieldHelp label="Command">
            The sandbox&apos;s main process. It isn&apos;t parsed by a shell:
            for shell syntax, put sh, -c and your command on three lines.
          </FieldHelp>
        }
        fieldId={`${idPrefix}-command`}
      >
        <TextArea
          id={`${idPrefix}-command`}
          data-testid={`${idPrefix}-command-input`}
          value={options.commandText}
          onChange={(_event, value) => options.setCommandText(value)}
          rows={3}
          resizeOrientation="vertical"
          className="pf-v6-u-font-family-monospace"
          placeholder={'sh\n-c\nexec sleep infinity'}
          validated={unsplit ? 'warning' : 'default'}
        />
        <FormHelperText>
          <HelperText>
            {unsplit ? (
              <HelperTextItem
                variant="warning"
                data-testid={`${idPrefix}-command-unsplit`}
              >
                This is one argument with spaces in it. Put each argument on its
                own line.
              </HelperTextItem>
            ) : (
              <HelperTextItem>
                Optional. One argument per line; leave empty to run the
                image&apos;s login shell.
              </HelperTextItem>
            )}
          </HelperText>
        </FormHelperText>
        <Checkbox
          id={`${idPrefix}-tty`}
          data-testid={`${idPrefix}-tty`}
          label="Allocate a terminal (TTY)"
          isChecked={hasCommand && options.tty}
          isDisabled={!hasCommand}
          onChange={(_event, checked) => options.setTty(checked)}
          description={
            hasCommand
              ? undefined
              : 'Only applies when you set a command. The login shell always gets one.'
          }
          className="pf-v6-u-mt-sm"
        />
      </FormGroup>
      <FormGroup
        label="Expose services"
        labelHelp={
          <FieldHelp label="Expose services">
            Services are exposed when the sandbox is created. One of them can be
            left unnamed. If a service can&apos;t be exposed, the sandbox
            isn&apos;t created. {t('serviceAuthorization.createHelp')}
          </FieldHelp>
        }
        fieldId={`${idPrefix}-expose`}
        role="group"
      >
        <ServiceExposureEditor
          rows={options.exposureRows}
          onChange={options.setExposureRows}
          testIdPrefix={`${idPrefix}-expose`}
        />
        <FormHelperText>
          <HelperText>
            <HelperTextItem
              variant={options.exposureError ? 'error' : 'default'}
              data-testid={`${idPrefix}-expose-help`}
            >
              {options.exposureError ??
                'Optional. HTTP or WebSocket ports the sandbox serves on localhost.'}
            </HelperTextItem>
          </HelperText>
        </FormHelperText>
      </FormGroup>
      <ApprovalModeField
        workspace={workspace}
        id={`${idPrefix}-approval-mode`}
        value={options.approvalMode}
        onChange={options.setApprovalMode}
      />
    </>
  );
};

export default SandboxLaunchFields;
