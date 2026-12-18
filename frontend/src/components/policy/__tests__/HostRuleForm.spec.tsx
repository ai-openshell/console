import { fireEvent, render, screen } from '@testing-library/react';

import HostRuleForm from '../HostRuleForm';
import type { NetworkPolicyRule } from '../../../types';

const renderForm = (initialRule?: NetworkPolicyRule) => {
  const onSubmit = jest.fn();
  render(
    <HostRuleForm
      initialRule={initialRule}
      submitLabel="Save"
      onSubmit={onSubmit}
      onCancel={jest.fn()}
    />,
  );
  return onSubmit;
};

const type = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });

describe('HostRuleForm', () => {
  it('keeps every port of a rule it edits', () => {
    const onSubmit = renderForm({
      name: 'web',
      endpoints: [{ host: 'example.com', port: 80, ports: [80, 443] }],
      binaries: [{ path: '/usr/bin/curl' }],
    });
    expect(screen.getByTestId('add-host-port')).toHaveValue('80, 443');
    fireEvent.click(screen.getByTestId('add-host-submit'));
    const [, rule] = onSubmit.mock.calls[0] as [string, NetworkPolicyRule];
    expect(rule.endpoints?.[0]).toMatchObject({ port: 80, ports: [80, 443] });
  });

  it('gives the port range, and says when a port is out of it', () => {
    renderForm();
    type('add-host-host', 'pypi.org');
    expect(screen.getByTestId('add-host-port-help')).toHaveTextContent(
      '1 to 65535',
    );
    expect(screen.getByTestId('add-host-port')).toHaveAttribute(
      'aria-describedby',
      'add-host-port-help',
    );
    type('add-host-port', '70000');
    expect(screen.getByTestId('add-host-port-help')).toHaveTextContent(
      'Enter ports from 1 to 65535',
    );
    expect(screen.getByTestId('add-host-submit')).toBeDisabled();
  });

  it('refuses a wildcard over a whole top-level domain before Create', () => {
    renderForm();
    type('add-host-host', '*.com');
    expect(screen.getByTestId('add-host-host-help')).toHaveTextContent(
      'top-level domain',
    );
    expect(screen.getByTestId('add-host-submit')).toBeDisabled();
    type('add-host-host', '*.example.com');
    expect(screen.getByTestId('add-host-submit')).toBeEnabled();
  });
});
