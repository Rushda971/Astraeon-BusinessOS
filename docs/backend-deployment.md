# Backend deployment

The API is an Express service in `server/`. Local development and hosted deployments use PostgreSQL, with the schema and baseline migration in `server/prisma/postgres/`.

## Render API and PostgreSQL

The repository's `render.yaml` blueprint creates the API service and PostgreSQL database, links their connection strings, generates `JWT_SECRET`, and applies migrations during the API build. It uses the `starter` API plan and `basic-256mb` database plan; review Render's current pricing before syncing because these resources can incur charges.

1. In Render, connect this GitHub repository and create a Blueprint from it. Review the resources and billing, then sync the blueprint.
2. Wait for the API deployment to finish. Its `/health/ready` health check verifies both the service and its database. The first deployment applies the committed PostgreSQL baseline migration to the new database.
3. In the GitHub repository, open **Settings → Secrets and variables → Actions → Variables** and set `VITE_API_BASE_URL` to the API's HTTPS origin, for example `https://astraeon-api.onrender.com` (no trailing slash or `/api`).
4. Run **Actions → Deploy website to GitHub Pages → Run workflow**, or push to `main`. The Pages workflow now fails with an explicit message if that variable is missing or is not an HTTPS origin.

The database connection strings are managed by the Render blueprint. Keep the generated `JWT_SECRET` private. The PostgreSQL baseline is intended for a fresh database; do not use it to overwrite an existing SQLite database. Moving existing SQLite records requires a separate data export/import.

Email verification and password recovery require a mail provider. Set `RESEND_API_KEY` and a verified `MAIL_FROM`, or configure all `SMTP_*` variables and `MAIL_FROM` in the Render service environment. Without a working email provider, registration verification and password recovery cannot deliver codes.

## GitHub Pages frontend

The frontend is deployed separately by `.github/workflows/deploy-pages.yml`. GitHub Pages hosts static files only; it cannot run the API or database. Set the repository Actions variable `VITE_API_BASE_URL` only after the API is deployed. It must contain the HTTPS origin without a path, `/api`, or trailing slash. The workflow validates this before building, preventing a frontend with broken API requests from being published.

The API's blueprint sets `CORS_ORIGIN` to `https://rushda971.github.io`, the frontend's origin without the repository path. If using a different frontend domain, update that value in `render.yaml` and redeploy the API.

## Local database and data

The committed PostgreSQL baseline is intended for a fresh database. Do not use it to overwrite an existing SQLite database. Moving existing SQLite records requires a separate data export/import.

Never commit database URLs, API keys, or JWT secrets. Review provider pricing, limits, and backup options before entering real business records.
