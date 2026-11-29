export type UserRole = "answerer" | "admin" | "super_admin";

export interface UserSession {
  userId: string;
  role: UserRole;
  name?: string;
  email?: string;
  token?: string;
  tenantId?: string;
  securitySessionId?: string;
  isActive?: boolean;
  validUntil?: string;
}

export interface TenantBranding {
  tenantId: string;
  brandTitle: string;
  name: string;
  logoUrl?: string;
  primaryColor?: string;
  accentColor?: string;
  supportEmail?: string;
  features?: Record<string, boolean>;
  securityPolicy?: {
    enforceScreenShield?: boolean;
    enforceWatermark?: boolean;
    blockOnScreenshot?: boolean;
    blockOnScreenRecord?: boolean;
    maxConcurrentSessions?: number;
    sessionTimeoutMinutes?: number;
  };
}
