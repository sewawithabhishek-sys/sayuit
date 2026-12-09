'use strict';
const {product,resolveFeatures}=require('./catalog');
const permissions={
  owner:['tenant.read','settings.manage','members.manage','feature.read','feature.write'],
  admin:['tenant.read','settings.manage','members.manage','feature.read','feature.write'],
  manager:['tenant.read','feature.read','feature.write'],
  staff:['tenant.read','feature.read','feature.write'],
  viewer:['tenant.read','feature.read']
};
const idPattern=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
function validId(value){return typeof value==='string'&&idPattern.test(value);}
class AccessDenied extends Error {
  constructor(code){super(code);this.name='AccessDenied';this.code=code;}
}
const deny=code=>{throw new AccessDenied(code);};
const issuedScopes=new WeakSet();
// All inputs except requested feature/permission must come from trusted server-side
// identity verification and database lookups. Never use request body values as membership.
function authorize({identity,tenant,membership,permission,feature,now=Date.now()}) {
  if(!validId(identity?.userId)) deny('AUTH_REQUIRED');
  if(!validId(tenant?.id)||!validId(tenant.productId)||tenant.status!=='active') deny('TENANT_UNAVAILABLE');
  let p;
  try{p=product(tenant.productId);}catch{deny('UNKNOWN_PRODUCT');}
  if(!membership || membership.status!=='active' || membership.userId!==identity.userId ||
     membership.tenantId!==tenant.id || membership.productId!==p.id) deny('MEMBERSHIP_REQUIRED');
  const builtin=Object.hasOwn(permissions,membership.role)?permissions[membership.role]:null;
  const custom=!builtin&&tenant.roles&&Object.hasOwn(tenant.roles,membership.role)?tenant.roles[membership.role]:null;
  const grants=builtin||custom?.permissions;
  if(!Array.isArray(grants)||!grants.includes(permission)||!Object.hasOwn(permissions,'owner')||!permissions.owner.includes(permission)) deny('PERMISSION_DENIED');
  const sub=tenant.subscription;
  if(!sub || !['active','trialing'].includes(sub.status) ||
     !Number.isFinite(sub.validUntil) || !Number.isFinite(now) || (sub.validUntil<=now&&!(sub.status==='active'&&Number.isFinite(sub.graceUntil)&&sub.graceUntil>now&&sub.graceUntil<=sub.validUntil+30*86400000))) deny('SUBSCRIPTION_REQUIRED');
  if(permission.startsWith('feature.')){
    if(typeof feature!=='string'||!Object.hasOwn(p.features,feature)) deny('FEATURE_DISABLED');
    let flags;
    try{flags=resolveFeatures(p.id,tenant.planFeatures??{},tenant.featureOverrides??{});}catch{deny('INVALID_TENANT_CONFIGURATION');}
    if(!flags[feature]) deny('FEATURE_DISABLED');
    if(custom&&(!custom.features||!Object.hasOwn(custom.features,feature)||!Array.isArray(custom.features[feature])||!custom.features[feature].includes(permission==='feature.write'?'write':'read'))) deny('PERMISSION_DENIED');
  }else if(feature!==undefined) deny('INVALID_PERMISSION');
  const scope=Object.freeze({tenantId:tenant.id,productId:p.id,userId:identity.userId,permission,feature:feature??null});
  issuedScopes.add(scope);
  return scope;
}
function requireScope(scope){if(!scope||!issuedScopes.has(scope)) deny('AUTHORIZATION_REQUIRED');return scope;}
module.exports={authorize,requireScope,AccessDenied};
