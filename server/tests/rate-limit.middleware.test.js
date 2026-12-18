import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRateLimiter, createRateLimiter } from '../src/middleware/rate-limit.middleware.js';

test('ordinary API burst traffic is allowed under a high, fast in-memory ceiling', () => {
  const limit = createMemoryRateLimiter({ windowMs: 60_000, maxRequests: 20, clock: () => 100_000 });
  let errors = 0;
  let remaining;
  for (let i = 0; i < 5; i += 1) {
    limit({ ip: '127.0.0.1', baseUrl: '/api', path: `/items/${i}` }, { set: (key, value) => { if (key === 'RateLimit-Remaining') remaining = value; } }, (error) => { if (error) errors += 1; });
  }
  assert.equal(errors, 0);
  assert.equal(remaining, '15');
});

test('in-memory API limiter blocks only after the configured limit and resets with its window', () => {
  let now = 100_000;
  const limit = createMemoryRateLimiter({ windowMs: 60_000, maxRequests: 2, clock: () => now });
  const errors = [];
  const response = { set() {} };
  for (let i = 0; i < 3; i += 1) limit({ ip: '127.0.0.1', baseUrl: '/api' }, response, (error) => errors.push(error));
  assert.equal(errors.filter(Boolean).length, 1);
  assert.equal(errors.find(Boolean).statusCode, 429);
  now = 160_000;
  let error;
  limit({ ip: '127.0.0.1', baseUrl: '/api' }, response, (result) => { error = result; });
  assert.equal(error, undefined);
});

test('shared limiter permits up to the configured request count', async () => {
  let count = 0;
  const store = { apiRateLimitBucket: {
    deleteMany: async () => ({}),
    upsert: async () => ({ requestCount: ++count }),
  } };
  const limit = createRateLimiter({ windowMs: 60_000, maxRequests: 2, store, clock: () => 100_000 });
  const errors = [];
  for (let i = 0; i < 3; i += 1) await limit({ ip: '127.0.0.1', baseUrl: '/api' }, {}, (error) => errors.push(error));
  assert.equal(errors.filter(Boolean).length, 1);
  assert.equal(errors.find(Boolean).statusCode, 429);
});

test('shared limiter fails closed if the store is unavailable', async () => {
  const store = { apiRateLimitBucket: { deleteMany: async () => { throw new Error('offline'); } } };
  const limit = createRateLimiter({ windowMs: 60_000, maxRequests: 2, store, clock: () => 100_000 });
  let error;
  await limit({ ip: '127.0.0.1', baseUrl: '/api' }, {}, (result) => { error = result; });
  assert.equal(error.statusCode, 503);
});
