# Astraeon BusinessOS product audit

Audit date: 23 October 2026

## Verified stack and scope

- Frontend: React 18, React Router 6 with hash routes, Vite, Recharts, and Framer Motion.
- API: Node.js with Express 5, JSON REST routes, Helmet, CORS, and Nodemailer/Resend mail support.
- Data: Prisma 6 with PostgreSQL on Neon. The prior SQLite database was copied into Neon; the local SQLite file remains a backup.
- Authentication: bcrypt password hashes, email OTP verification/recovery, seven-day HS256 JWTs, and server-tracked revocable sessions. “Remember me” selects `localStorage` or `sessionStorage`.
- Implemented screens: login, signup, password recovery, dashboard, employees, inventory, inventory setup, menu/products, orders, sales, reports, and a customer list derived from order/sale history.

The product now isolates restaurant workspaces. It still has no payment processor, attendance/shift system, payroll, or persisted user-preference/settings module.

## Critical before multi-restaurant SaaS use

### 1. No tenant boundary between accounts — addressed

The schema now has a `Restaurant` tenant, and restaurant IDs are added to users and all operational records. A request-scoped Prisma extension filters reads/updates/deletes and stamps creates; order/sale child rows are constrained through their parent. The additive migration created a `Legacy workspace` and backfilled all existing records to it. New registration asks for a restaurant name, creates a separate workspace, and makes its first account OWNER. The migration was applied to Neon, and an integration test verified reads under an unrelated tenant ID return no legacy records. Current globally unique emails/SKUs/names remain globally unique across tenants; changing to tenant-scoped unique constraints is a follow-up compatibility improvement.

### 2. Employee records exposed compensation to every authenticated role — addressed

`OWNER`, `MANAGER`, and `STAFF` all pass the employee read middleware. The employee list and detail endpoints previously returned the full record. API responses now redact email, phone, birth date, address, salary, and emergency contact fields from `STAFF`; write access remains restricted to manager/owner. This preserves the existing role model and adds focused serializer tests.

## High-priority security and reliability

### 3. Logout did not revoke an issued JWT — addressed

The API now persists a UUID-backed session for each login, checks it on authenticated requests, revokes it on logout, and revokes every session after password reset. The additive `auth_sessions` migration was applied to the configured Neon database. Access tokens remain bearer credentials, so a copied token works until revoked or expired; secure HttpOnly cookie migration and session visibility controls remain future work.

### 4. Rate limits were process-local — addressed

Rate-limit counters now use PostgreSQL fixed-window buckets shared by app instances. IP/route/window identifiers are hashed, and buckets older than one day are cleaned opportunistically. The additive `api_rate_limit_buckets` migration was applied to the configured Neon database. This adds a database write to each limited request; for high-volume deployments, a dedicated shared limiter service such as Redis is preferable.

### 5. API failures could look like real dashboard preview metrics — addressed

The dashboard previously ignored per-request `useApi` errors and showed fictional preview figures when records were absent. It now renders an explicit error state on API failure, real zero values and empty states when the database has no records, and no fabricated metrics.

### 6. Finance values and locale are not configurable

Money is stored in Prisma `Float` fields and frontend pages hardcode INR formatting with zero fractional digits. This can produce rounding/display errors and does not support another currency/timezone. Changing database numeric types needs a planned migration and reconciled rounding; do not silently alter historic amounts.

## High-priority product and workflow gaps

### 7. Dashboard affordances overpromised — addressed

The dashboard search now filters application pages and supports `Ctrl K`; the nonfunctional export control now links to Reports; “Team on shift” is now “Active employees”; and the profile badge uses the authenticated user's role.

### 8. Login remember-me preference was not applied — addressed

Login stores the JWT in `localStorage` when “Remember me” is checked and in `sessionStorage` otherwise. Logout and unauthorized responses clear both locations. Server-side revocation is addressed under finding 3.

### 9. Reports are partly improved; several reports remain snapshots

The report library now includes a tenant-filtered sales report with validated UTC date ranges up to 367 calendar dates and CSV export. Inventory and employee reports still fetch a maximum of 100 records, stock movements are not paginated in the report, and there is no PDF export. Those datasets may omit older records.

### 10. Customer directory is derived, with full-data aggregation

There is no persistent customer model; the directory now aggregates all order and sale history on the server and scopes the query to the authenticated restaurant. It remains a derived view and matches records by normalized email, or by name when email is absent; records with inconsistent identity details can still appear as separate customers.

### 11. Account and restaurant settings are partly implemented

The app now supports profile-name changes, current-password checks and password changes, active-session listing/revocation, and OWNER-only restaurant-name updates. Currency, timezone, tax configuration, logo/contact details, and notification preferences remain absent. The recovery flow still advances past the OTP screen before the server verifies the code; verification only happens when the new password is submitted. Bearer tokens remain in browser storage, which has more XSS exposure than HttpOnly cookies.

### 12. No real payment confirmation exists

Sales store a manually selected payment status. There is no payment gateway or server-side payment confirmation; the UI must continue to describe this as payment tracking, not processing.

## Existing strengths verified

- Server routes authenticate operational requests and apply role checks to writes.
- Employee inputs and many inventory/order/sales fields have server-side validation.
- Passwords use bcrypt; login errors are generic; OTPs expire and are stored hashed.
- Inventory, order completion, and sale creation use database transactions and write stock movement history.
- Central error handling avoids returning stack traces to API clients; health readiness does not expose database URLs.
- Dark, burgundy, and tomato appearance options exist; recent changes now give each an explicit theme palette and common responsive styling.

## Implementation order

1. Fix verified misleading/error states, employee privacy, dashboard controls, and session persistence/revocation (implemented).
2. Add account profile/password flows and session management UI; consider HttpOnly cookie transport.
3. Make dashboard, customer, and report data complete and clearly bounded; add real exports only after calculations are defined.
4. Add restaurant identity settings and plan currency/tax behavior with explicit business rules; adopt tenant-scoped unique constraints in a compatibility migration.
5. Complete responsive and accessibility review across supported viewport sizes, then perform broader authorization and data-integrity testing.

## Verification limits

This audit is based on the repository implementation and current Prisma schema. No external penetration test, provider configuration review, or production load test has been performed. This audit does not claim legal compliance or payment integration.
