import test from 'node:test';
import assert from 'node:assert/strict';
import { validateChangePasswordInput, validateProfileInput, validateRestaurantName } from '../src/utils/validation.js';

test('account settings validate profile and restaurant names', () => {
  assert.deepEqual(validateProfileInput({ fullName: '  Asha Rao  ' }), { fullName: 'Asha Rao' });
  assert.equal(validateRestaurantName({ name: '  Cafe Astra  ' }), 'Cafe Astra');
  assert.throws(() => validateRestaurantName({ name: ' ' }), { statusCode: 400 });
});

test('password changes require the current password and a distinct strong new password', () => {
  assert.deepEqual(validateChangePasswordInput({ currentPassword: 'old-password', newPassword: 'new-password' }), { currentPassword: 'old-password', newPassword: 'new-password' });
  assert.throws(() => validateChangePasswordInput({ currentPassword: 'same-password', newPassword: 'same-password' }), { statusCode: 400 });
  assert.throws(() => validateChangePasswordInput({ currentPassword: '', newPassword: 'new-password' }), { statusCode: 400 });
});
