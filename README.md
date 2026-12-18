# Astraeon BusinessOS

A restaurant operations dashboard for managing staff, inventory, menu products, orders, sales, and operational reports. The repository contains a React application and an Express API backed by Prisma and PostgreSQL.

## Features

- Account registration, email OTP verification, login, and password recovery
- Restaurant workspaces with server-enforced data isolation
- Account profile and password settings with revocable sessions
- Dashboard summaries for sales, orders, stock, and employees
- Employee records and role-protected management operations
- Inventory items, categories, suppliers, stock movements, adjustments, and waste records
- Menu categories and products
- Orders and sales workflows backed by inventory records
- Inventory, movement, employee, and date-filtered sales reports with CSV export
- Demo data seeding for local development

## Modules

| Module | Implementation |
| --- | --- |
| Authentication | React forms and Express endpoints with password hashing, revocable JWT sessions, OTP verification, and reset flows |
| Restaurant workspaces | Tenant-scoped business data; each self-registration creates an isolated workspace |
| Employees | Employee records, filtering, summaries, and status updates |
| Inventory | Items, stock actions, categories, suppliers, and movement history |
| Menu | Categories, products, and availability controls |
| Orders and sales | Order lifecycle and sale records connected to inventory |
| Reports and customers | Tenant-filtered customer aggregation and operational/sales reports |

## Tech stack

- React, React Router, Vite, CSS, Recharts, and Framer Motion
- Node.js, Express, Helmet, CORS, and Nodemailer
- Prisma ORM with PostgreSQL
- JWT and bcrypt for authentication

## Architecture

The Vite client runs separately from the Express API during development. Vite proxies `/api` requests to the backend on port 5000. Prisma schema and migrations are in `server/prisma/`. The API can also serve a built client from `client/app/dist` under `/frontend`.

## Project structure

```text
.
├── client/
│   ├── Frontend/          # Earlier static HTML/CSS/JavaScript client
│   └── app/               # Active React/Vite application
├── server/
│   ├── prisma/            # Prisma schema, migrations, and demo seed
│   └── src/               # Express app, routes, controllers, middleware, and services
├── package.json           # Root development command
└── README.md
```

`client/Frontend/` and `server/Backend/` are legacy implementations; the current root development command uses `client/app/` and `server/src/`.

## Prerequisites

- Node.js 20 or newer and npm
- PostgreSQL 14 or newer, available locally or through a hosted provider
- SMTP account settings only if you want email delivery for OTP and password recovery

## Installation

From PowerShell, you can run the setup script from any current directory. It resolves the repository root from its own file path, installs each package folder sequentially, stops immediately on errors, and then applies database migrations and generates the Prisma client:

```powershell
& "D:\Astraeon BusinessOS\setup.ps1"
```

Close any running Astraeon dev servers or VS Code tasks before installing so Windows does not lock `bcrypt.node` or `esbuild.exe`. The setup script checks for Node.js 20+, uses absolute project paths (so running it from `client/app` cannot redirect npm into the wrong folder), and stops at the first failed step instead of continuing into misleading missing-script errors. After it succeeds, run `npm run dev` from the project root. To run setup manually, first use `Set-Location "D:\Astraeon BusinessOS"`; then run the commands below one at a time and only continue after each succeeds:

```powershell
npm ci
npm ci --prefix server
npm ci --prefix client/app
npm run db:migrate
npm run db:generate
npm run dev
```

## Environment setup

Copy `server/.env.example` to `server/.env` and set `DATABASE_URL` and `DIRECT_URL` to your PostgreSQL connection strings. Do not commit `server/.env`. Set `JWT_SECRET` to a long random value before starting the API. SMTP settings must be configured for email delivery; without them, OTP email operations return an unavailable response.

If you create the demo owner account with the seed script, configure `DEMO_SEED_PASSWORD` in `server/.env` with a local value of at least 12 characters. The seed script does not print the password.

## Database setup

From the repository root, apply the PostgreSQL baseline migration and generate the PostgreSQL Prisma client:

```bash
npm run db:migrate
npm run db:generate
```

The existing SQLite records were copied to Neon and remain in the `Legacy workspace`. The local SQLite file was kept as a backup. New PostgreSQL environments should apply all migrations before starting the API; the latest additions create auth-session, shared rate-limit, and restaurant-tenant tables/columns without deleting the migrated records.

To populate local sample records, set `DEMO_SEED_PASSWORD` first and run:

```bash
npm run db:seed
```

The seed is disabled when `NODE_ENV=production`. Use a disposable local database for demo data.

## Run the application

Start both development processes from the repository root:

```bash
npm run dev
```

The frontend is available at `http://localhost:3000`; the API listens at `http://localhost:5000`. Alternatively, run `npm run dev --prefix server` and `npm run dev --prefix client/app` in separate terminals. Build the frontend with `npm run build --prefix client/app`.

## GitHub Pages deployment

The `Deploy website to GitHub Pages` workflow builds the React app from `client/app/` and publishes its `dist/` directory. After the workflow succeeds, the project site is available at `https://rushda971.github.io/Astraeon-BusinessOS/`. The frontend uses hash-based routes so links and refreshes work on static hosting.

GitHub Pages hosts static files only; it does not run this repository's Express API or database. Deploy the API and connect it to hosted PostgreSQL first, then set the repository Actions variable `VITE_API_BASE_URL` to the API's HTTPS origin. The API must allow the Pages site origin through its `CORS_ORIGIN` setting. See [Backend deployment](docs/backend-deployment.md) for the manual steps and environment variables.

## API overview

Routes are mounted under `/api`:

- `/api/auth` — registration, OTP verification/resend, login, profile, password, session management, logout, and password recovery
- `/api/restaurant` — restaurant workspace details; rename restricted to OWNER
- `/api/customers` — full customer aggregation from saved order and sale records
- `/api/reports/sales` — date-filtered sales summary and daily series
- `/api/employees` — employee records, summaries, and status updates
- `/api/inventory` — items, categories, suppliers, stock operations, movements, and summaries
- `/api/menu` — menu categories and products
- `/api/orders` — order creation, listing, status changes, and summaries
- `/api/sales` — sales creation, listing, status changes, and summaries

Protected endpoints require a bearer JWT. See [server/README.md](server/README.md) for the documented authentication and employee endpoints.

## Authentication

Passwords are hashed with bcrypt. Email verification and password recovery use expiring, hashed OTP values delivered through SMTP. Protected API calls use bearer tokens. Configure a strong `JWT_SECRET` for every deployed environment and use HTTPS in production.

## Screenshots

Screenshots are not currently included in the repository. Add reviewed application screenshots here when they are ready for publication.

## Security notes

- Keep `.env` files, real credentials, tokens, and production data out of Git.
- `server/.env.example` contains placeholders only.
- The demo seed is for local development and refuses to run in production.
- Review CORS origins, SMTP configuration, JWT settings, and database backups before deployment.

## Future scope

The codebase includes operational modules for restaurant management. Deployment automation, production hosting configuration, and end-to-end verification are not documented as established features here.

## Author and contributors

Maintainer: [Rushda971](https://github.com/Rushda971). Contributions are welcome through GitHub issues and pull requests.

## License

No license file is currently included. Add a license before granting public reuse rights.
