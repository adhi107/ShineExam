const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../portal-android/app/src/main/assets/login-connection.js'), 'utf8');
function setup(fetch) {
  let expired; let cleared = false;
  const window = { fetch, location: { href: 'https://portal.test/login', origin: 'https://portal.test' } };
  const context = { window, URL, AbortController, TypeError, Error, Promise,
    setTimeout: (callback, ms) => { assert.equal(ms, 12000); expired = callback; return 1; },
    clearTimeout: () => { cleared = true; } };
  vm.runInNewContext(source, context);
  return { window, expire: () => expired(), cleared: () => cleared, reinstall: () => vm.runInNewContext(source, context) };
}
test('login keeps body/headers, returns the server response, clears deadline and installs once', async () => {
  let calls = 0;
  const response = { status: 200 };
  const s = setup(async (input, init) => { calls++; assert.equal(init.body, 'payload'); assert.equal(init.method, 'POST'); return response; });
  s.reinstall();
  assert.equal(await s.window.fetch('/api/auth/login', { method: 'POST', body: 'payload' }), response);
  assert.equal(calls, 1); assert.ok(s.cleared());
});
test('unreachable login reports a connection problem', async () => {
  const s = setup(async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(s.window.fetch('/api/auth/login'), /Unable to reach SHINE/);
  assert.ok(s.cleared());
});
test('hanging login aborts at deadline without retrying credentials', async () => {
  let calls = 0, signal;
  const s = setup((input, init) => { calls++; signal = init.signal; return new Promise(() => {}); });
  const pending = s.window.fetch('/api/auth/login'); s.expire();
  await assert.rejects(pending, /12 seconds/);
  assert.equal(signal.aborted, true); assert.equal(calls, 1);
});
test('uploads, exams and other origins retain existing request behavior', async () => {
  const init = { method: 'POST', body: 'file' };
  const s = setup(async (input, options) => { assert.equal(options, init); return 'unchanged'; });
  assert.equal(await s.window.fetch('/api/admin/upload', init), 'unchanged');
  assert.equal(await s.window.fetch('https://other.test/api/auth/login', init), 'unchanged');
  assert.equal(s.cleared(), false);
});
test('existing HTTP login errors pass through for the portal to display', async () => {
  const response = { status: 401, ok: false };
  const s = setup(async () => response);
  assert.equal(await s.window.fetch('/api/auth/login'), response);
});
