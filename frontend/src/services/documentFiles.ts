import { getApiBase, getAuthHeaders } from './api';

export function documentUrl(source: string): URL {
  const url = new URL(source, window.location.href);
  const tenant = getAuthHeaders()['X-Tenant-Id'];
  if (isPortalFile(url) && tenant && sessionStorage.getItem('role') === 'super_admin' && !url.searchParams.has('tenantId')) {
    url.searchParams.set('tenantId', tenant);
  }
  return url;
}

export function isPortalFile(url: URL): boolean {
  const apiOrigin = new URL(getApiBase(), window.location.href).origin;
  return url.origin === apiOrigin && /^\/(?:api|uploads)\//.test(url.pathname);
}

export async function fetchDocument(source: string, signal: AbortSignal): Promise<Response> {
  const url = documentUrl(source);
  const portalFile = isPortalFile(url);
  const response = await fetch(url.href, {
    signal,
    credentials: portalFile ? 'include' : 'same-origin',
    headers: portalFile ? getAuthHeaders() : undefined,
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error('Sign in to view this document.');
    if (response.status === 403) throw new Error('You do not have access to this document.');
    if (response.status === 404) throw new Error('This document could not be found.');
    if (portalFile && response.headers.get('Content-Type')?.startsWith('application/json')) {
      const body = await response.json().catch(() => null);
      if (typeof body?.error === 'string') throw new Error(body.error);
    }
    throw new Error('The document could not be loaded. Please try again.');
  }
  if (response.headers.get('Content-Type')?.startsWith('text/html')) {
    throw new Error('The document could not be loaded. Please sign in again or contact your administrator.');
  }
  return response;
}

export function documentDownloadUrl(source: string, name?: string): string {
  const url = documentUrl(source);
  if (!isPortalFile(url)) return url.href;
  if (/^\/(?:api\/)?uploads\//.test(url.pathname)) {
    url.searchParams.set('download', '1');
    if (name) url.searchParams.set('filename', name);
  } else if (name && /^\/api\/(?:admin|answerer)\/(?:documents\/[^/]+\/download|test-series\/submissions\/[^/]+\/download|current-affairs\/articles\/[^/]+\/attachments\/\d+\/download|audit-logs\/export|users\/template)$/.test(url.pathname)) {
    const safeName = Array.from(name.replace(/[\\/]/g, '_').trim())
      .filter(character => character.charCodeAt(0) >= 32).slice(0, 128).join('');
    url.pathname += '/' + encodeURIComponent(safeName && !/^\.+$/.test(safeName) ? safeName : 'document');
    url.searchParams.set('download', '1');
  }
  return url.href;
}

export function downloadDocument(source: string, name?: string) {
  const url = new URL(documentDownloadUrl(source, name));
  if (!['http:', 'https:', 'blob:', 'data:'].includes(url.protocol)) return;
  const link = document.createElement('a');
  link.href = url.href;
  if (!isPortalFile(url)) link.download = name || '';
  document.body.appendChild(link);
  link.click();
  link.remove();
}
