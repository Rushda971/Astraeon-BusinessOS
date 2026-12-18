export function getDashboardNotifications(lowStockItems = [], orders = []) {
  const stockNotifications = lowStockItems.map((item) => {
    const available = Number(item.availableStock ?? item.currentStock);
    return {
      id: `stock-${item.id}`,
      title: available === 0 ? `${item.name} is out of usable stock` : `${item.name} is running low`,
      detail: `${available} usable ${item.unit} · reorder point ${item.minimumStock}`,
      href: '/purchasing',
      tone: available === 0 ? 'critical' : 'warning',
    };
  });
  const orderNotifications = orders
    .filter((order) => ['PENDING', 'PROCESSING'].includes(order.status))
    .slice(0, 5)
    .map((order) => ({
      id: `order-${order.id}`,
      title: `${order.orderNumber} needs attention`,
      detail: `${order.status.toLowerCase()} · ${order.customerName || 'Walk-in customer'}`,
      href: '/orders',
      tone: 'order',
    }));
  return [...stockNotifications, ...orderNotifications];
}
