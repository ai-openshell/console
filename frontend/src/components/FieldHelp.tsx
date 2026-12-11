import { FormGroupLabelHelp, Popover } from '@patternfly/react-core';

type FieldHelpProps = {
  // The field's label, for the button's accessible name.
  label: string;
  children: React.ReactNode;
  'data-testid'?: string;
};

// The help icon beside a field's label. Under a field goes one sentence about
// what to do; how the thing works goes here, for whoever wants it.
const FieldHelp: React.FC<FieldHelpProps> = ({
  label,
  children,
  'data-testid': testId,
}) => (
  <Popover bodyContent={children} appendTo={() => document.body}>
    <FormGroupLabelHelp
      aria-label={`More about ${label}`}
      data-testid={testId}
    />
  </Popover>
);

export default FieldHelp;
