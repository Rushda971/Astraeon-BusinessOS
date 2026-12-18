# Exam and production readiness

Last checked: 22 October 2026

## Verified

- [x] The app uses PostgreSQL through the generated PostgreSQL Prisma client.
- [x] A read-only query reached PostgreSQL successfully; the migration status reported the database schema is up to date.
- [x] Existing walkthrough data is present: 18 employees, 17 inventory items, 16 menu products, 27 orders, and 14 sales.
- [x] API liveness and readiness endpoints are available. Readiness returns `503` if PostgreSQL is unavailable and never returns connection details.
- [x] Backend tests cover inventory rules, authentication, API health/error responses, and protected module routes.
- [x] Dashboard notifications are derived from real low-stock items and pending/processing orders. Read state persists in the browser.
- [x] Dark theme includes auth screens, chart labels/tooltips, and higher-contrast chart series; the saved theme is applied before the first page renders.
- [x] Page routes are split into smaller chunks; motion honors the visitor’s reduced-motion preference.
- [x] Sidebar navigation no longer lists Analytics as a duplicate link to Overview.

## Run before presenting

1. From the repository root, run `npm run check` for backend/frontend tests, PostgreSQL schema validation, and a production build.
2. Start local development with `npm run dev`. Sign in with the configured demo-manager account; the demo password is intentionally kept out of this document.
3. Visit Overview, Sales, Orders, Inventory, Menu, Employees, Customers, and Reports. Confirm the sample records appear, then create one disposable order and verify its status and inventory effect.
4. In Overview, open Notifications. Confirm stock/order alerts navigate to their modules, “Mark all read” clears the badge, and Escape/outside click closes the panel.
5. Switch through Burgundy & cream, Tomato & green, and Dark mode on each module. Check chart axes, tooltip text, tables, forms, and dialogs for readable contrast.
6. Check the app at 360 px, 768 px, 1024 px, and desktop width. Confirm navigation, KPI rows, filters, charts, dialogs, and tables fit without page-level horizontal scrolling.
7. Use a test mailbox for signup verification and password recovery. Confirm delivery before presenting the email flows; the SMTP connection is configured but was not used to send a message during this check.

## Still needs a live/manual check

- [ ] Complete the browser-based create/edit/status flows for every module using the examiner/demo account.
- [ ] The previously shared `astraeon-business-os.vercel.app` currently returns HTTP 404 at both `/` and `/api/auth/profile`. This repository currently has a GitHub Pages frontend workflow and a separately hosted Express API plan; it has no Vercel deployment config. Publish the frontend to the intended host and set its API origin plus the API's CORS origin before using a global exam link.
- [ ] Verify the hosted API responds at `/health/ready` and the frontend points to that API.
- [ ] Verify SMTP delivery with a disposable mailbox and inspect spam-folder behavior.
- [ ] Complete the visual viewport checks above in the actual browser and device sizes used in the exam.

Do not run the demo seed against a shared database unless you intend to add or update demo records there. The existing database already has walkthrough data.
