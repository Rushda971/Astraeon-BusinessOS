# Security layers

The ERP uses defense in depth: each layer limits a different kind of failure. The first twelve controls below are enforced by the application or its existing data access patterns. A secure deployment still needs the deployment controls in the final section.

1. **Transport and origin policy.** Production CORS requires explicit HTTPS frontend origins; configure HTTPS at the hosting platform and keep `CORS_ORIGIN` to the exact site origin.
2. **Browser security headers.** Helmet sets a Content Security Policy, blocks framing and plugins, and enables HSTS in production.
3. **Cross-origin request control.** The API only grants credentialed cross-origin access to configured origins.
4. **Small request bodies.** JSON input is capped at 10 KB to limit oversized payloads.
5. **Request throttling.** Normal API traffic uses a fast in-memory ceiling of 900 requests per IP per 15 minutes. Login, registration, and OTP/reset attempts keep a stricter database-backed limit of 10 per endpoint per IP per 15 minutes. Enable `TRUST_PROXY=1` only behind one trusted reverse proxy so client IP throttling uses the forwarded client address. For multiple API instances, enforce the broad API limit at the hosting edge.
6. **Password storage.** Passwords use bcrypt with 12 salt rounds. Password reset and change revoke other active sessions.
7. **Signed, expiring sessions.** JWTs use HS256, a unique session ID, and a server-side session record that can be revoked. Startup rejects missing or shorter-than-32-character secrets.
8. **Least-privilege roles.** Route middleware checks role permissions before sensitive actions; employee and cashier input policies also prevent privilege or payment-field escalation.
9. **Workspace isolation.** Prisma applies the active restaurant scope to business reads and writes, including child rows through their parent records.
10. **Input validation and safe queries.** Request handlers validate types, ranges, IDs, state transitions, and dates; Prisma parameterizes database queries.
11. **Private responses and errors.** API responses are marked `no-store`; shared errors do not return stack traces or database connection details to clients.
12. **Audit trail.** Security and business actions record audit events for review.

## Deployment controls still required

- Use a strong, unique production `JWT_SECRET`; store it only in the hosting provider's secret manager and rotate it after exposure.
- Require HTTPS at the host or reverse proxy, restrict database network access, enable the provider's encryption-at-rest and backups, and keep production dependencies patched.
- Configure a security alerting/backup review process. This project does not currently provide MFA, a WAF, or external security monitoring; those require separate product or hosting configuration.
- The browser currently stores bearer tokens in local or session storage. Avoid untrusted scripts and deploy a restrictive CSP; moving to HttpOnly-cookie auth requires a coordinated CSRF-protected API/client change.

These controls reduce common risks but do not guarantee that an application is secure. Review access, hosting settings, and dependencies before handling real customer or payment data.
