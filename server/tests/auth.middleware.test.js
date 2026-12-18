import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'test-only-secret-with-at-least-32-chars';

const { createAuthenticate } = await import('../src/middleware/auth.middleware.js');
const { generateToken } = await import('../src/utils/jwt.js');
const { currentRestaurantId } = await import('../src/utils/tenant-context.js');
const { permissionsForRole } = await import('../src/utils/permissions.js');

const runAuth = async (request, findSession) => {
  let result;
  await createAuthenticate(findSession)(request, {}, (error) => { result = { error, restaurantId: currentRestaurantId() }; });
  return result;
};

test('protected routes reject a request without a session', async () => {
  const { error } = await runAuth({ headers: {} });
  assert.equal(error.statusCode, 401);
});

test('protected routes accept a valid session cookie', async () => {
  const token = generateToken({ id: 7, email: 'staff@example.test', role: 'OWNER' });
  const request = { headers: { cookie: `astraeon_session=${token}` } };
  const { error, restaurantId } = await runAuth(request, async (tokenId) => ({ tokenId, userId: 7, revokedAt: null, expiresAt: new Date(Date.now() + 60_000), user: { id: 7, restaurantId: 3, email: 'staff@example.test', role: 'STAFF', status: 'ACTIVE' } }));
  assert.equal(error, undefined);
  assert.deepEqual(request.user, { id: 7, email: 'staff@example.test', role: 'STAFF', restaurantId: 3, permissions: permissionsForRole('STAFF') });
  assert.equal(request.user.restaurantId, 3);
  assert.equal(restaurantId, 3);
  assert.ok(request.authSessionId);
});

test('deactivated accounts cannot use an otherwise valid session', async () => {
  const token = generateToken({ id: 7, email: 'staff@example.test', role: 'OWNER' });
  const { error } = await runAuth({ headers: { authorization: `Bearer ${token}` } }, async (tokenId) => ({ tokenId, userId: 7, revokedAt: null, expiresAt: new Date(Date.now() + 60_000), user: { id: 7, restaurantId: 3, email: 'staff@example.test', role: 'STAFF', status: 'INACTIVE' } }));
  assert.equal(error.statusCode, 401);
});

test('revoked sessions are rejected', async () => {
  const token = generateToken({ id: 7, email: 'staff@example.test', role: 'STAFF' });
  const { error } = await runAuth({ headers: { authorization: `Bearer ${token}` } }, async (tokenId) => ({ tokenId, userId: 7, revokedAt: new Date(), expiresAt: new Date(Date.now() + 60_000), user: { id: 7, restaurantId: 3, email: 'staff@example.test', role: 'STAFF', status: 'ACTIVE' } }));
  assert.equal(error.statusCode, 401);
});
