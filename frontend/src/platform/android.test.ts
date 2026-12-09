import { documentContext, examDraftStorage, installSessionTransport, setDocumentIdentity, transferDocument, openAndroidDocument, privacyPolicyUrl } from './android';

afterEach(() => { delete window.ShineAndroid; delete window.SHINE_ANDROID; setDocumentIdentity(null); sessionStorage.clear(); jest.restoreAllMocks(); });

test('session cookies accompany the configured API including raw upload requests, never external requests', async () => {
  const fetchMock = jest.fn().mockResolvedValue({ ok: true });
  sessionStorage.setItem('userId', 'alice');
  sessionStorage.setItem('role', 'answerer');
  sessionStorage.setItem('tenantId', 'A');
  window.fetch = fetchMock;
  installSessionTransport('https://api.shine.test');
  await window.fetch('https://api.shine.test/api/admin/exams/parse-document', { method: 'POST' });
  await window.fetch('https://api.shine.test/uploads/document.pdf');
  await window.fetch('https://other.test/api/data');
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'include' });
  expect(fetchMock.mock.calls[0][1].headers.get('X-Tenant-Id')).toBe('A');
  expect(fetchMock.mock.calls[0][1].headers.get('X-User-Id')).toBe('alice');
  expect(fetchMock.mock.calls[1][1].credentials).toBe('include');
  expect(fetchMock.mock.calls[2][1]).toBeUndefined();
});

test.each(['/api', ''])('the browser can start with a same-origin API base of %p', async (apiBase) => {
  const fetchMock = jest.fn().mockResolvedValue({ ok: true });
  sessionStorage.setItem('tenantId', 'A');
  window.fetch = fetchMock;
  installSessionTransport(apiBase);

  await window.fetch('/api/public/security/config');
  await window.fetch('/api/auth/session');
  await window.fetch('https://other.test/api/auth/session');

  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(fetchMock.mock.calls[0][0]).toBe('/api/public/security/config');
  expect(fetchMock.mock.calls[0][1].headers.get('X-Tenant-Id')).toBe('A');
  expect(fetchMock.mock.calls[1][1].credentials).toBe('include');
  expect(fetchMock.mock.calls[2][1]).toBeUndefined();
});

test('Android checkpoints use the encrypted native store and report persistence failures', () => {
  const bridge = {
    setSensitive: jest.fn(), saveDownload: jest.fn(), getDraft: jest.fn().mockReturnValue('{"answers":[]}'),
    putDraft: jest.fn().mockReturnValue(true), removeDraft: jest.fn(),
  };
  window.ShineAndroid = bridge;
  const key = 'shine_exam_progress_tenant_exam_user';
  examDraftStorage.setItem(key, '{"answers":[]}');
  expect(bridge.putDraft).toHaveBeenCalledWith(key, '{"answers":[]}');
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(examDraftStorage.getItem(key)).toBe('{"answers":[]}');
  examDraftStorage.removeItem(key);
  expect(bridge.removeDraft).toHaveBeenCalledWith(key);
  bridge.putDraft.mockReturnValue(false);
  expect(() => examDraftStorage.setItem(key, '{}')).toThrow('Unable to persist');
});

test('ordinary web checkpoints retain the existing session-storage behavior', () => {
  examDraftStorage.setItem('shine_exam_progress_default_exam_user', '{}');
  expect(examDraftStorage.getItem('shine_exam_progress_default_exam_user')).toBe('{}');
  examDraftStorage.removeItem('shine_exam_progress_default_exam_user');
  expect(examDraftStorage.getItem('shine_exam_progress_default_exam_user')).toBeNull();
});

function documentBridge() {
  return { setSensitive: jest.fn(), saveDownload: jest.fn(), getDraft: jest.fn(), putDraft: jest.fn(), removeDraft: jest.fn(),
    beginTransfer: jest.fn().mockReturnValue('transfer'), appendTransfer: jest.fn().mockReturnValue(true),
    finishTransfer: jest.fn().mockReturnValue(true), cancelTransfer: jest.fn(), openDocument: jest.fn() };
}

test('large exports use bounded chunks and include tenant branding without credentials', async () => {
  const bridge = documentBridge(); window.ShineAndroid = bridge;
  setDocumentIdentity({ organization: 'Synthetic Academy', name: 'Synthetic Student', userId: 'alice', expiresAt: '' });
  const bytes = new Uint8Array(600000); bytes.fill(65);
  await transferDocument(new Blob([bytes], { type: 'application/pdf' }), 'sheet.pdf', true);
  expect(bridge.beginTransfer.mock.calls[0]).toEqual(['sheet.pdf', 'application/pdf', true, expect.stringContaining('Synthetic Academy')]);
  expect(bridge.appendTransfer).toHaveBeenCalledTimes(4);
  expect(bridge.appendTransfer.mock.calls.every(([, encoded]) => encoded.length <= 262144)).toBe(true);
  expect(bridge.finishTransfer).toHaveBeenCalledWith('transfer');
  expect(bridge.cancelTransfer).not.toHaveBeenCalled();
});

test('document previews ignore browser storage identity and clear verified identity on logout', () => {
  sessionStorage.setItem('tenant_info', JSON.stringify({ brandTitle: 'Forged tenant' }));
  sessionStorage.setItem('userId', 'forged-student');
  expect(documentContext()).toBe('{}');
  setDocumentIdentity({ organization: 'Verified tenant', name: 'Verified student', userId: 'student', expiresAt: '' });
  expect(JSON.parse(documentContext())).toMatchObject({ organization: 'Verified tenant', userId: 'student' });
  setDocumentIdentity(null);
  expect(documentContext()).toBe('{}');
});

test('failed chunks cancel the private transfer and never finalize a partial PDF', async () => {
  const bridge = documentBridge(); bridge.appendTransfer.mockReturnValue(false); window.ShineAndroid = bridge;
  await expect(transferDocument(new Blob(['%PDF-test']), 'bad.pdf', true)).rejects.toThrow('interrupted');
  expect(bridge.cancelTransfer).toHaveBeenCalledWith('transfer');
  expect(bridge.finishTransfer).not.toHaveBeenCalled();
});

test('native preview only requests own-origin API documents and strips PDF viewer fragments', async () => {
  const bridge = documentBridge(); window.ShineAndroid = bridge;
  window.SHINE_ANDROID = { apiBaseUrl: 'https://api.shine.test' };
  await openAndroidDocument('https://api.shine.test/api/documents/one/view#toolbar=0');
  expect(bridge.openDocument).toHaveBeenCalledWith('https://api.shine.test/api/documents/one/view', expect.any(String));
  await expect(openAndroidDocument('https://untrusted.test/private.pdf')).rejects.toThrow('portal');
  expect(bridge.openDocument).toHaveBeenCalledTimes(1);
});

test('privacy links require an HTTPS configuration outside the Victory portal', () => {
  window.SHINE_ANDROID = { apiBaseUrl: 'https://api.shine.test' };
  expect(privacyPolicyUrl()).toBe('');
  window.SHINE_ANDROID.privacyPolicyUrl = 'http://unsafe.test/policy';
  expect(privacyPolicyUrl()).toBe('');
  window.SHINE_ANDROID.privacyPolicyUrl = 'https://policy.shine.test/privacy';
  expect(privacyPolicyUrl()).toBe('https://policy.shine.test/privacy');
  window.SHINE_ANDROID.privacyPolicyUrl = 'https://user:password@policy.shine.test/privacy';
  expect(privacyPolicyUrl()).toBe('');
});

test('the hosted Victory portal has a default privacy policy URL', () => {
  expect(privacyPolicyUrl('https://skillscanjobs.site')).toBe('https://skillscanjobs.site/privacy');
  expect(privacyPolicyUrl('https://other.skillscanjobs.site')).toBe('');
});
