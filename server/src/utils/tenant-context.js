import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export const currentRestaurantId = () => storage.getStore() || null;
export const runWithRestaurant = (restaurantId, callback) => storage.run(Number(restaurantId), callback);

const restaurantFieldModels = new Set([
  'User', 'Employee', 'InventoryCategory', 'Supplier', 'InventoryItem',
  'Sale', 'Order', 'StockMovement', 'StockAdjustment', 'WasteRecord',
  'MenuCategory', 'MenuProduct', 'RecipeIngredient', 'FoodSafetyTask',
  'FoodSafetyLog', 'AuditEvent', 'InventoryBatch', 'PurchaseOrder', 'Expense', 'DiningTable', 'Reservation', 'CustomerProfile', 'PromotionCampaign',
]);
const restaurantRelationModels = { AuthSession: 'user', OrderItem: 'order', SaleItem: 'sale', PurchaseOrderLine: 'purchaseOrder', Payment: 'sale', CustomerLoyaltyEntry: 'customer' };
const whereOperations = new Set([
  'findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany',
  'count', 'aggregate', 'groupBy', 'update', 'updateMany', 'upsert', 'delete', 'deleteMany',
]);

export function scopePrismaArgs(model, operation, args, restaurantId) {
  if (!restaurantId) return args;
  const relation = restaurantRelationModels[model];
  if (!relation && !restaurantFieldModels.has(model)) return args;
  const condition = relation ? { [relation]: { restaurantId } } : { restaurantId };
  const scoped = { ...args };

  if (whereOperations.has(operation)) {
    scoped.where = relation
      ? { ...(args.where || {}), [relation]: { ...(args.where?.[relation] || {}), restaurantId } }
      : { ...(args.where || {}), ...condition };
  }
  if (operation === 'create' || operation === 'createMany' || operation === 'createManyAndReturn') {
    scoped.data = Array.isArray(args.data)
      ? args.data.map((record) => ({ ...record, ...(relation ? {} : { restaurantId }) }))
      : { ...args.data, ...(relation ? {} : { restaurantId }) };
  }
  if (operation === 'upsert') scoped.create = { ...args.create, ...(relation ? {} : { restaurantId }) };
  if (operation === 'update' || operation === 'updateMany') scoped.data = { ...args.data, ...(relation ? {} : { restaurantId }) };
  return scoped;
}
