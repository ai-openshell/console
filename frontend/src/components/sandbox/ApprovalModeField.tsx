import {
  FormGroup,
  FormHelperText,
  FormSelect,
  FormSelectOption,
  HelperText,
  HelperTextItem,
} from '@patternfly/react-core';

import { useFeatureFlags } from '../../api/auth';
import { useWorkspaceRole } from '../../api/rbac';
import type { ApprovalMode } from '../../api/sandboxSettings';
import FieldHelp from '../FieldHelp';

type ApprovalModeFieldProps = {
  workspace: string;
  id: string;
  value: ApprovalMode;
  onChange: (mode: ApprovalMode) => void;
};

// The approval mode for policy proposals an agent makes from inside the
// sandbox (`openshell sandbox create --approval-mode`).
//
// It is stored as a sandbox setting, which the gateway lets only a workspace
// admin write, so the field is offered to nobody else, and not at all where
// the settings feature is turned off. Without the field the mode stays manual,
// the gateway's default.
const ApprovalModeField: React.FC<ApprovalModeFieldProps> = ({
  workspace,
  id,
  value,
  onChange,
}) => {
  const features = useFeatureFlags();
  const { isWorkspaceAdmin } = useWorkspaceRole(workspace);

  if (!features.settings || !isWorkspaceAdmin) {
    return null;
  }

  return (
    <FormGroup
      label="Proposal approval"
      labelHelp={
        <FieldHelp label="Proposal approval">
          A proposal is a policy change the sandbox asks for when something is
          blocked. The prover checks each one for risks. Your choice is saved as
          the sandbox&apos;s proposal_approval_mode setting once it&apos;s
          created.
        </FieldHelp>
      }
      fieldId={id}
    >
      <FormSelect
        id={id}
        data-testid={id}
        value={value}
        onChange={(_event, next) => onChange(next as ApprovalMode)}
      >
        <FormSelectOption value="manual" label="Manual (default)" />
        <FormSelectOption value="auto" label="Auto" />
      </FormSelect>
      <FormHelperText>
        <HelperText>
          <HelperTextItem>
            {value === 'auto'
              ? 'Proposals with no prover findings are approved automatically. The rest wait for your review.'
              : 'Every proposal waits for your review.'}
          </HelperTextItem>
        </HelperText>
      </FormHelperText>
    </FormGroup>
  );
};

export default ApprovalModeField;
