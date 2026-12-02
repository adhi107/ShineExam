import React, { createContext, useContext, useState, useCallback } from 'react';
import { setDocumentIdentity } from '../platform/android';

export interface AuthenticatedProfile {
  userId: string;
  name?: string;
  role: 'answerer' | 'admin' | 'super_admin';
  tenantId: string;
  sessionId: string;
  expiresAt?: string;
  watermarkEnabled?: boolean;
  allowPdfDownloads?: boolean;
  tenant?: { name?: string; brandTitle?: string; watermarkColor?: string; primaryColor?: string };
}

export interface SecurityContextValue {
  userId: string;
  sessionId: string;
  orgName: string;
  profile: AuthenticatedProfile | null;
  initSession: (profile: AuthenticatedProfile) => void;
  clearSession: () => void;
}

const SecurityContext = createContext<SecurityContextValue>({
  userId: '', sessionId: '', orgName: '', profile: null, initSession: () => {}, clearSession: () => {},
});

export const SecurityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<AuthenticatedProfile | null>(null);
  const initSession = useCallback((verified: AuthenticatedProfile) => {
    setProfile(verified);
    setDocumentIdentity(verified.role === 'answerer' && verified.watermarkEnabled !== false ? {
      organization: verified.tenant?.brandTitle || verified.tenant?.name || '',
      name: verified.name || verified.userId,
      userId: verified.userId,
      expiresAt: verified.expiresAt || '',
    } : null);
  }, []);
  const clearSession = useCallback(() => {
    setProfile(null);
    setDocumentIdentity(null);
    sessionStorage.removeItem('securitySessionId');
  }, []);

  return (
    <SecurityContext.Provider value={{
      profile, initSession, clearSession, userId: profile?.userId || '', sessionId: profile?.sessionId || '',
      orgName: profile?.tenant?.brandTitle || profile?.tenant?.name || '',
    }}>
      {children}
    </SecurityContext.Provider>
  );
};

export const useSecurityContext = (): SecurityContextValue => useContext(SecurityContext);
export default SecurityContext;
