export function calculateOutstandingAmount(sale, paidAmount) {
  if (sale.status === 'CANCELLED') return 0;
  return Math.max(0, Number(sale.totalAmount) - Number(paidAmount));
}
