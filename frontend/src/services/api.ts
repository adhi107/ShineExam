export function getApiBase(): string {
  if (typeof window !== "undefined" && window.SHINE_ANDROID?.apiBaseUrl) {
    return window.SHINE_ANDROID.apiBaseUrl.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined" && window.SHINE_API_ORIGIN) {
    return window.SHINE_API_ORIGIN.replace(/\/+$/, "");
  }
  if (process.env.REACT_APP_API_BASE_URL) {
    return process.env.REACT_APP_API_BASE_URL.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined" && window.location) {
    const { hostname, protocol, port } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `${protocol}//${hostname}:5000`;
    }
    // If frontend is on a dedicated client port (e.g. 3000, 5173, 8080), route backend API calls to port 5000 on that same host
    if (port && port !== "80" && port !== "443" && port !== "5000") {
      return `${protocol}//${hostname}:5000`;
    }
    return window.location.origin;
  }
  return "http://127.0.0.1:5000";
}

export const API_BASE = getApiBase().endsWith("/api") ? getApiBase() : `${getApiBase()}/api`;

export function buildUrl(path: string): string {
  const base = getApiBase();
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  if (cleanPath.startsWith("/api/")) {
    const rootBase = base.replace(/\/api$/, "");
    return `${rootBase}${cleanPath}`;
  }
  const apiRoot = base.endsWith("/api") ? base : `${base}/api`;
  return `${apiRoot}${cleanPath}`;
}

export function getMediaUrl(url?: string): string {
  if (!url) return "";
  if (url.startsWith("blob:") || url.startsWith("data:")) {
    return url;
  }
  // Strip hardcoded localhost / 127.0.0.1 origins saved in legacy DB records
  let cleanUrl = url.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, "");

  if (cleanUrl.startsWith("http://") || cleanUrl.startsWith("https://")) {
    try {
      const media = new URL(cleanUrl);
      if (media.origin === new URL(getApiBase()).origin) {
        media.pathname = media.pathname.replace(/^\/(?:api\/)*uploads\//, "/api/uploads/");
        return media.toString();
      }
    } catch { /* Preserve the existing image/player error path for invalid URLs. */ }
    return cleanUrl;
  }
  const base = getApiBase();
  const rootBase = base.replace(/\/api$/, "");
  let cleanPath = cleanUrl.startsWith("/") ? cleanUrl : `/${cleanUrl}`;
  if (!cleanPath.startsWith("/api/")) {
    cleanPath = `/api${cleanPath}`;
  }
  return `${rootBase}${cleanPath}`;
}

export function getAuthHeaders(): Record<string, string> {
  const userId = sessionStorage.getItem("userId") || "";
  const role = sessionStorage.getItem("role") || "";
  const tenantId = sessionStorage.getItem("activeTenantId") || sessionStorage.getItem("tenantId") || "";
  const headers: Record<string, string> = {};
  if (userId) headers["X-User-Id"] = userId;
  if (role) headers["X-User-Role"] = role;
  if (tenantId) headers["X-Tenant-Id"] = tenantId;
  return headers;
}

export const SESSION_ENDED_EVENT = "shine:session-ended";

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}

async function fetchApi(url: string, options: RequestInit): Promise<Response> {
  const sessionId = sessionStorage.getItem("securitySessionId");
  const response = await fetch(url, { ...options, credentials: "include" });
  const path = new URL(url, window.location.href).pathname;
  if (response.status === 401 && sessionId && sessionId === sessionStorage.getItem("securitySessionId") &&
      !["/api/auth/login", "/api/auth/session", "/api/auth/logout"].includes(path)) {
    window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
  }
  return response;
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = "Request failed";
    try {
      const body = await res.clone().json();
      let rawMsg = body.error || body.message || message;
      if (Array.isArray(rawMsg)) {
        rawMsg = rawMsg.filter(item => typeof item === "string" && item.trim().length > 0).join(" ") || "Invalid request payload";
      } else if (typeof rawMsg === "object" && rawMsg !== null) {
        rawMsg = Object.values(rawMsg).filter(item => typeof item === "string" && item.trim().length > 0).join(" ") || JSON.stringify(rawMsg);
      }
      message = String(rawMsg || message);
    } catch {
      const text = await res.text().catch(() => "");
      message = res.status === 413
        ? "The server rejected this request because it was too large. Reduce the size of the file or images and try again."
        : text || message;
    }
    throw new ApiError(message, res.status);
  }
  return res.json();
}

// In-flight GET promise deduplication map to prevent simultaneous duplicate network requests
const inFlightRequests = new Map<string, Promise<any>>();
const inFlightIds = new Map<string, symbol>();

// Short TTL response cache (in milliseconds) for GET requests to eliminate duplicate cascading calls
interface CacheEntry {
  data: any;
  timestamp: number;
}
const responseCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 1200; // 1.2 seconds window for debouncing identical React renders/mounts
let cacheEpoch = 0;

export function clearApiCache(pathPrefix?: string) {
  cacheEpoch++;
  inFlightRequests.clear();
  inFlightIds.clear();
  if (!pathPrefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.includes(pathPrefix)) {
      responseCache.delete(key);
    }
  }
}

export interface ApiGetOptions {
  bypassCache?: boolean;
  cacheTtlMs?: number;
}

export async function apiGet<T>(url: string, options?: ApiGetOptions): Promise<T> {
  const requestEpoch = cacheEpoch;
  const fullUrl = buildUrl(url);
  const authHeaders = getAuthHeaders();
  const cacheKey = `${fullUrl}::${JSON.stringify(authHeaders)}`;
  const bypassCache = options?.bypassCache ?? false;
  const ttl = options?.cacheTtlMs ?? CACHE_TTL_MS;

  // 1. Return from short-term cache if fresh and not bypassed
  if (!bypassCache && responseCache.has(cacheKey)) {
    const entry = responseCache.get(cacheKey)!;
    if (Date.now() - entry.timestamp < ttl) {
      return Promise.resolve(entry.data as T);
    }
    responseCache.delete(cacheKey);
  }

  // 2. Return in-flight promise if identical request is already active
  if (inFlightRequests.has(cacheKey)) {
    return inFlightRequests.get(cacheKey) as Promise<T>;
  }

  // 3. Initiate new fetch request
  const requestId = Symbol();
  inFlightIds.set(cacheKey, requestId);
  const fetchPromise = (async () => {
    try {
      const res = await fetchApi(fullUrl, {
        cache: bypassCache ? "no-store" : "default",
        headers: {
          ...authHeaders,
        },
      });
      const data = await handleResponse<T>(res);
      if (requestEpoch === cacheEpoch && inFlightIds.get(cacheKey) === requestId) {
        if (/\bno-store\b/i.test(res.headers?.get("Cache-Control") ?? "")) {
          responseCache.delete(cacheKey);
        } else {
          responseCache.set(cacheKey, { data, timestamp: Date.now() });
        }
      }
      return data;
    } finally {
      if (inFlightIds.get(cacheKey) === requestId) {
        inFlightRequests.delete(cacheKey);
        inFlightIds.delete(cacheKey);
      }
    }
  })();

  inFlightRequests.set(cacheKey, fetchPromise);
  return fetchPromise;
}

export async function apiPost<T>(url: string, body: any): Promise<T> {
  clearApiCache();
  const res = await fetchApi(buildUrl(url), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
    },
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

export async function apiPut<T>(url: string, body: any): Promise<T> {
  clearApiCache();
  const res = await fetchApi(buildUrl(url), {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
    },
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

export async function apiPatch<T>(url: string, body: any): Promise<T> {
  clearApiCache();
  const res = await fetchApi(buildUrl(url), {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
    },
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

export async function apiPostForm<T>(url: string, body: FormData): Promise<T> {
  clearApiCache();
  const res = await fetchApi(buildUrl(url), {
    method: "POST",
    headers: {
      ...getAuthHeaders(),
    },
    body,
  });
  return handleResponse<T>(res);
}

export async function apiPutForm<T>(url: string, body: FormData): Promise<T> {
  clearApiCache();
  const res = await fetchApi(buildUrl(url), {
    method: "PUT",
    headers: {
      ...getAuthHeaders(),
    },
    body,
  });
  return handleResponse<T>(res);
}

export async function apiDelete<T>(url: string): Promise<T> {
  clearApiCache();
  const res = await fetchApi(buildUrl(url), {
    method: "DELETE",
    headers: {
      ...getAuthHeaders(),
    },
  });
  return handleResponse<T>(res);
}

