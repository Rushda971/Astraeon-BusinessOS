const managerTransitions = { CONFIRMED: 'PROCESSING', PROCESSING: 'READY', READY: 'COMPLETED' };

export function nextOrderStatus(status, role, permissions = []) {
  if (status === 'PENDING') return permissions.includes('orders:confirm') ? 'CONFIRMED' : undefined;
  return ['OWNER', 'MANAGER'].includes(role) ? managerTransitions[status] : undefined;
}
