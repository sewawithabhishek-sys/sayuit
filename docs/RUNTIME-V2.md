# Shared customization runtime V2
All new settings are declarative, tenant-specific, versioned and validated. Existing product IDs remain unchanged; inventory is added as a ninth catalog entry (company plus eight commercial products).
 
## Configuration
settings.engine.forms supports typed ordered fields, defaults, conditions referencing earlier fields, numeric/string bounds, email and dropdown validation. File fields use the bounded, tenant-scoped attachment adapter documented in EXTENSIONS-V2.md. settings.engine.accessPolicies specifies role+module action lists, branch allowlists, field read/write lists, and page/button hints for the UI. Existing feature and subscription authorization always runs first. settings.engine.featureLimits limits cumulative generic form submissions per module. Menu definitions support hidden, parent and roles. Subscription supports bounded graceUntil, per-client price, currency and interval.

settings.engine.reports only queries generic form records with whitelisted columns and filters, date range, sorting, grouping, numeric totals and formula-safe CSV. Responses are capped at 500 records and clearly mark truncation. Templates interpolate an allowlist of plain-text variables and produce deterministic preview references. Notifications record in-app messages and sandbox email/SMS/WhatsApp events; no provider delivery, live payments or arbitrary code executes. Future product modules must map business events, monetary calculations, file storage and approval fulfillment explicitly to this runtime. Page/button metadata is not a replacement for action authorization.

## Tenant runtime endpoints
Base /api/v1/core/tenants/:id/runtime. Requires active authenticated tenant member, valid subscription and enabled feature.
- GET definitions: accessible forms, workflows, reports, templates, policies and menu.
- GET forms?module=...&branch=...&formKey=...&after=...; POST forms {module,formKey,branch,requestId,values}.
- GET workflows?module=...; POST workflows {module,key,branch,requestId}; POST workflows/:id/decide {revision,decision,requestId}.
- POST reports {module,key,branch?,from?,to?,filters?}.
- POST templates {module,key,recordId}.
- GET notifications?module=...&branch=...&after=....

Request IDs are tenant-scoped, stable for retries, and validated slugs. Generic writes use Mongo transactions and a per-tenant write lock, unique deterministic record IDs, and revision checks. Approval steps are snapshotted. Form state becomes approved only after every linked workflow approves; rejection wins. Config rollback only restores settings and policies, never transaction data. Sandbox rule discount/tax outputs are suggestions, not financial fulfillment.

## Demo lab and seeding
Admin endpoints /api/v1/core/admin/tenants/:id/demo-runtime mirror the runtime operations. GET passes as=demoUserId, POST {as:demoUserId,payload:...}. Only explicitly marked demo tenants and active demo members can be selected. Audit retains the initiating platform administrator ID. No real customer impersonation is allowed. Use the existing Super Admin credentials and demo lab rather than distributing shared passwords.
Run node --env-file=/home/ubuntu/.config/saryuit/backend.env scripts/seed-demo.js --apply after release verification. Seed creates two fictional clients per registered product, including company showcase, with owner, manager, staff, custom analyst, plans, fields, rules, workflows, three sample submissions, notifications and two configuration versions. Deterministic IDs, unique indexes, per-tenant atomic transactions, and explicit demo markers prevent duplicate creation or real record overwrites. Existing demo configurations are not overwritten on repeat. Demo account passwords are independent random values and are never logged.

## Limitations
Actual product-specific transaction enforcement, arbitrary report datasets, server-side branded PDF rendering, real delivery providers, specialized executable modules, domain routing/SSL provisioning and comprehensive load/security assessment remain separate work. See EXTENSIONS-V2.md for the generic registry, bounded attachments, sandbox retries and DNS TXT ownership verification; Super Admin supports CSV/XLSX and browser print/PDF. Current runtime is a reusable, bounded generic data/approval engine; it is not an implemented Restaurant ERP or other commercial product.
