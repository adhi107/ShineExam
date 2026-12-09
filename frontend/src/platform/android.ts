/** Android supplies configuration before the bundled scripts execute. */
declare global {
  interface Window {
    SHINE_API_ORIGIN?: string;
    SHINE_ANDROID?: { apiBaseUrl: string; privacyPolicyUrl?: string };
    ShineAndroid?: {
      setSensitive: (active: boolean) => void;
      saveDownload: (dataUrl: string, filename: string) => void;
      getDraft: (key: string) => string | null;
      putDraft: (key: string, value: string) => boolean;
      removeDraft: (key: string) => void;
      beginTransfer?: (name: string, mime: string, preview: boolean, context: string) => string | null;
      appendTransfer?: (id: string, encoded: string) => boolean;
      finishTransfer?: (id: string) => boolean;
      cancelTransfer?: (id: string) => void;
      openDocument?: (url: string, context: string) => void;
    };
  }
}

export const examDraftStorage = {
  getItem(key: string) { return window.ShineAndroid ? window.ShineAndroid.getDraft(key) : sessionStorage.getItem(key); },
  setItem(key: string, value: string) {
    if (window.ShineAndroid) {
      if (!window.ShineAndroid.putDraft(key, value)) throw new Error('Unable to persist assessment progress');
    } else sessionStorage.setItem(key, value);
  },
  removeItem(key: string) { if (window.ShineAndroid) window.ShineAndroid.removeDraft(key); else sessionStorage.removeItem(key); },
};

// Raw fetch calls in existing upload/parser/report modules need the same
// HttpOnly session as the central API service. Never send credentials elsewhere.
export function installSessionTransport(apiBase: string) {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.href);
    const apiOrigin = new URL(apiBase, window.location.href).origin;
    const isApi = url.origin === apiOrigin && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/'));
    if (!isApi) return originalFetch(input, init);
    const headers = new Headers(init?.headers || (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined));
    const context: Record<string, string | null> = {
      'X-User-Id': sessionStorage.getItem('userId'),
      'X-User-Role': sessionStorage.getItem('role'),
      'X-Tenant-Id': sessionStorage.getItem('activeTenantId') || sessionStorage.getItem('tenantId'),
    };
    Object.entries(context).forEach(([key, value]) => { if (value && !headers.has(key)) headers.set(key, value); });
    return originalFetch(input, { ...init, headers, credentials: 'include' });
  };
}

let documentIdentity: { organization: string; name: string; userId: string; expiresAt: string } | null = null;

export function setDocumentIdentity(identity: typeof documentIdentity) {
  documentIdentity = identity;
}

export function documentContext() {
  return JSON.stringify(documentIdentity || {});
}

export function isAndroidPortal() {
  return Boolean(window.ShineAndroid) || navigator.userAgent.includes('VictoryPortalAndroid');
}

export async function transferDocument(blob: Blob, name: string, preview = false) {
  const bridge = window.ShineAndroid;
  if (!bridge?.beginTransfer || !bridge.appendTransfer || !bridge.finishTransfer) throw new Error('Update the Android app to open this document');
  if (blob.size > 128 * 1024 * 1024) throw new Error('Document exceeds the 128 MB preview limit');
  const id = bridge.beginTransfer(name, blob.type || 'application/octet-stream', preview, documentContext());
  if (!id) throw new Error('Another document is opening. Please try again');
  try {
    for (let offset = 0; offset < blob.size; offset += 192 * 1024) {
      const encoded = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(new Error('Unable to read document'));
        reader.readAsDataURL(blob.slice(offset, offset + 192 * 1024));
      });
      if (!bridge.appendTransfer(id, encoded)) throw new Error('Document transfer interrupted');
    }
    if (!bridge.finishTransfer(id)) throw new Error('Unable to open document');
  } catch (error) { bridge.cancelTransfer?.(id); throw error; }
}

export async function openAndroidDocument(source: string, name = 'Document', preview = true) {
  const url = new URL(source, window.location.href); url.hash = '';
  if (url.protocol === 'blob:' || url.protocol === 'data:') {
    const response = await fetch(url.href);
    if (!response.ok) throw new Error('Unable to read document');
    const blob = await response.blob();
    const pdf = blob.type ? blob.type.split(';')[0] === 'application/pdf' : name.toLowerCase().endsWith('.pdf');
    await transferDocument(blob, name, preview && pdf);
  } else if (url.origin === new URL(window.SHINE_ANDROID?.apiBaseUrl || window.location.origin).origin && /^\/(api|uploads)\//.test(url.pathname)) {
    if (!preview) {
      const response = await fetch(url.href);
      if (!response.ok) throw new Error('Download rejected. Check your session');
      await transferDocument(await response.blob(), name, false);
    } else {
      if (!window.ShineAndroid?.openDocument) throw new Error('Update the Android app to preview documents');
      window.ShineAndroid.openDocument(url.href, documentContext());
    }
  } else throw new Error('This document must be opened from the portal');
}

const VICTORY_PORTAL_ORIGIN = 'https://skillscanjobs.site';
export const VICTORY_PRIVACY_URL = `${VICTORY_PORTAL_ORIGIN}/privacy`;

export function privacyPolicyUrl(origin = window.location.origin) {
  const configured = window.SHINE_ANDROID?.privacyPolicyUrl || process.env.REACT_APP_PRIVACY_POLICY_URL
    || (origin === VICTORY_PORTAL_ORIGIN ? VICTORY_PRIVACY_URL : '');
  try {
    const url = new URL(configured);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

export function installAndroidIntegration() {
  if (!window.ShineAndroid) return;
  document.documentElement.classList.add('shine-android');
  const handleLink = (link: HTMLAnchorElement) => {
    const temporary = /^(blob:|data:)/.test(link.href);
    const download = link.hasAttribute('download');
    if (!temporary && !download) return false;
    void openAndroidDocument(link.href, link.download || 'Document', !download).catch(error => window.alert(error.message));
    return true;
  };
  // Programmatically clicked export anchors are often detached from document.
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (!handleLink(this)) click.call(this); };
  document.addEventListener('click', event => {
    const link = (event.target as Element)?.closest?.('a') as HTMLAnchorElement | null;
    if (link && handleLink(link)) event.preventDefault();
  }, true);
  window.open = (source?: string | URL) => {
    if (!source) return null;
    const url = new URL(String(source), window.location.href);
    if (/^(blob:|data:)/.test(url.protocol) || (url.origin === window.location.origin && /^\/(api|uploads)\//.test(url.pathname))) {
      void openAndroidDocument(url.href).catch(error => window.alert(error.message));
    } else window.location.assign(url.href);
    return null;
  };
}
