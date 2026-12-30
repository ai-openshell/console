import { Label, Tooltip } from '@patternfly/react-core';

import { useI18n } from '../i18n';
import type { ServiceAuthorizationMode } from '../types';

type ServiceAuthorizationLabelProps = {
  mode?: ServiceAuthorizationMode;
};

// An endpoint's authorization mode, with what it does on hover. Nothing is
// shown for an endpoint the BFF names no mode for; the gateway reports one for
// every endpoint, so that is an answer it did not give rather than STRIP.
const ServiceAuthorizationLabel: React.FC<ServiceAuthorizationLabelProps> = ({
  mode,
}) => {
  const { t } = useI18n('sandboxes');
  if (!mode) {
    return <>-</>;
  }
  return (
    <Tooltip content={t(`serviceAuthorization.description.${mode}`)}>
      <Label
        isCompact
        color={mode === 'BEARER_PASSTHROUGH' ? 'orange' : 'grey'}
        data-testid={`service-authorization-${mode}`}
      >
        {t(`serviceAuthorization.mode.${mode}`)}
      </Label>
    </Tooltip>
  );
};

export default ServiceAuthorizationLabel;
