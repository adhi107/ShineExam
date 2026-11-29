/**
 * Global Environment Configuration
 * Each environment explicitly configures its own HTTPS backend.
 */
export const ENV = {
  API_BASE_URL: (process.env.EXPO_PUBLIC_API_BASE_URL || "").trim().replace(/\/+$/, ""),

  // Request timeout in milliseconds
  TIMEOUT_MS: 20000,
};

export function getApiBaseUrl(): string {
  return ENV.API_BASE_URL;
}

export function requireApiBaseUrl(): string {
  const configured = getApiBaseUrl();
  try { if (new URL(configured).protocol === "https:") return configured; } catch { /* Missing environment */ }
  throw new Error("Configure this app's HTTPS environment before signing in.");
}

