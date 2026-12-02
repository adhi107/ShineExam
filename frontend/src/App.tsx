import React, { useState, useEffect, useCallback } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import Login from './components/Login';
import AdminDashboard from './components/AdminDashboard';
import AnswererDashboard from './components/AnswererDashboard';
import SuperAdminDashboard from './components/SuperAdminDashboard';
import { useSecurityContext } from './security';
import type { AuthenticatedProfile } from './security/SecurityContext';
import { useInactivityLogout } from './hooks/useInactivityLogout';
import { TenantProvider, useTenant } from './context/TenantContext';
import { apiGet, apiPost, clearApiCache } from './services/api';
import './App.css';
import './CardMotion.css';

function AccountSuspendedPage({ onLogout }: { onLogout: () => void }) {
  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      width: '100vw',
      height: '100vh',
      background: '#07070d',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 2147483647,
      color: '#fff',
      padding: '20px',
      fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif",
    }}>
      <div style={{
        maxWidth: '520px',
        width: '100%',
        background: 'linear-gradient(180deg, #18111e 0%, #0d0914 100%)',
        border: '2px solid #ef4444',
        borderRadius: '20px',
        padding: '3rem 2.5rem',
        textAlign: 'center',
        boxShadow: '0 25px 80px rgba(0,0,0,0.95), 0 0 50px rgba(239, 68, 68, 0.35)',
      }}>
        <div style={{ fontSize: '3.5rem', marginBottom: '1rem' }}>🚫</div>
        <h2 style={{ fontSize: '1.75rem', fontWeight: 800, color: '#ef4444', margin: '0 0 1rem 0' }}>
          ACCOUNT SUSPENDED
        </h2>
        <div style={{
          fontSize: '1.15rem',
          fontWeight: 700,
          color: '#fff',
          background: 'rgba(239, 68, 68, 0.2)',
          border: '1px solid rgba(239, 68, 68, 0.6)',
          borderRadius: '12px',
          padding: '16px 20px',
          margin: '1.25rem 0',
        }}>
          Your account is suspended. Contact the admin for unblock.
        </div>
        <p style={{ fontSize: '0.9rem', color: 'rgba(255,255,255,0.8)', lineHeight: 1.6, margin: '1rem 0 1.5rem 0' }}>
          A critical security policy violation (unauthorized screenshot or screen capture) was recorded. Your exam access has been terminated and your account is permanently blocked.
        </p>
        <button
          type="button"
          onClick={onLogout}
          style={{
            background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
            color: '#fff',
            border: 'none',
            padding: '12px 28px',
            fontSize: '1rem',
            fontWeight: 700,
            borderRadius: '10px',
            cursor: 'pointer',
            boxShadow: '0 4px 14px rgba(239, 68, 68, 0.4)',
          }}
        >
          Exit to Login
        </button>
      </div>
    </div>
  );
}

function MainAppRoutes() {
  const [isSuspended, setIsSuspended] = useState<boolean>(() => {
    return sessionStorage.getItem('account_permanently_blocked') === 'true';
  });
  const navigate = useNavigate();
  const { initSession, clearSession, profile } = useSecurityContext();
  const currentRole = profile?.role;
  const currentUser = profile?.userId || '';
  const { loadTenantBranding } = useTenant();
  const [restoringSession, setRestoringSession] = useState(true);

  useEffect(() => {
    if (localStorage.getItem('shine_signed_out') === 'true') {
      clearSession();
      setRestoringSession(false);
      return;
    }
    let cancelled = false;
    apiGet<{ user: AuthenticatedProfile }>('/auth/session', { bypassCache: true })
      .then(async ({ user }) => {
        if (cancelled) return;
        sessionStorage.removeItem('account_permanently_blocked');
        setIsSuspended(false);
        sessionStorage.setItem('userId', user.userId);
        sessionStorage.setItem('role', user.role);
        sessionStorage.setItem('tenantId', user.tenantId);
        if (user.role !== 'super_admin' || !sessionStorage.getItem('activeTenantId')) {
          sessionStorage.setItem('activeTenantId', user.tenantId);
        }
        sessionStorage.setItem('securitySessionId', user.sessionId);
        initSession(user);
        await loadTenantBranding(user.role === 'super_admin' ? undefined : user.tenantId);
      })
      .catch(() => {
        if (cancelled) return;
        clearSession();
        clearApiCache();
        sessionStorage.removeItem('userId');
        sessionStorage.removeItem('role');
      })
      .finally(() => { if (!cancelled) setRestoringSession(false); });
    return () => { cancelled = true; };
  }, [loadTenantBranding, initSession, clearSession]);

  useEffect(() => {
    if (!profile || profile.role === 'super_admin') return;
    const refreshModules = () => {
      if (!document.hidden) void loadTenantBranding(profile.tenantId);
    };
    const timer = window.setInterval(refreshModules, 30_000);
    document.addEventListener('visibilitychange', refreshModules);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshModules);
    };
  }, [loadTenantBranding, profile]);

  // Restore session and verify candidate account status on load/refresh.
  useEffect(() => {
    const isBlockedFlag = sessionStorage.getItem('account_permanently_blocked') === 'true';
    if (isBlockedFlag) {
      setIsSuspended(true);
      return;
    }

    if (currentRole === 'answerer' && currentUser) {
      apiGet<{ tests?: any[] }>(`/answerer/tests?userId=${encodeURIComponent(currentUser)}`)
        .catch((err: any) => {
          if (err?.message && (err.message.includes('suspended') || err.message.includes('blocked'))) {
            sessionStorage.setItem('account_permanently_blocked', 'true');
            setIsSuspended(true);
          }
        });
    }
  }, [currentRole, currentUser]);

  const handleLogin = (user: AuthenticatedProfile) => {
    const { role, userId, sessionId } = user;
    localStorage.removeItem('shine_signed_out');
    sessionStorage.removeItem('account_permanently_blocked');
    setIsSuspended(false);
    sessionStorage.setItem('role', role);
    sessionStorage.setItem('userId', userId);
    if (sessionId) {
      sessionStorage.setItem('securitySessionId', sessionId);
    }
    initSession(user);

    if (role === 'super_admin') {
      navigate('/super-admin');
    } else if (role === 'admin') {
      navigate('/admin');
    } else {
      navigate('/dashboard');
    }
  };

  const handleLogout = useCallback(() => {
    localStorage.setItem('shine_signed_out', 'true');
    void apiPost('/auth/logout', {}).catch(console.error);
    clearApiCache();
    clearSession();
    sessionStorage.clear();
    setIsSuspended(false);
    navigate('/login');
  }, [clearSession, navigate]);

  useEffect(() => {
    if (!profile?.expiresAt) return;
    const expires = Date.parse(profile.expiresAt);
    if (!Number.isFinite(expires)) return;
    const timer = window.setTimeout(() => {
      handleLogout();
      sessionStorage.setItem('shine_session_expired', 'true');
    }, Math.max(0, expires - Date.now()));
    return () => window.clearTimeout(timer);
  }, [profile?.expiresAt, handleLogout]);

  const handleEnterTenantAdmin = (tenantId: string) => {
    clearApiCache();
    sessionStorage.setItem("activeTenantId", tenantId);
    navigate('/admin');
  };

  const isLoggedIn = !!currentRole && !!currentUser;

  // Global inactivity auto-logout tracker
  useInactivityLogout({ onLogout: handleLogout, isLoggedIn });

  if (restoringSession) return <div role="status" style={{ padding: 24 }}>Loading examination portal…</div>;

  if (isSuspended) {
    return <AccountSuspendedPage onLogout={handleLogout} />;
  }

  const getDefaultRoute = () => {
    if (!isLoggedIn) return '/login';
    if (currentRole === 'super_admin') return '/super-admin';
    if (currentRole === 'admin') return '/admin';
    return '/dashboard';
  };

  return (
    <Routes>
      <Route
        path="/login"
        element={
          isLoggedIn
            ? <Navigate to={getDefaultRoute()} replace />
            : <Login onLogin={handleLogin} />
        }
      />
      <Route
        path="/super-admin/login"
        element={
          isLoggedIn && currentRole === 'super_admin'
            ? <Navigate to="/super-admin" replace />
            : <Login onLogin={handleLogin} defaultRole="super_admin" />
        }
      />
      <Route
        path="/super-admin/*"
        element={
          isLoggedIn && currentRole === 'super_admin'
            ? <SuperAdminDashboard onLogout={handleLogout} onEnterTenantAdmin={handleEnterTenantAdmin} />
            : isLoggedIn
            ? <Navigate to={getDefaultRoute()} replace />
            : <Login onLogin={handleLogin} defaultRole="super_admin" />
        }
      />
      <Route
        path="/admin/*"
        element={
          isLoggedIn && (currentRole === 'admin' || currentRole === 'super_admin')
            ? <AdminDashboard adminName={currentUser} onLogout={handleLogout} />
            : <Navigate to="/login" replace />
        }
      />
      <Route
        path="/dashboard/*"
        element={
          isLoggedIn && currentRole === 'answerer'
            ? <AnswererDashboard userName={currentUser} onLogout={handleLogout} />
            : <Navigate to="/login" replace />
        }
      />
      <Route
        path="*"
        element={
          <Navigate to={getDefaultRoute()} replace />
        }
      />
    </Routes>
  );
}

function App() {
  return (
    <TenantProvider>
      <MainAppRoutes />
    </TenantProvider>
  );
}

export default App;
