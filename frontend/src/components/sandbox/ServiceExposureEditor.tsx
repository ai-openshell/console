import {
  Button,
  FormSelect,
  FormSelectOption,
  Grid,
  GridItem,
  Stack,
  StackItem,
  TextInput,
} from '@patternfly/react-core';

import { useI18n } from '../../i18n';
import type { ServiceAuthorizationMode } from '../../types';
import type { ServiceExposureRow } from '../../utils/sandboxOptions';

const AUTHORIZATION_MODES: ServiceAuthorizationMode[] = [
  'STRIP',
  'BEARER_PASSTHROUGH',
];

type ServiceExposureEditorProps = {
  rows: ServiceExposureRow[];
  onChange: (rows: ServiceExposureRow[]) => void;
  testIdPrefix?: string;
};

// The services to expose with a sandbox as it is created: a port of the
// sandbox, optionally a name, and what the gateway does with the caller's
// Authorization header, STRIP unless chosen otherwise. A row without a name is
// the sandbox's unnamed service.
const ServiceExposureEditor: React.FC<ServiceExposureEditorProps> = ({
  rows,
  onChange,
  testIdPrefix = 'expose',
}) => {
  const { t } = useI18n('sandboxes');
  const updateRow = <K extends keyof ServiceExposureRow>(
    index: number,
    field: K,
    value: ServiceExposureRow[K],
  ) => {
    onChange(rows.map((r, i) => (i === index ? { ...r, [field]: value } : r)));
  };

  // A block of its own, as in KeyValueEditor and for the same reason: a Stack
  // directly inside a form group takes the group's whole height.
  return (
    <div>
      {rows.length > 0 && (
        <Stack hasGutter>
          {rows.map((row, index) => (
            <StackItem key={index}>
              <Grid hasGutter>
                <GridItem span={4}>
                  <TextInput
                    id={`${testIdPrefix}-service-${index}`}
                    data-testid={`${testIdPrefix}-service-${index}`}
                    value={row.service}
                    onChange={(_event, value) =>
                      updateRow(index, 'service', value)
                    }
                    placeholder="Name (optional)"
                    aria-label="Service name"
                  />
                </GridItem>
                <GridItem span={3}>
                  <TextInput
                    id={`${testIdPrefix}-port-${index}`}
                    data-testid={`${testIdPrefix}-port-${index}`}
                    value={row.port}
                    onChange={(_event, value) =>
                      updateRow(index, 'port', value)
                    }
                    placeholder="Port (e.g. 8080)"
                    aria-label="Service port"
                  />
                </GridItem>
                <GridItem span={3}>
                  <FormSelect
                    id={`${testIdPrefix}-authorization-${index}`}
                    data-testid={`${testIdPrefix}-authorization-${index}`}
                    value={row.authorizationMode ?? 'STRIP'}
                    onChange={(_event, value) =>
                      updateRow(
                        index,
                        'authorizationMode',
                        value as ServiceAuthorizationMode,
                      )
                    }
                    aria-label={t('serviceAuthorization.label')}
                  >
                    {AUTHORIZATION_MODES.map((mode) => (
                      <FormSelectOption
                        key={mode}
                        value={mode}
                        label={t(`serviceAuthorization.mode.${mode}`)}
                      />
                    ))}
                  </FormSelect>
                </GridItem>
                <GridItem span={2}>
                  <Button
                    variant="link"
                    onClick={() => onChange(rows.filter((_, i) => i !== index))}
                    data-testid={`${testIdPrefix}-remove-${index}`}
                  >
                    Remove
                  </Button>
                </GridItem>
              </Grid>
            </StackItem>
          ))}
        </Stack>
      )}
      <Button
        variant="link"
        isInline
        onClick={() => onChange([...rows, { service: '', port: '' }])}
        data-testid={`${testIdPrefix}-add`}
      >
        Add service
      </Button>
    </div>
  );
};

export default ServiceExposureEditor;
