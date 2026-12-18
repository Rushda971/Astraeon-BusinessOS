import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import app from '../src/app.js';

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('API root returns a useful liveness response', async () => {
  const response = await fetch(`${baseUrl}/`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).success, true);
  assert.match(response.headers.get('content-security-policy') || '', /default-src 'self'/);
  assert.equal(response.headers.get('x-powered-by'), null);
});

test('API responses are not cached by browsers or intermediary caches', async () => {
  const response = await fetch(`${baseUrl}/api/not-a-route`);
  assert.match(response.headers.get('cache-control') || '', /no-store/);
});

test('readiness endpoint reports database status without leaking connection details', async () => {
  const response = await fetch(`${baseUrl}/health/ready`);
  const payload = await response.json();
  assert.ok([200, 503].includes(response.status));
  assert.equal(payload.checks.database, response.status === 200 ? 'ok' : 'unavailable');
  assert.equal(JSON.stringify(payload).includes('DATABASE_URL'), false);
});

test('unknown API routes use the shared JSON error shape', async () => {
  const response = await fetch(`${baseUrl}/api/not-a-route`);
  const payload = await response.json();
  assert.equal(response.status, 404);
  assert.equal(payload.success, false);
});

test('all operational modules are mounted and reject requests without a session', async (t) => {
  for (const path of [
    '/api/employees',
    '/api/inventory',
    '/api/sales',
    '/api/orders',
    '/api/menu/products',
    '/api/recipes',
    '/api/recipes/inventory-options',
    '/api/food-safety/tasks',
    '/api/customers',
    '/api/reports/sales',
    '/api/reservations',
    '/api/reservations/tables',
    '/api/restaurant',
    '/api/auth/sessions',
  ]) {
    await t.test(path, async () => {
      const response = await fetch(`${baseUrl}${path}`);
      assert.equal(response.status, 401);
      assert.equal((await response.json()).success, false);
    });
  }
});

test('ordinary refresh-sized bursts are not mistaken for abuse', async () => {
  const responses = await Promise.all(Array.from({ length: 8 }, () => fetch(`${baseUrl}/api/auth/profile`)));
  assert.ok(responses.every((response) => response.status === 401));
  assert.ok(responses.every((response) => response.status !== 429));
});
