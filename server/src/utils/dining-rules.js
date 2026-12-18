export const ACTIVE_RESERVATION_STATUSES = Object.freeze(['BOOKED', 'CONFIRMED', 'CHECKED_IN', 'SEATED']);
export const RESERVATION_TRANSITIONS = Object.freeze({
  BOOKED: ['CONFIRMED', 'CHECKED_IN', 'SEATED', 'CANCELLED', 'NO_SHOW'],
  CONFIRMED: ['CHECKED_IN', 'SEATED', 'CANCELLED', 'NO_SHOW'],
  CHECKED_IN: ['SEATED', 'CANCELLED', 'NO_SHOW'],
  SEATED: ['COMPLETED', 'CANCELLED'],
  WAITLISTED: ['CHECKED_IN', 'SEATED', 'CANCELLED', 'NO_SHOW'],
});

export const reservationOverlaps = (startAt, durationMinutes, otherStartAt, otherDurationMinutes) => {
  const start = new Date(startAt).getTime();
  const otherStart = new Date(otherStartAt).getTime();
  return start < otherStart + Number(otherDurationMinutes) * 60_000
    && otherStart < start + Number(durationMinutes) * 60_000;
};

export const tableCanSeatParty = (table, partySize) => Boolean(table)
  && ['AVAILABLE', 'RESERVED'].includes(table.status)
  && Number(table.seats) >= Number(partySize);

export const tableStatusAfterReservationClosure = (target, currentStatus, otherActiveReservations) => {
  if (target === 'COMPLETED' || currentStatus === 'SEATED') return 'CLEANING';
  return otherActiveReservations > 0 ? 'RESERVED' : 'AVAILABLE';
};

export const canTransitionReservation = (from, to) => RESERVATION_TRANSITIONS[from]?.includes(to) || false;
