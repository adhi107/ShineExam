import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { SecurityProvider } from './security/SecurityContext';
import { apiGet, clearApiCache, SESSION_ENDED_EVENT } from './services/api';

// CRA's Jest resolver does not use React Router 7's package export map.
jest.mock('react-router-dom', () => {
  const path = require('path');
  const { TextEncoder, TextDecoder } = require('util');
  Object.assign(global, { TextEncoder, TextDecoder });
  const router = path.dirname(require.resolve('react-router/package.json'));
  return jest.requireActual(path.join(router, 'dist/development/index.js'));
}, { virtual: true });

jest.mock('./security', () => require('./security/SecurityContext'));
jest.mock('./context/TenantContext', () => {
  const loadTenantBranding = async () => {};
  return {
    TenantProvider: ({ children }: { children: React.ReactNode }) => children,
    useTenant: () => ({ loadTenantBranding }),
  };
});
jest.mock('./components/Login', () => () => <h1>Sign in</h1>);
jest.mock('./components/AdminDashboard', () => () => <h1>Admin dashboard</h1>);
jest.mock('./components/AnswererDashboard', () => () => <h1>Student dashboard</h1>);
jest.mock('./components/SuperAdminDashboard', () => () => <h1>Super admin dashboard</h1>);

const originalFetch = window.fetch;

function response(status: number, body: object) {
  const json = async () => body;
  return { status, ok: status < 300, json, clone: () => ({ json }) };
}

function start(path = '/admin') {
  render(
    <React.StrictMode>
      <MemoryRouter initialEntries={[path]}>
        <SecurityProvider><App /></SecurityProvider>
      </MemoryRouter>
    </React.StrictMode>,
  );
}

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  clearApiCache();
  window.fetch = originalFetch;
});

test.each([
  ['admin', '/admin', 'Admin dashboard'],
  ['super_admin', '/super-admin', 'Super admin dashboard'],
  ['answerer', '/dashboard', 'Student dashboard'],
])('refresh restores the %s session once and ignores the old block flag', async (role, path, name) => {
  sessionStorage.setItem('account_permanently_blocked', 'true');
  const fetch = jest.fn().mockImplementation(async (url: string) => url.endsWith('/auth/session') ?
    response(200, { user: { userId: 'signed-in', tenantId: 'default', sessionId: 'verified', role } }) :
    response(200, {}));
  window.fetch = fetch;

  start(path);

  expect(await screen.findByRole('heading', { name })).toBeInTheDocument();
  expect(sessionStorage.getItem('account_permanently_blocked')).toBeNull();
  const requests = fetch.mock.calls.map(([url]) => url);
  expect(requests.filter(url => url.endsWith('/auth/session'))).toHaveLength(1);
  expect(requests.filter(url => url.includes('/violation/') || url.includes('/answerer/tests'))).toHaveLength(0);
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/session$/),
    expect.objectContaining({ credentials: 'include', cache: 'no-store' }));
});

test('a denied session shows the server reason without a screenshot warning', async () => {
  sessionStorage.setItem('account_permanently_blocked', 'true');
  window.fetch = jest.fn().mockResolvedValue(response(403, { error: 'Your organization is inactive' }));
  start();
  expect(await screen.findByText('Your organization is inactive')).toBeInTheDocument();
  expect(screen.queryByText(/screenshot/i)).not.toBeInTheDocument();
});

test('simultaneous unauthorized dashboard requests return to login once', async () => {
  window.fetch = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/auth/session')) {
      return response(200, { user: { userId: 'admin', tenantId: 'default', sessionId: 'verified', role: 'admin' } });
    }
    if (url.includes('/public/')) return response(200, {});
    return response(401, { error: 'Authentication required' });
  });
  let sessionEnded = 0;
  const count = () => { sessionEnded++; };
  window.addEventListener(SESSION_ENDED_EVENT, count);
  try {
    start();
    expect(await screen.findByRole('heading', { name: 'Admin dashboard' })).toBeInTheDocument();
    await act(async () => {
      await Promise.allSettled([apiGet('/admin/users'), apiGet('/admin/exams')]);
    });
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(sessionEnded).toBe(1);
  } finally {
    window.removeEventListener(SESSION_ENDED_EVENT, count);
  }
});
