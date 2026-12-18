import test from 'node:test';
import assert from 'node:assert/strict';
import { canTransitionReservation, reservationOverlaps, tableCanSeatParty, tableStatusAfterReservationClosure } from '../src/utils/dining-rules.js';

test('reservation overlap checks allow back-to-back service and reject intersecting service windows', () => {
  const start = new Date('2026-11-05T19:00:00.000Z');
  assert.equal(reservationOverlaps(start, 90, new Date('2026-11-05T20:30:00.000Z'), 60), false);
  assert.equal(reservationOverlaps(start, 90, new Date('2026-11-05T20:00:00.000Z'), 60), true);
  assert.equal(reservationOverlaps(start, 90, new Date('2026-11-05T17:30:00.000Z'), 90), false);
});

test('table seating requires an active table with enough capacity', () => {
  assert.equal(tableCanSeatParty({ status: 'AVAILABLE', seats: 4 }, 4), true);
  assert.equal(tableCanSeatParty({ status: 'RESERVED', seats: 6 }, 4), true);
  for (const status of ['OCCUPIED', 'CLEANING', 'INACTIVE']) assert.equal(tableCanSeatParty({ status, seats: 8 }, 2), false);
  assert.equal(tableCanSeatParty({ status: 'AVAILABLE', seats: 2 }, 3), false);
});

test('reservation status transitions follow booking, seating, and closure rules', () => {
  assert.equal(canTransitionReservation('BOOKED', 'CONFIRMED'), true);
  assert.equal(canTransitionReservation('WAITLISTED', 'SEATED'), true);
  assert.equal(canTransitionReservation('SEATED', 'COMPLETED'), true);
  assert.equal(canTransitionReservation('BOOKED', 'COMPLETED'), false);
  assert.equal(canTransitionReservation('CANCELLED', 'SEATED'), false);
  assert.equal(canTransitionReservation('COMPLETED', 'CANCELLED'), false);
});

test('reservation closure does not free a table assigned to another booking', () => {
  assert.equal(tableStatusAfterReservationClosure('CANCELLED', 'BOOKED', 1), 'RESERVED');
  assert.equal(tableStatusAfterReservationClosure('NO_SHOW', 'CONFIRMED', 0), 'AVAILABLE');
  assert.equal(tableStatusAfterReservationClosure('CANCELLED', 'SEATED', 1), 'CLEANING');
});
