import { apiClient } from "./client";
import { TenantBranding, UserRole, UserSession } from "../types/auth";

export const authApi = {
  async login(payload: {
    userId: string;
    password: string;
    role?: UserRole;
  }): Promise<{
    success: boolean;
    user?: UserSession;
    role?: UserRole;
    userId?: string;
    sessionId?: string;
    token?: string;
    tenantId?: string;
    message?: string;
    requiresPasswordChange?: boolean;
  }> {
    const response = await apiClient.post<{ user: UserSession & { sessionId?: string } }>("/auth/login", payload);
    return { success: true, user: response.user, ...response.user, sessionId: response.user.sessionId };
  },

  async getTenantBranding(tenantId?: string): Promise<TenantBranding> {
    const params = tenantId ? { tenantId } : undefined;
    const response = await apiClient.get<{ branding: TenantBranding }>("/auth/tenant-branding", { params });
    return response.branding;
  },

  async reportSecurityViolation(payload: {
    userId: string;
    violationType: string;
    details?: any;
  }): Promise<{ message: string; blocked?: boolean }> {
    return apiClient.post("/security/violation/block", payload);
  },
};
