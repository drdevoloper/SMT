// HTTP-level access control. These requests are rejected before any database query,
// so they run without MongoDB.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET ||= 'test-secret-only-for-tests';
const { default: app } = await import('../src/app.js');
const { signToken, COOKIE_NAME } = await import('../src/utils/token.js');

let server, base;
before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const staff = signToken({ _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', role: 'staff', name: 'S', username: 's' });
const req = (path, { method = 'GET', cookie } = {}) =>
  fetch(base + path, { method, headers: { ...(cookie ? { Cookie: `${COOKIE_NAME}=${cookie}` } : {}), 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : '{}' });

test('invoice endpoints require login', async () => {
  for (const [m, p] of [['GET', '/api/invoices'], ['POST', '/api/invoices'], ['GET', '/api/invoices/0123456789abcdef01234567/pdf'],
    ['POST', '/api/invoices/0123456789abcdef01234567/issue'], ['POST', '/api/invoices/0123456789abcdef01234567/payments'], ['GET', '/api/settings/company']]) {
    const r = await req(p, { method: m });
    assert.equal(r.status, 401, `${m} ${p}`);
  }
});

test('invoice endpoints are admin-only (staff gets 403)', async () => {
  for (const [m, p] of [['GET', '/api/invoices'], ['POST', '/api/invoices'], ['GET', '/api/invoices/0123456789abcdef01234567'],
    ['PUT', '/api/settings/company'], ['POST', '/api/invoices/0123456789abcdef01234567/payments']]) {
    const r = await req(p, { method: m, cookie: staff });
    assert.equal(r.status, 403, `${m} ${p}`);
  }
});

test('forged / expired tokens are rejected', async () => {
  const r = await req('/api/invoices', { cookie: staff.slice(0, -3) + 'abc' });
  assert.equal(r.status, 401);
});

test('trip and export routes still require login', async () => {
  for (const p of ['/api/trips', '/api/export/trips', '/api/export/party', '/api/export/drivers', '/api/export/service-register', '/api/dashboard']) {
    assert.equal((await req(p)).status, 401, p);
  }
});

test('removed master routes are gone', async () => {
  assert.equal((await req('/api/drivers')).status, 404);
  assert.equal((await req('/api/vehicles')).status, 404);
});

test('security headers are still set', async () => {
  const r = await req('/api/health');
  assert.equal(r.status, 200);
  assert.ok(r.headers.get('x-content-type-options'));
});
