import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { TenantBranding } from "../types/auth";
import { Storage, StorageKeys } from "../utils/storage";
import { apiClient } from "../api/client";

export interface ThemeColors {
  primary: string;
  accent: string;
  danger: string;
  warning: string;
  success: string;
  background: string;
  card: string;
  textPrimary: string;
  textSecondary: string;
  border: string;
}

export interface AppTheme {
  primaryColor: string;
  accentColor: string;
  brandTitle: string;
  colors: ThemeColors;
}

export const defaultThemeColors: ThemeColors = {
  primary: "#2563eb",
  accent: "#38bdf8",
  danger: "#ef4444",
  warning: "#f59e0b",
  success: "#10b981",
  background: "#f8fafc",
  card: "#ffffff",
  textPrimary: "#0f172a",
  textSecondary: "#64748b",
  border: "#e2e8f0",
};

export const defaultTheme: AppTheme = {
  primaryColor: "#2563eb",
  accentColor: "#38bdf8",
  brandTitle: "Examination Portal",
  colors: defaultThemeColors,
};

export function buildAppTheme(
  primary?: string,
  accent?: string,
  brandTitle?: string
): AppTheme {
  const primaryColor = primary || defaultTheme.primaryColor;
  const accentColor = accent || defaultTheme.accentColor;
  return {
    primaryColor,
    accentColor,
    brandTitle: brandTitle || defaultTheme.brandTitle,
    colors: {
      ...defaultThemeColors,
      primary: primaryColor,
      accent: accentColor,
    },
  };
}

interface TenantContextType {
  tenant: TenantBranding | null;
  theme: AppTheme;
  loadTenantBranding: (tenantId?: string) => Promise<void>;
  updateTheme: (primaryColor: string, accentColor: string) => void;
  clearTenantBranding: () => void;
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [tenant, setTenant] = useState<TenantBranding | null>(null);
  const [theme, setTheme] = useState<AppTheme>(defaultTheme);
  const brandingGeneration = useRef(0);

  const clearTenantBranding = useCallback(() => {
    brandingGeneration.current++;
    setTenant(null);
    setTheme(defaultTheme);
  }, []);

  const loadTenantBranding = useCallback(async (tenantId?: string) => {
    const generation = ++brandingGeneration.current;
    try {
      const activeTenant = tenantId || (await Storage.getItem<string>(StorageKeys.ACTIVE_TENANT_ID)) || (await Storage.getItem<string>(StorageKeys.TENANT_ID));
      if (!activeTenant) {
        return;
      }
      const response = await apiClient.get<{ branding: TenantBranding }>(`/auth/tenant-branding?tenantId=${encodeURIComponent(activeTenant)}`);
      const data = response.branding;
      if (data && generation === brandingGeneration.current) {
        setTenant(data);
        setTheme(
          buildAppTheme(
            data.primaryColor,
            data.accentColor,
            data.brandTitle || data.name
          )
        );
        await Storage.setItem(StorageKeys.TENANT_BRANDING, data);
      }
    } catch (e) {
      // Retain cached or default branding
    }
  }, []);

  const updateTheme = useCallback((primaryColor: string, accentColor: string) => {
    setTheme((prev) => buildAppTheme(primaryColor, accentColor, prev.brandTitle));
  }, []);

  useEffect(() => {
    const initBranding = async () => {
      const generation = brandingGeneration.current;
      const cached = await Storage.getItem<TenantBranding>(StorageKeys.TENANT_BRANDING);
      if (cached && generation === brandingGeneration.current) {
        setTenant(cached);
        setTheme(
          buildAppTheme(
            cached.primaryColor,
            cached.accentColor,
            cached.brandTitle || cached.name
          )
        );
      }
    };
    initBranding();
  }, []);

  return (
    <TenantContext.Provider value={{ tenant, theme, loadTenantBranding, updateTheme, clearTenantBranding }}>
      {children}
    </TenantContext.Provider>
  );
};

export const useTenant = () => {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error("useTenant must be used within a TenantProvider");
  }
  return context;
};

export default TenantContext;
