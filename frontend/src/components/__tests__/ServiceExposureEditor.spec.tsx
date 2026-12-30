import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import ServiceExposureEditor from '../sandbox/ServiceExposureEditor';
import type { ServiceExposureRow } from '../../utils/sandboxOptions';

describe('ServiceExposureEditor', () => {
  it('shows a row without a mode as strip', () => {
    render(
      <ServiceExposureEditor
        rows={[{ service: 'web', port: '8080' }]}
        onChange={jest.fn()}
      />,
    );

    expect(screen.getByTestId('expose-authorization-0')).toHaveValue('STRIP');
    expect(
      screen.getByRole('option', { name: 'Pass bearer through' }),
    ).toBeInTheDocument();
  });

  it("sets a row's authorization mode and leaves the other rows as they were", () => {
    const onChange = jest.fn();
    const rows: ServiceExposureRow[] = [
      { service: 'web', port: '8080' },
      { service: 'api', port: '9000' },
    ];
    render(<ServiceExposureEditor rows={rows} onChange={onChange} />);

    fireEvent.change(screen.getByTestId('expose-authorization-1'), {
      target: { value: 'BEARER_PASSTHROUGH' },
    });

    expect(onChange).toHaveBeenCalledWith([
      { service: 'web', port: '8080' },
      { service: 'api', port: '9000', authorizationMode: 'BEARER_PASSTHROUGH' },
    ]);
  });
});
