import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { UserRole, UserSession } from "../types/auth";
import { Storage, StorageKeys } from "../utils/storage";
import { setSecurityCallbacks, clearApiCache, apiClient } from "../api/client";
import { useTenant } from './TenantContext';

interface AuthContextType {
  isLoggedIn: boolean;
  userId: string;
  role: UserRole | null;
  user: UserSession | null;
  isLoading: boolean;
  isSuspended: boolean;
  suspensionReason: string;
  login: (session: UserSession) => Promise<void>;
  logout: () => Promise<void>;
  checkSuspension: () => Promise<boolean>;
  setSuspended: (suspended: boolean, reason?: string) => void;
  acknowledgeSuspension: () => Promise<void>;
  switchActiveTenant: (tenantId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { loadTenantBranding, clearTenantBranding } = useTenant();
  const [user, setUser] = useState<UserSession | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSuspended, setIsSuspended] = useState<boolean>(false);
  const [suspensionReason, setSuspensionReason] = useState<string>("");

  const logout = useCallback(async () => {
    try { await apiClient.post('/auth/logout', {}); } catch { /* Local sign-out still clears credentials. */ }
    clearApiCache();
    clearTenantBranding();
    await Promise.all([
      Storage.removeItem(StorageKeys.USER_ID),
      Storage.removeItem(StorageKeys.USER_ROLE),
      Storage.removeItem(StorageKeys.USER_TOKEN),
      Storage.removeItem(StorageKeys.SECURITY_SESSION_ID),
      Storage.removeItem(StorageKeys.ACTIVE_TENANT_ID),
      Storage.removeItem(StorageKeys.TENANT_ID),
      Storage.removeItem(StorageKeys.TENANT_BRANDING),
      Storage.removeItem(StorageKeys.SUSPENDED_FLAG),
    ]);
    setUser(null);
  }, [clearTenantBranding]);

  const setSuspended = useCallback((suspended: boolean, reason = "") => {
    setIsSuspended(suspended);
    setSuspensionReason(reason);
    if (suspended) {
      Storage.setItem(StorageKeys.SUSPENDED_FLAG, "true");
    } else {
      Storage.removeItem(StorageKeys.SUSPENDED_FLAG);
    }
  }, []);

  // Hook security callbacks to API client
  useEffect(() => {
    setSecurityCallbacks({
      onSuspended: (reason: string) => {
        setSuspended(true, reason);
      },
      onUnauthorized: () => {
        logout();
      },
    });
  }, [logout, setSuspended]);

  // Load existing session on startup
  useEffect(() => {
    const restoreSession = async () => {
      try {
        const [savedUserId, savedRole, savedSuspended, savedToken] = await Promise.all([
          Storage.getItem<string>(StorageKeys.USER_ID),
          Storage.getItem<string>(StorageKeys.USER_ROLE),
          Storage.getItem<string>(StorageKeys.SUSPENDED_FLAG),
          Storage.getItem<string>(StorageKeys.USER_TOKEN),
        ]);

        if (savedSuspended === "true") {
          setIsSuspended(true);
          setSuspensionReason("Security Policy Violation: Account suspended.");
        }

        if (savedUserId && savedRole && savedToken) {
          const response = await apiClient.get<{ user: UserSession }>('/auth/session', undefined, { bypassCache: true });
          setUser({ ...response.user, token: savedToken });
          await loadTenantBranding();
        }
      } catch (e) {
        // Fallback to logged out state
      } finally {
        setIsLoading(false);
      }
    };

    restoreSession();
  }, []);

  const login = useCallback(async (session: UserSession) => {
    clearApiCache();
    if (!session.token) throw new Error('The server did not establish a secure session.');
    await Storage.removeItem(StorageKeys.ACTIVE_TENANT_ID);
    await Promise.all([
      Storage.setItem(StorageKeys.USER_ID, session.userId),
      Storage.setItem(StorageKeys.USER_ROLE, session.role),
      session.token ? Storage.setItem(StorageKeys.USER_TOKEN, session.token) : Promise.resolve(),
      session.tenantId ? Storage.setItem(StorageKeys.TENANT_ID, session.tenantId) : Promise.resolve(),
      session.securitySessionId
        ? Storage.setItem(StorageKeys.SECURITY_SESSION_ID, session.securitySessionId)
        : Promise.resolve(),
    ]);
    Storage.removeItem(StorageKeys.SUSPENDED_FLAG);
    setIsSuspended(false);
    setSuspensionReason("");
    setUser(session);
    await loadTenantBranding(session.tenantId);
  }, [loadTenantBranding]);

  const checkSuspension = useCallback(async (): Promise<boolean> => {
    const flag = await Storage.getItem<string>(StorageKeys.SUSPENDED_FLAG);
    return flag === "true";
  }, []);

  const acknowledgeSuspension = useCallback(async () => {
    await Storage.removeItem(StorageKeys.SUSPENDED_FLAG);
    setIsSuspended(false);
    setSuspensionReason("");
  }, []);

  const switchActiveTenant = useCallback(async (tenantId: string) => {
    if (user?.role !== 'super_admin') throw new Error('Only a super administrator can switch tenants.');
    clearApiCache();
    await Storage.removeItem(StorageKeys.TENANT_BRANDING);
    await Storage.setItem(StorageKeys.ACTIVE_TENANT_ID, tenantId);
    if (tenantId) await loadTenantBranding(tenantId);
    else clearTenantBranding();
  }, [user, loadTenantBranding, clearTenantBranding]);

  return (
    <AuthContext.Provider
      value={{
        isLoggedIn: !!user?.userId && !!user?.role,
        userId: user?.userId || "",
        role: user?.role || null,
        user,
        isLoading,
        isSuspended,
        suspensionReason,
        login,
        logout,
        checkSuspension,
        setSuspended,
        acknowledgeSuspension,
        switchActiveTenant,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
