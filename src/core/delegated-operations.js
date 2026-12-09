'use strict';
const v=require('./validation');
const {randomUUID}=require('node:crypto');
const {hashPassword,newUser}=require('./auth');
const {challenge}=require('./domain-verification');
const {snapshot}=require('./versions');
const {validateWorkflowRoles}=require('./service');
const find=x=>{if(!x)v.fail('NOT_FOUND',404);return x};
const rev=x=>v.integer(x,1,2147483646);
const id=x=>{if(typeof x!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(x))v.fail('INVALID_RECORD_ID');return x;};
const ordinaryRoles=['manager','staff','viewer'];
const engineFields=['forms','reports','templates','notifications','accessPolicies','featureLimits'];
function makeOperations(store,{clock,root,spec,filtersFor,matchesQuery,projectRow,activePolicy}){
 async function lock(tx,user,rootControl=false){
  const actor=find(await tx.findUser(user._id));
  if(actor.revision!==user.revision)v.fail('AUTH_REQUIRED',401);
  if(rootControl){root(actor);await tx.lockAccount(actor._id,actor.revision);}else{activePolicy(actor,clock());await tx.lockAdmin(actor._id,actor.revision);}return actor;
 }
 async function permitted(tx,actor,section,action,recordId,rootControl=false){
  const {s,r,filter,memberProducts}=filtersFor(actor,section,action,{id:id(recordId),now:clock(),rootControl});
  const [row]=await tx.scopedAdminRows(s.collection,filter,{skip:0,limit:1,memberProducts});
  return {row:find(row),r,filter,s};
 }
 async function parentScope(tx,actor,tenantId,rootControl=false){return (await permitted(tx,actor,'clients','view',tenantId,rootControl)).row;}
 async function audit(tx,actor,action,row,tenantId=null){
  await tx.addAudit({_id:randomUUID(),actorId:actor._id,action,targetId:row._id,tenantId,productId:row.productId||null,createdAt:new Date()});
 }
 async function create(user,section,body,{rootControl=false}={}){
  if(rootControl)root(user);
  const s=spec(section);if(!s.create?.length)v.fail('ACTION_DENIED',403);
  // Check authority before expensive password derivation, and again inside the transaction.
  filtersFor(user,section,'create',{now:clock(),rootControl});v.object(body,s.create);
  if(!s.create.every(k=>Object.hasOwn(body,k)))v.fail('CREATE_FIELDS_REQUIRED');
  const passwordHash=section==='users'?await hashPassword(body.password):null;
  return store.atomic(async tx=>{
   const actor=await lock(tx,user,rootControl),{r,filter}=filtersFor(actor,section,'create',{now:clock(),rootControl});
   if(!s.create.every(k=>r.createFields.includes(k)))v.fail('FIELD_DENIED',403);
   if(['selected','assigned','none'].includes(r.scope))v.fail('CREATE_SCOPE_DENIED',403);
   const base={_id:randomUUID(),revision:1,createdBy:actor._id,createdAt:new Date()};let row,tenantId=null;
   if(section==='users'){
    if(!rootControl&&actor.adminPolicy.productScope!=='all')v.fail('GLOBAL_USER_CREATE_REQUIRES_ALL_PRODUCTS',403);
    row={...newUser({name:body.name,email:body.email,passwordHash}),...base};
   }else if(section==='plans'){
    const p=v.productId(body.productId);
    row={...base,productId:p,slug:v.slug(body.slug),name:v.str(body.name,1,120),features:v.flags(p,body.features),priceMinor:v.integer(body.priceMinor,0,1000000000),currency:v.currency(body.currency),interval:v.choice(body.interval,['month','year','custom']),status:'active'};
   }else if(section==='clients'){
    const p=v.productId(body.productId),owner=(await permitted(tx,actor,'users','view',body.ownerUserId,rootControl)).row,plan=(await permitted(tx,actor,'plans','view',body.planId,rootControl)).row;
    if(owner.platformRole!=='user'||owner.status!=='active'||plan.status!=='active'||plan.productId!==p)v.fail('INVALID_REFERENCE');
    row={...base,id:base._id,productId:p,slug:v.slug(body.slug),name:v.str(body.name,1,120),status:'active',planId:plan._id,planRevision:plan.revision,planFeatures:plan.features,subscription:v.subscription(body.subscription),settings:{},roles:{},featureOverrides:{}};tenantId=row._id;
   }else if(section==='members'){
    const t=await parentScope(tx,actor,body.tenantId,rootControl),account=(await permitted(tx,actor,'users','view',body.userId,rootControl)).row;
    if(t.status!=='active'||account.platformRole!=='user'||account.status!=='active')v.fail('INVALID_REFERENCE');
    tenantId=t._id;row={...base,tenantId,productId:t.productId,userId:account._id,role:v.choice(body.role,rootControl?[...v.baseRoles,...Object.keys(t.roles||{})]:ordinaryRoles),status:'active'};
   }else if(section==='domains'){
    const t=await parentScope(tx,actor,body.tenantId,rootControl),hostname=v.hostname(body.hostname);
    if(['saryuit.com','www.saryuit.com','server.saryuit.com','admin.saryuit.com'].includes(hostname))v.fail('RESERVED_DOMAIN');
    tenantId=t._id;row={...base,tenantId,productId:t.productId,hostname,status:'pending_verification',verification:challenge(hostname)};
   }else v.fail('ACTION_DENIED',403);
   if(!matchesQuery(row,filter))v.fail('TARGET_SCOPE_DENIED',403);
   if(section==='users')await tx.createUser(row);
   if(section==='plans')await tx.createPlan(row);
   if(section==='clients'){
    await tx.createTenant(row);await tx.rememberConfig(snapshot(row,actor._id,'initial'));
    await tx.createMembership({_id:randomUUID(),tenantId,productId:row.productId,userId:body.ownerUserId,role:'owner',status:'active',revision:1,createdBy:actor._id,createdAt:new Date()});
   }
   if(section==='members'){const t=find(await tx.findTenant(tenantId));await tx.updateTenant(tenantId,t.revision,{updatedAt:new Date()});await tx.createMembership(row);}
   if(section==='domains')await tx.createDomain(row);
   await audit(tx,actor,(rootControl?'superadmin.control.':'delegated.')+section+'.created',row,tenantId);return projectRow(section,row,r);
  });
 }
 async function archive(user,section,recordId,body,{rootControl=false}={}){
  if(rootControl)root(user);
  v.object(body,['revision']);const expected=rev(body.revision);
  return store.atomic(async tx=>{
   const actor=await lock(tx,user,rootControl),{row,r}=await permitted(tx,actor,section,'archive',recordId,rootControl);
   if(row.revision!==expected)v.fail('REVISION_CONFLICT',409);
   const updatedAt=new Date();let next,tenantId=null;
   if(section==='clients'){next=await tx.updateTenant(row._id,expected,{status:'suspended',updatedAt});tenantId=row._id;}
   else if(section==='plans')next=await tx.updatePlan(row._id,expected,{status:'archived',updatedAt});
   else if(section==='users'){
    if(!rootControl&&actor.adminPolicy.productScope!=='all'||(await tx.listMemberships(row._id)).length)v.fail('USER_HAS_ACTIVE_MEMBERSHIPS',409);
    next=await tx.updateUser(row._id,expected,{status:'disabled',updatedAt});await tx.revokeUserSessions(row._id);
   }else if(section==='members'){
    if(!rootControl&&['owner','admin'].includes(row.role))v.fail('PROTECTED_MEMBER',403);
    const t=await parentScope(tx,actor,row.tenantId,rootControl);tenantId=t._id;
    if(row.role==='owner'&&row.status==='active'&&await tx.countRole(t._id,'owner')<=1)v.fail('LAST_OWNER',409);
    await tx.updateTenant(t._id,t.revision,{updatedAt});next=await tx.updateMembership(row._id,expected,{status:'disabled',updatedAt});
   }else v.fail('ACTION_DENIED',403);
   await audit(tx,actor,(rootControl?'superadmin.control.':'delegated.')+section+'.archived',row,tenantId);
   // An archived row may leave the actor's view scope; no row payload is returned.
   return {status:'archived'};
  });
 }
 function configChanges(t,changes){
  const settings=structuredClone(t.settings||{});let roles=structuredClone(t.roles||{});
  for(const [k,x] of Object.entries(changes)){
   if(k==='roles')roles=x;
   else if(engineFields.includes(k)){settings.engine={...(settings.engine||{}),[k]:x};}
   else settings[k]=x;
  }
  const result={settings:v.settings(t.productId,settings),roles:v.roles(t.productId,roles)};
  validateWorkflowRoles(result.settings,result.roles);return result;
 }
 async function ensureRoles(tx,t,next){for(const role of Object.keys(t.roles||{}))if(!Object.hasOwn(next.roles,role)&&await tx.countRole(t._id,role))v.fail('ROLE_IN_USE',409);}
 function allowedChanges(r,changes,write=true){if(!v.plain(changes)||!Object.keys(changes).length||Object.keys(changes).some(k=>!r.readFields.includes(k)||write&&!r.writeFields.includes(k)||!spec('configuration').write.includes(k)))v.fail('FIELD_DENIED',403);}
 async function requestConfig(user,tenantId,body){
  v.object(body,['revision','changes']);const expected=rev(body.revision);
  return store.atomic(async tx=>{
   const actor=await lock(tx,user),{row:t,r,filter}=await permitted(tx,actor,'configuration','request',tenantId);
   if(t.revision!==expected)v.fail('REVISION_CONFLICT',409);
   allowedChanges(r,body.changes);
   const next=configChanges(t,body.changes);await ensureRoles(tx,t,next);
   if(!matchesQuery({...t,...next},filter))v.fail('TARGET_SCOPE_DENIED',403);
   const req={_id:randomUUID(),tenantId:t._id,productId:t.productId,baseRevision:t.revision,revision:1,status:'pending',changes:structuredClone(body.changes),createdBy:actor._id,createdAt:new Date()};
   await tx.createDelegatedRequest(req);await audit(tx,actor,'delegated.config.requested',req,t._id);
   return {id:req._id,status:req.status,revision:req.revision};
  });
 }
 async function requests(user,tenantId,page=0){
  page=v.integer(page,0,10000);
  if(user.platformRole==='superadmin'){root(user);return {rows:await store.listDelegatedRequests(tenantId?{tenantId:id(tenantId)}:{},{skip:page*100,limit:100})};}
  if(!tenantId)v.fail('TENANT_REQUIRED');
  const {r}=await permitted(store,user,'configuration','view',tenantId);
  // Only show own requests, or requests whose changed fields may be reviewed.
  let review=false;for(const a of ['approve','reject']){try{await permitted(store,user,'configuration',a,tenantId);review=true;}catch(e){if(!(e instanceof v.CoreError))throw e;}}
  const rows=await store.listDelegatedRequests({tenantId,...(!review?{createdBy:user._id}:{})},{skip:page*100,limit:100});
  return {rows:rows.filter(x=>Object.keys(x.changes).every(k=>r.readFields.includes(k))).map(x=>({_id:x._id,tenantId:x.tenantId,revision:x.revision,baseRevision:x.baseRevision,status:x.status,changes:x.changes,createdAt:x.createdAt,own:x.createdBy===user._id}))};
 }
 async function decideConfig(user,requestId,body){
  v.object(body,['revision','decision']);const expected=rev(body.revision),decision=v.choice(body.decision,['approve','reject']);id(requestId);
  return store.atomic(async tx=>{
   const isRoot=user.platformRole==='superadmin';const actor=isRoot?user:await lock(tx,user);if(isRoot)root(actor);
   const req=find(await tx.findDelegatedRequest(requestId));
   let t,filter;
   if(isRoot)t=find(await tx.findTenant(req.tenantId));
   else{const p=await permitted(tx,actor,'configuration',decision,req.tenantId);t=p.row;filter=p.filter;allowedChanges(p.r,req.changes,decision==='approve');}
   if(req.status!=='pending'||req.revision!==expected)v.fail('REQUEST_CONFLICT',409);
   if(req.createdBy===actor._id)v.fail('SELF_APPROVAL_DENIED',403);
   if(decision==='approve'){
    if(t.revision!==req.baseRevision)v.fail('REVISION_CONFLICT',409);
    const next=configChanges(t,req.changes);await ensureRoles(tx,t,next);
    if(filter&&!matchesQuery({...t,...next,revision:t.revision+1},filter))v.fail('TARGET_SCOPE_DENIED',403);
    await tx.rememberConfig(snapshot(t,actor._id,'baseline'));
    const updated=await tx.updateTenant(t._id,t.revision,{...next,updatedAt:new Date()});
    await tx.rememberConfig(snapshot(updated,actor._id,'delegated_approved'));
   }
   const next=await tx.updateDelegatedRequest(req._id,expected,{status:decision==='approve'?'approved':'rejected',decidedBy:actor._id,decidedAt:new Date()});
   await audit(tx,actor,'delegated.config.'+next.status,req,t._id);return {id:next._id,status:next.status,revision:next.revision};
  });
 }
 // Saved policies are independent snapshots, not shared mutable privileges.
 async function templates(user,after){root(user);return store.listAdminTemplates(after?id(after):undefined);}
 async function saveTemplate(user,body,templateId){
  root(user);v.object(body,templateId?['name','policy','revision','status']:['name','policy']);
  const policy=require('./delegation').validatePolicy(body.policy),name=v.str(body.name,1,100);
  return store.atomic(async tx=>{
   const t=templateId?await tx.updateAdminTemplate(id(templateId),rev(body.revision),{name,policy,status:v.choice(body.status,['active','archived']),updatedAt:new Date()}):await tx.createAdminTemplate({_id:randomUUID(),name,policy,status:'active',revision:1,createdAt:new Date(),createdBy:user._id});
   await audit(tx,user,templateId?'admin_template.updated':'admin_template.created',t);return t;
  });
 }
 return {parentScope,create,archive,requestConfig,requests,decideConfig,templates,saveTemplate,configChanges,ensureRoles};
}
module.exports={makeOperations};
