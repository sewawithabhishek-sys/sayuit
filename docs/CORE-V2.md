# Core Engine V2 — first configuration release

This release adds bounded declarative business rules and transactional configuration history, drafts and rollback. No new product-specific business operations are implemented.

## Super Admin APIs

Base path: /api/v1/core/admin/tenants/:tenantId/config. All routes require active platform superadmin authentication.
- GET /draft — published configuration, current tenant revision and optional saved draft.
- POST /draft — {baseRevision, draftRevision, config}. Use draftRevision 0 for the first draft. config contains settings, roles and featureOverrides. Returns the validated draft, leaving the published configuration unchanged.
- POST /publish — {baseRevision, draftRevision}. Atomically publishes only the exact draft against the matching tenant revision.
- GET /history?before=revision — newest 20 immutable snapshots, nextBefore for pagination; includes currently published configuration.
- POST /rollback — {revision, targetRevision}. Restores only settings, roles and feature overrides into a new tenant revision. Existing members, subscriptions, plans and product business transactions are not rolled back. Invalid references and roles in use are rejected.
- POST /preview-rules — {source:"draft"|"published", module, input}. Bounded simulation, not an authorization or transaction endpoint.

Existing PATCH tenant settings/roles/featureOverrides remain compatible; those edits are recorded as published configuration history. Older clients obtain a baseline snapshot on their first configuration change; past configurations not recorded before this release cannot be reconstructed. A membership, plan or other tenant revision change invalidates a saved draft until it is explicitly rebuilt from the latest published revision.

## Business rules
settings.businessRules: array of {key,module,label,enabled,condition,action}. Conditions contain either {all:[...]}, {any:[...]} or {field,op,value}; supported operators eq,ne,gt,gte,lt,lte. Ordered comparisons are numeric, no coercion. Actions: restrict (message), require_approval (enabled workflow key in same module), discount_bps and tax_bps (0..10000 basis points). Unknown modules, arbitrary scripts, unsupported values, excessive nesting and duplicate keys are rejected.

Product services must evaluate trusted server-side facts after tenant authorization and enforce resulting restrictions, approval and monetary calculations in their own atomic transaction. Preview does not apply discounts, taxes, refund requests or other real transactions. No notification or payment provider is activated.

## Storage and testing
Two central collections: config_versions (unique tenant/revision) and config_drafts (one document per tenant). Existing tenants are not migrated destructively. Run npm test and the opt-in isolated Atlas verification script. The Atlas script creates random isolated test collections and cleans them afterward.
