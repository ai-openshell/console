import {
  Alert,
  Content,
  Form,
  Modal,
  ModalBody,
  ModalHeader,
} from '@patternfly/react-core';

import { useI18n } from '../../i18n';
import HostRuleForm from '../policy/HostRuleForm';
import type { NetworkPolicyRule, PolicyChunk } from '../../types';

type ChangeProposalModalProps = {
  chunk: PolicyChunk;
  onSave: (chunkId: string, proposedRule: NetworkPolicyRule) => void;
  onClose: () => void;
  error?: string;
};

// A proposed rule in the host form the create-sandbox wizard uses: where,
// what it may do there, and which binaries may do it. Only a rule that form
// can carry whole is opened here (isSimpleRule); every other field the rule
// and its endpoint have is kept as it was. Saving sends the rule back to the
// gateway as the chunk's new proposed rule, which the gateway evaluates again
// before it can be allowed.
const ChangeProposalModal: React.FC<ChangeProposalModalProps> = ({
  chunk,
  onSave,
  onClose,
  error,
}) => {
  const { t } = useI18n('sandboxes');
  return (
    <Modal
      isOpen
      onClose={onClose}
      onEscapePress={onClose}
      variant="medium"
      aria-labelledby="change-proposal-title"
      data-testid="change-chunk-modal"
      appendTo={document.body}
    >
      <ModalHeader
        title={t('drafts.change.title')}
        labelId="change-proposal-title"
      />
      <ModalBody>
        <Content component="p" className="pf-v6-u-mb-md">
          {t('drafts.change.body')}
        </Content>
        {error && (
          <Alert
            variant="danger"
            isInline
            title={t('drafts.change.failed')}
            className="pf-v6-u-mb-md"
            data-testid="change-chunk-error"
          >
            {error}
          </Alert>
        )}
        <Form onSubmit={(event) => event.preventDefault()}>
          <HostRuleForm
            key={chunk.id}
            initialRule={chunk.proposedRule}
            submitLabel={t('drafts.change.save')}
            onSubmit={(_name, rule) => onSave(chunk.id, rule)}
            onCancel={onClose}
          />
        </Form>
      </ModalBody>
    </Modal>
  );
};

export default ChangeProposalModal;
