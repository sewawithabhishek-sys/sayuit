# Core Engine API — phase 2

Single backend: https://server.saryuit.com. Prefix: /api/v1/core.
JSON requests only, max 32 KiB. Authentication uses opaque random bearer tokens, not JWT. No public registration, no default password. Access token: 15 minutes; refresh token: rotating, single use, 7-day inactivity and 30-day absolute session cap. Only hashes are stored. Do not log tokens or persist them in browser localStorage. Production browser session/refresh storage and XSS/CSRF strategy must be completed with the frontend. Login limits are per process and account/source. Distributed throttling, account recovery, MFA and refresh-token family replay detection remain separate work.

## Setup on AWS
First rotate any disclosed Atlas password. Configure MongoDB with the existing scripts/configure-db.js; it performs ping and isolated insert/read/delete. Never paste secrets into Git or chat. Core indexes initialize on startup and bootstrap. Back up before changes. Run real Atlas transaction and isolation integration tests before production deployment. Current free cluster and EC2 are testing resources.

Bootstrap initial platform administrator once on the server, after database configuration, from the application directory:
    read -rsp "New superadmin password: " ADMIN_PASS; echo
    printf '%s' "$ADMIN_PASS" | node --env-file="$HOME/.config/saryuit/backend.env" scripts/bootstrap-admin.js YOUR_ADMIN_EMAIL "Saryu IT Admin"
    unset ADMIN_PASS

Use a unique strong password. No public bootstrap endpoint. Do not expose the core API until provisioning, real database tests and deployment verification are complete.

## Endpoints
All except login/refresh require Authorization: Bearer ACCESS_TOKEN. Admin routes require active platform superadmin. No platform admin bypass in product/tenant data paths.

- POST /auth/login {email,password}
- POST /auth/refresh {refreshToken}
- POST /auth/logout
- POST /auth/change-password {currentPassword,newPassword} (revokes all sessions)
- GET /me
- GET /my-tenants
- GET /tenants/:tenantId/config (active membership, subscription, tenant.read)
- GET /admin/products
- GET /admin/users
- POST /admin/users {email,name,password} (creates normal user only)
- GET, POST /admin/plans
- PATCH /admin/plans/:id
- GET, POST /admin/tenants
- GET, PATCH /admin/tenants/:id
- GET, POST /admin/tenants/:id/members
- PATCH /admin/tenants/:id/members/:userId
- GET, POST /admin/tenants/:id/domains
- GET /admin/audit

List endpoints return up to 100 rows sorted by _id; pass ?after=last_id for another page where supported. Audit pagination uses ID order, not chronological order. Mutation operations use MongoDB transactions and revision preconditions where applicable. Duplicate unique indexes and stale revisions return 409.

## Example: create a plan
POST /admin/plans:
    {"productId":"restaurant","slug":"standard","name":"Standard","features":{"billing":true,"tables":true,"qr_menu":true},"priceMinor":99900,"currency":"INR","interval":"month"}

Plan changes do not silently change existing customers. Tenant keeps a plan snapshot and explicit feature overrides; PATCH tenant with planId to apply the latest revision. Subscription status and validity are manually managed here; payment provider integration and renewal jobs are not implemented.

## Example: tenant customization
POST /admin/tenants (replace IDs with actual records):
    {"productId":"restaurant","slug":"restaurant-a","name":"Restaurant A","ownerUserId":"USER_ID","planId":"PLAN_ID","subscription":{"status":"trialing","validUntil":1893456000000},"featureOverrides":{"inventory":true},"settings":{"branding":{"displayName":"Restaurant A","primaryColor":"#123456"},"timezone":"Asia/Kolkata","currency":"INR","locale":"en-IN","modules":{"billing":{"taxInclusive":true}}},"roles":{}}

PATCH /admin/tenants/:id accepts revision, name, status, planId, subscription, featureOverrides, settings and roles. Each supplied featureOverrides/settings/roles map replaces that entire section; omitted sections stay unchanged. Fetch the latest revision and merge edits in the UI. Member changes also advance tenant revision.

Custom role example:
    {"cashier":{"label":"Cashier","permissions":["tenant.read","feature.read","feature.write"],"features":{"billing":["read","write"]}}}
Built-in roles remain protected. Custom role grants cannot include platform admin. Last active owner cannot be removed. Role deletion is blocked while an active member uses it. Workflows reference existing roles.

Settings support branding, locale, timezone, currency, per-module configuration objects, custom field definitions, workflow approval-step definitions, and navigation order/labels. These are validated and persisted; actual business execution, dynamic forms, invoice rendering and workflow transition persistence and business enforcement must be implemented by each product's reviewed modules. Arbitrary executable code from clients is never allowed. Product-specific business rules need explicit schema and enforcement before use.

Domains are pending-verification records only: no hostname-based routing or CORS authorization until domain ownership verification is implemented. Add frontend origins explicitly in CORS_ORIGINS; do not permit wildcard credentials.

## Remaining production work
Actual Atlas integration and transactions, user self-service password recovery and MFA, admin UI, tenant-scoped product APIs, per-product credentials, schema-specific business logic, actual billing and payment reconciliation, notifications, backups, observability, deployment automation and security review. Shared database isolation gateway must be mandatory in every product route. Current unit/in-memory integration tests do not replace production security testing.
