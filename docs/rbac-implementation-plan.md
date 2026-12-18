# RBAC Implementation Plan

## Existing architecture
- Authentication: Express + JWT session ID; every protected request reloads the account and role from PostgreSQL.
- Tenant boundaries: Prisma query extension scopes tenant-owned records by the authenticated user's `restaurantId`.
- User roles: fixed Prisma enum currently `OWNER`, `MANAGER`, `STAFF`.
- Current modules: Dashboard (frontend aggregation), Employees, Inventory, Menu, Orders, Sales/POS, Customers, Reports, Inventory Setup. No user-management or audit-log API exists yet. No dedicated Kitchen, settings, refunds, or schedule modules exist.

## Role matrix for implemented modules
`R` = read; `W` = write; `S` = sensitive action; `—` = no access.

| Module/action | OWNER | MANAGER | HEAD_CHEF | CHEF | CASHIER | INVENTORY_MANAGER | ACCOUNTANT | Legacy STAFF |
|---|---|---|---|---|---|---|---|---|
| Dashboard | R | R | R kitchen/order view | R kitchen/order view | R POS view | R inventory view | R financial view | R limited |
| Employees | R/W/S salary | R/W (salary redacted) | — | — | — | — | — | — |
| Inventory read | R | R | R | R | POS stock/catalog only | R | — | R |
| Inventory master data | W | W | — | — | — | W | — | — |
| Stock movement | W | W | request unsupported | — | — | W | — | — |
| Stock adjustment | W | W | — | — | — | W | — | — |
| Menu | R/W | R/W | R + availability | R | R | R | — | R |
| Orders read | R | R | R | R | R | — | — | R |
| Orders create/edit | W | W | — | — | W | — | — | — |
| Preparation status | W | W | W | limited (PROCESSING/READY) | — | — | — | — |
| Cancel order | W | W | — | — | — | — | — | — |
| Sales/POS | R/W/S | R/W/S | — | — | R/W (no void/refund) | — | R | — |
| Reports | all | operational | — | — | own POS activity | inventory only | sales only | — |
| User & role management | W/S | — | — | — | — | — | — | — |
| Audit log | R | operational events (no employee/auth/user changes) | — | — | — | — | — | — |

`STAFF` is retained for existing accounts with the least-privileged read-only access needed to avoid silently promoting existing accounts. Owner-only salary access avoids accidental disclosure; Manager can perform employee operations with sensitive fields redacted.

## Data migration plan (additive only)
1. Add role enum values `HEAD_CHEF`, `CHEF`, `CASHIER`, `INVENTORY_MANAGER`, and `ACCOUNTANT`; keep `OWNER`, `MANAGER`, and `STAFF` unchanged.
2. Add a restaurant-scoped `AuditEvent` table with no update/delete API; keep actor optional for system events. Known-account failed logins are recorded without passwords or tokens.
3. Do not rewrite or promote any existing user roles or records. New signups remain the owner of their own new restaurant as today.
4. Apply the committed PostgreSQL migration using the project's existing `prisma:migrate` workflow after backup/review; do not recreate the database.

## Implementation sequence
1. Add centralized permission map and authorization middleware; protect every existing endpoint by action.
2. Add safe employee field redaction and strict kitchen/cashier action restrictions.
3. Add owner-only user administration and audit-log endpoints, last-owner/self-protection, and audit event writes.
4. Add permission-aware frontend route guards, role-appropriate redirects, sidebar items, and user-management screen.
5. Add role/middleware tests, run available backend/frontend tests, validate the PostgreSQL schema, generate Prisma client, and run the production build. The sandbox blocks local test-server sockets and the configured Neon endpoint, so database-backed integration tests require an accessible test database.

## Explicit limitations
Kitchen screens, employee schedules, restaurant settings, refunds/receipt printing, and permission customization do not exist in this repository. RBAC will secure existing orders/menu/inventory flows and will not invent those modules.


## Permission boundaries
- `reports:sales:read` and `reports:inventory:read` are separate. Accountants receive the sales report only; Inventory Managers receive stock reports only.
- Cashiers can use inventory item/stock reads required by POS. Supplier contacts and stock adjustment/movement history require inventory-specific permissions. Cashier sale history and totals are limited to their own recorded transactions.
- Kitchen responses omit customer email, sale links, prices, discounts, and totals. Kitchen status updates accept only the allowed workflow status field.
- Existing `STAFF` accounts remain read-only. The role comes from the active database session on every API request; any role claim in a JWT is ignored.
- Owner-only salary details and non-owner personal employee fields are removed server-side.
- Role changes and owner account deactivation use serializable transactions and preserve at least one active Owner.
