# Saryu IT Core Engine — Phase 1

Backend branch: `backend`; company frontend: `main`. Product frontends will be separate repositories and Vercel projects. One API origin: https://server.saryuit.com. Proposed versioned routes: /api/v1/company, /api/v1/restaurant, /api/v1/school, /api/v1/college, /api/v1/billing, /api/v1/retail, /api/v1/crm and /api/v1/ecommerce.

## Implemented foundation
- Server-owned product catalog, dedicated logical product database names and feature dependencies.
- Feature entitlements: missing flags default OFF, explicit per-tenant overrides beat plan flags, unmet dependencies disable dependent features.
- Authorization policy validates active identity membership, product, tenant status, role, subscription expiration and feature entitlement. No superadmin bypass in tenant data paths.
- Scoped MongoDB gateway forces tenant and product filters and locks identity fields on insert/update. Collection names are selected by trusted feature modules (e.g. billing_invoices). Application controllers must validate all fields and construct filters; never pass raw HTTP bodies or query operators into this gateway.
- Index definitions for tenants, memberships, domains and audit history; not yet applied to Atlas.
- Unit tests with fake database handles; no live customer data involved.

## Data model (proposed)
Central control database: saryuit_core. Tenants store id, productId, slug, status, planFeatures, featureOverrides and subscription status/validUntil (UTC epoch milliseconds). Membership stores tenantId, productId, userId, role and status. Domains store normalized verified hostname and tenant mapping. Audit events store actor, tenant, product, action, timestamp and sanitized metadata. Before creating records, implement schema validation, authenticated admin workflows and domain ownership verification.

Separate logical product databases share the Atlas cluster capacity. Tenant records in product collections must have immutable tenantId and productId. Index each product collection on tenantId/productId plus query fields; unique business identifiers must include tenant scope. Database-specific credentials are needed for defense in depth before handling real customers.

## Next phases
1. Secure account provisioning, password hashing, login, refresh token rotation, session revocation, tenant resolution and platform admin authorization. Do not accept a tenant ID or role from unverified browser input.
2. Persist validated tenant and membership records in Atlas, apply indexes, add audit and safe admin APIs. Integrate the authorization gateway into every product route and run real database isolation tests.
3. Feature plans, subscription lifecycle, settings/branding, configuration versioning and custom domain mapping; test cross-origin authentication and CSRF as appropriate.
4. Central superadmin frontend and restaurant vertical slice. New feature code is reviewed and tested, not arbitrary per-client executable code.
5. Deployment, migrations, rollback, monitoring, backups and capacity planning. Current 1 GiB EC2 and 512 MB shared Atlas cluster are development resources, not a capacity promise for 100 clients.

The existing public health/readiness endpoints are unchanged. This phase intentionally exposes no unauthenticated provisioning or tenant data APIs and does not implement login, production billing, complete product functionality, UI customization, or payment collection.
