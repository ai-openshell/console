import { useState } from 'react';
import {
  Alert,
  Button,
  Form,
  FormGroup,
  FormHelperText,
  FormSelect,
  FormSelectOption,
  HelperText,
  HelperTextItem,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Radio,
  TextInput,
} from '@patternfly/react-core';

import { useExposeService } from '../../api/sandboxes';
import { useI18n } from '../../i18n';
import type { ServiceAuthorizationMode } from '../../types';
import { authorizationModeField } from '../../utils/sandboxOptions';

type ExposeServiceModalProps = {
  workspace: string;
  // The sandbox to expose a port of. Leave it out to let the person pick one
  // of `sandboxes`, as the workspace's Services page does.
  sandboxName?: string;
  sandboxes?: string[];
  onClose: () => void;
};

// A loopback TCP port inside the sandbox: 1 to 65535.
export const parsePort = (input: string): number | undefined => {
  if (!/^\d{1,5}$/.test(input.trim())) {
    return undefined;
  }
  const port = Number(input.trim());
  return port >= 1 && port <= 65535 ? port : undefined;
};

const ExposeServiceModal: React.FC<ExposeServiceModalProps> = ({
  workspace,
  sandboxName,
  sandboxes = [],
  onClose,
}) => {
  const { t } = useI18n('sandboxes');
  const [chosen, setChosen] = useState('');
  const sandbox = sandboxName ?? (chosen || sandboxes[0] || '');
  const expose = useExposeService(workspace, sandbox);
  const [serviceName, setServiceName] = useState('');
  const [targetPort, setTargetPort] = useState('');
  const [authorizationMode, setAuthorizationMode] =
    useState<ServiceAuthorizationMode>('STRIP');
  const port = parsePort(targetPort);

  // The request `openshell service expose <sandbox> <port> [service]` sends:
  // the name may be empty, which is the sandbox's unnamed service, and domain
  // is always asked for. Gateways 0.1.0 to 0.1.2 route every endpoint for the
  // browser whatever the flag says, so there is nothing to choose. The
  // authorization mode is sent only for a passthrough: without one the
  // gateway strips the header, as the CLI's --authorization-mode does by
  // default.
  const handleExpose = () => {
    if (port === undefined || !sandbox) {
      return;
    }
    expose.mutate(
      {
        service: serviceName.trim(),
        targetPort: port,
        domain: true,
        ...authorizationModeField(authorizationMode),
      },
      { onSuccess: onClose },
    );
  };

  return (
    <Modal variant="small" isOpen onClose={onClose} aria-label="Expose service">
      <ModalHeader title="Expose service" />
      <ModalBody>
        <Form>
          {sandboxName === undefined && (
            <FormGroup label="Sandbox" isRequired fieldId="svc-sandbox">
              <FormSelect
                id="svc-sandbox"
                data-testid="expose-service-sandbox"
                value={sandbox}
                onChange={(_event, value) => setChosen(value)}
                isDisabled={sandboxes.length === 0}
              >
                {sandboxes.map((name) => (
                  <FormSelectOption key={name} value={name} label={name} />
                ))}
              </FormSelect>
              {sandboxes.length === 0 && (
                <FormHelperText>
                  <HelperText>
                    <HelperTextItem>
                      This workspace has no sandbox yet. Create one first.
                    </HelperTextItem>
                  </HelperText>
                </FormHelperText>
              )}
            </FormGroup>
          )}
          <FormGroup label="Service name" fieldId="svc-name">
            <TextInput
              id="svc-name"
              data-testid="expose-service-name"
              value={serviceName}
              onChange={(_event, value) => setServiceName(value)}
            />
            <FormHelperText>
              <HelperText>
                <HelperTextItem>
                  Optional. A lowercase DNS label, up to 19 characters. Leave
                  empty for the sandbox&apos;s one unnamed service.
                </HelperTextItem>
              </HelperText>
            </FormHelperText>
          </FormGroup>
          <FormGroup label="Target port" isRequired fieldId="svc-port">
            <TextInput
              id="svc-port"
              data-testid="expose-service-port"
              type="number"
              value={targetPort}
              onChange={(_event, value) => setTargetPort(value)}
              isRequired
            />
            <FormHelperText>
              <HelperText>
                <HelperTextItem>
                  The port the service listens on inside the sandbox, on
                  127.0.0.1.
                </HelperTextItem>
              </HelperText>
            </FormHelperText>
          </FormGroup>
          <FormGroup
            label={t('serviceAuthorization.label')}
            role="radiogroup"
            isStack
            fieldId="svc-authorization"
          >
            {(['STRIP', 'BEARER_PASSTHROUGH'] as const).map((mode) => (
              <Radio
                key={mode}
                id={`svc-authorization-${mode}`}
                name="svc-authorization"
                data-testid={`expose-service-authorization-${mode}`}
                label={t(`serviceAuthorization.mode.${mode}`)}
                description={t(`serviceAuthorization.description.${mode}`)}
                isChecked={authorizationMode === mode}
                onChange={() => setAuthorizationMode(mode)}
              />
            ))}
          </FormGroup>
        </Form>
        {expose.isError && (
          <Alert
            variant="danger"
            isInline
            title="Couldn't expose the service"
            className="pf-v6-u-mt-md"
          >
            {(expose.error as Error).message}
          </Alert>
        )}
      </ModalBody>
      <ModalFooter>
        <Button
          onClick={handleExpose}
          isLoading={expose.isPending}
          isDisabled={expose.isPending || port === undefined || !sandbox}
          data-testid="expose-service-confirm"
        >
          Expose
        </Button>
        <Button variant="link" onClick={onClose} isDisabled={expose.isPending}>
          Cancel
        </Button>
      </ModalFooter>
    </Modal>
  );
};

export default ExposeServiceModal;
