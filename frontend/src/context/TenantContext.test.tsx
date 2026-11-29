import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { TenantProvider, useTenant } from './TenantContext';
import { apiGet } from '../services/api';

jest.mock('../services/api', () => ({ apiGet: jest.fn(), getMediaUrl: (value: string) => value }));
function TenantControls() {
  const { tenant, loadTenantBranding } = useTenant();
  return <div><span aria-label="Organization">{tenant.name}</span>
    <button onClick={() => loadTenantBranding('A')}>Tenant A</button>
    <button onClick={() => loadTenantBranding('B')}>Tenant B</button></div>;
}
beforeEach(() => {
  sessionStorage.clear();
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => { sessionStorage.clear(); jest.clearAllMocks(); jest.restoreAllMocks(); });

test('a late tenant response cannot overwrite the selected organization or request context', async () => {
  const pending: Array<(value: any) => void> = [];
  (apiGet as jest.Mock).mockImplementation(() => new Promise(resolve => pending.push(resolve)));
  render(<TenantProvider><TenantControls /></TenantProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Tenant A' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tenant B' }));
  await act(async () => { pending[1]({ branding: { tenantId: 'B', name: 'Organization B', logoUrl: '/logo.png' } }); });
  await act(async () => { pending[0]({ branding: { tenantId: 'A', name: 'Organization A', logoUrl: '/logo.png' } }); });
  expect(screen.getByLabelText('Organization')).toHaveTextContent('Organization B');
  expect(sessionStorage.getItem('activeTenantId')).toBe('B');
  expect(sessionStorage.getItem('tenantId')).toBe('B');
});
