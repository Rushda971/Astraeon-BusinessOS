const kitchenRoles = new Set(['HEAD_CHEF', 'CHEF']);

export function serializeOrderResponse(order, role) {
  if (!order) return order;
  const safe = { ...order };
  const restrictedOrderView = kitchenRoles.has(role) || role === 'STAFF';
  if (restrictedOrderView) for (const field of ['customerEmail', 'subtotal', 'discount', 'tax', 'totalAmount', 'sale']) delete safe[field];
  safe.items = (order.items || []).map((line) => {
    const item = { ...line };
    delete item.consumptionSnapshot;
    if (restrictedOrderView) {
      delete item.unitPrice;
      delete item.totalPrice;
    }
    return item;
  });
  return safe;
}
