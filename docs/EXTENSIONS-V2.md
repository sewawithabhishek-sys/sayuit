# Core Engine extensions

## Generic module registration
POST /api/v1/core/admin/products/:productId/modules {key,label,dependencies}. Only active platform superadmin. IDs are immutable snake_case, maximum 30 custom modules per product, no collision with built-ins, dependencies must already exist. Registry persists in MongoDB and loads before core readiness; no arbitrary code. Modules are disabled by default until a plan/tenant override enables them, and the generic form/approval runtime can be configured for them. Specialized product business operations still require trusted product code. The current single PM2 process loads a registry cache; a multi-instance deployment would need coordinated invalidation.

## Attachment storage
POST /api/v1/core/tenants/:id/runtime/attachments {module,formKey,fieldKey,branch,requestId,name,mime,data} with canonical base64. GET .../attachments?id=... returns authorized attachment metadata and base64 bytes. Same demo-runtime envelope as other runtime operations. Maximum 256 KiB/file, 2 MiB/tenant, only JPEG/PNG/PDF and matching extension/signature. Auth, feature/action, tenant, branch and field policies apply. Unlinked uploads expire after 24 hours (TTL); submitting a form atomically claims the uploaded ID once, removes TTL and binds it to the record. Other users cannot claim it; linked downloads require record/field read access. Data is not publicly served or executed. Signature checks are not malware scanning; use a dedicated storage/scan adapter for larger production usage.

## Domain ownership
Admin domains provide a random TXT challenge. Legacy domains can issue one via POST /admin/tenants/:id/domains/:domainId/challenge. Place the exact record at _saryu-verify.<hostname>; POST .../verify checks DNS TXT and stores verified status, timestamp and audit. No routing, SSL provisioning or CORS origin is enabled by verification alone.

## Notification adapters
Pure local in-app and sandbox email/SMS/WhatsApp adapters record attempts, status, history and revisions. Set sandboxFailOnce on a demo notification definition to simulate first-attempt failure. POST runtime/notifications/:id/retry {revision,requestId} retries a failed sandbox event idempotently with the appropriate role/action permission; maximum 3 attempts. Real paid providers and network delivery are deliberately inactive; a post-commit outbox worker and credentials would be required to enable them. 
