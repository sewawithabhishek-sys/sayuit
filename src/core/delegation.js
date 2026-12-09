'use strict';
// Platform delegation is separate from tenant RBAC and never impersonates superadmin.
const v=require('./validation');
const {listProducts,product,resolveFeatures}=require('./catalog');
const {randomUUID}=require('node:crypto');
const {hashPassword,newUser,userView}=require('./auth');
const {snapshot}=require('./versions');
const ID=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const field=(path,type='string')=>({path,type});
const common={id:field('_id'),productId:field('productId'),name:field('name'),status:field('status'),revision:field('revision','number'),demo:field('demo','boolean'),createdBy:field('createdBy')};
const tenant={...common,slug:field('slug'),planId:field('planId')};
const specs={
 products:{collection:null,fields:{id:field('_id'),features:field('features','object'),customModules:field('customModules','object')},write:[],actions:['view','export']},
 clients:{collection:'tenants',fields:tenant,write:['name','status'],create:['productId','slug','name','ownerUserId','planId','subscription'],actions:['view','export','edit','create','archive']},
 subscriptions:{collection:'tenants',fields:{...common,subscriptionStatus:field('subscription.status'),validUntil:field('subscription.validUntil','number'),graceUntil:field('subscription.graceUntil','number'),priceMinor:field('subscription.priceMinor','number'),currency:field('subscription.currency'),interval:field('subscription.interval')},write:['subscriptionStatus','validUntil','graceUntil','priceMinor','currency','interval'],actions:['view','export','edit']},
 features:{collection:'tenants',fields:{...common,featureOverrides:field('featureOverrides','object'),features:field('features','object')},write:['featureOverrides'],actions:['view','export','edit']},
 configuration:{collection:'tenants',fields:{...common,branding:field('settings.branding','object'),locale:field('settings.locale'),timezone:field('settings.timezone'),currency:field('settings.currency'),navigation:field('settings.navigation','object'),customFields:field('settings.customFields','object'),forms:field('settings.engine.forms','object'),workflows:field('settings.workflows','object'),businessRules:field('settings.businessRules','object'),reports:field('settings.engine.reports','object'),templates:field('settings.engine.templates','object'),notifications:field('settings.engine.notifications','object'),roles:field('roles','object'),accessPolicies:field('settings.engine.accessPolicies','object'),featureLimits:field('settings.engine.featureLimits','object'),modules:field('settings.modules','object')},write:['branding','locale','timezone','currency','navigation','customFields','forms','workflows','businessRules','reports','templates','notifications','roles','accessPolicies','featureLimits','modules'],actions:['view','export','edit','request','approve','reject']},
 plans:{collection:'plans',fields:{...common,slug:field('slug'),priceMinor:field('priceMinor','number'),currency:field('currency'),interval:field('interval'),features:field('features','object')},write:['name','priceMinor','currency','interval','status'],create:['productId','slug','name','features','priceMinor','currency','interval'],actions:['view','export','edit','create','archive']},
 users:{collection:'users',fields:{id:field('_id'),name:field('name'),email:field('email'),status:field('status'),revision:field('revision','number'),demo:field('demo','boolean'),createdBy:field('createdBy')},write:[],create:['name','email','password'],actions:['view','export','create','archive']},
 members:{collection:'memberships',fields:{id:field('_id'),tenantId:field('tenantId'),productId:field('productId'),userId:field('userId'),role:field('role'),status:field('status'),revision:field('revision','number'),createdBy:field('createdBy')},write:['role','status'],create:['tenantId','userId','role'],actions:['view','export','edit','create','archive']},
 domains:{collection:'domains',fields:{id:field('_id'),tenantId:field('tenantId'),productId:field('productId'),hostname:field('hostname'),status:field('status'),verification:field('verification','object'),createdBy:field('createdBy')},write:[],create:['tenantId','hostname'],actions:['view','export','create']},
 audit:{collection:'audit_events',fields:{id:field('_id'),tenantId:field('tenantId'),productId:field('productId'),actorId:field('actorId'),action:field('action'),targetId:field('targetId'),createdAt:field('createdAt','date')},write:[],actions:['view','export']}
};
const modes=['none','all','selected','assigned','created','conditional'];
const ops=['eq','ne','gt','gte','lt','lte'];
function validId(x){if(typeof x!=='string'||!ID.test(x))v.fail('INVALID_RECORD_ID');return x;}
function list(x,max,fn){if(!Array.isArray(x)||x.length>max)v.fail('INVALID_POLICY_LIST');return [...new Set(x.map(fn))];}
function allowed(x,keys){return v.choice(x,keys);}
function spec(section){if(!Object.hasOwn(specs,section))v.fail('UNKNOWN_SECTION',404);return specs[section];}
function fieldsOf(s){return Object.keys(s.fields);}
function schema(){return Object.entries(specs).map(([key,s])=>({key,fields:Object.entries(s.fields).map(([key,f])=>({key,type:f.type,condition:['string','number','boolean'].includes(f.type)&&!(key==='features')})),writeFields:s.write,createFields:s.create||[],actions:s.actions,scopes:modes}));}
function conditions(s,x){if(!Array.isArray(x)||x.length>12)v.fail('INVALID_CONDITIONS');return x.map(c=>{
 v.object(c,['field','op','value']);const key=allowed(c.field,fieldsOf(s)),f=s.fields[key],op=allowed(c.op,ops);
 if(!['string','number','boolean'].includes(f.type)||typeof c.value!==f.type||f.type==='number'&&!Number.isFinite(c.value)||f.type==='string'&&c.value.length>200||!['eq','ne'].includes(op)&&f.type!=='number')v.fail('INVALID_CONDITION');
 return {field:key,op,value:c.value};
});}
function validatePolicy(x){
 v.object(x,['productScope','products','sections','startsAt','expiresAt','peerAdminIds']);
 const out={productScope:allowed(x.productScope,['all','selected']),products:list(x.products||[],30,v.productId),sections:{}};
 if(out.productScope==='all'&&out.products.length)v.fail('INVALID_PRODUCT_SCOPE');
 if(x.peerAdminIds!==undefined)out.peerAdminIds=list(x.peerAdminIds,50,validId);
 for(const k of ['startsAt','expiresAt'])if(x[k]!==undefined&&x[k]!==null)out[k]=v.integer(x[k],0,8640000000000000);
 if(out.startsAt!==undefined&&out.expiresAt!==undefined&&out.startsAt>=out.expiresAt)v.fail('INVALID_ACCESS_WINDOW');
 if(!v.plain(x.sections)||Object.keys(x.sections).length>Object.keys(specs).length)v.fail('INVALID_SECTIONS');
 for(const [key,r] of Object.entries(x.sections)){
  const s=spec(key);v.object(r,['scope','ids','assignedIds','denyIds','actions','denyActions','readFields','writeFields','createFields','conditions','actionConditions']);
  const a=list(r.actions||[],s.actions.length,k=>allowed(k,s.actions)),denyActions=list(r.denyActions||[],s.actions.length,k=>allowed(k,s.actions)),scope=allowed(r.scope,modes);
  const readFields=list(r.readFields||[],fieldsOf(s).length,k=>allowed(k,fieldsOf(s))),writeFields=list(r.writeFields||[],s.write.length,k=>allowed(k,s.write));
  // Edits cannot depend on values a delegated actor is not allowed to read.
  if(writeFields.some(k=>!readFields.includes(k)))v.fail('WRITE_FIELD_REQUIRES_READ');
  if(a.some(k=>['edit','archive','request','approve','reject'].includes(k))&&(!readFields.includes('id')||!readFields.includes('revision')))v.fail('ACTION_REQUIRES_ID_REVISION');
  const createFields=list(r.createFields||[],(s.create||[]).length,k=>allowed(k,s.create||[]));
  if(a.includes('create')&&!(s.create||[]).every(k=>createFields.includes(k)))v.fail('CREATE_REQUIRES_FIELDS');
  const c=conditions(s,r.conditions||[]);if(scope==='conditional'&&!c.length)v.fail('CONDITIONS_REQUIRED');
  const actionConditions={};
  if(r.actionConditions!==undefined){if(!v.plain(r.actionConditions)||Object.keys(r.actionConditions).length>s.actions.length)v.fail('INVALID_ACTION_CONDITIONS');for(const [k,value] of Object.entries(r.actionConditions))actionConditions[allowed(k,s.actions)]=conditions(s,value);}
  out.sections[key]={scope,ids:list(r.ids||[],500,validId),assignedIds:list(r.assignedIds||[],500,validId),denyIds:list(r.denyIds||[],500,validId),actions:a,denyActions,readFields,writeFields,createFields,conditions:c,actionConditions};
 }
 if(Buffer.byteLength(JSON.stringify(out))>24000)v.fail('POLICY_TOO_LARGE');
 return out;
}
function activePolicy(user,now=Date.now()){
 if(user?.platformRole!=='platform_admin'||user.status!=='active'||!user.adminPolicy)v.fail('FORBIDDEN',403);
 const p=user.adminPolicy;
 if(p.startsAt!==undefined&&now<p.startsAt||p.expiresAt!==undefined&&now>=p.expiresAt)v.fail('ADMIN_ACCESS_EXPIRED',403);
 return p;
}
function root(user){if(user?.platformRole!=='superadmin'||user.status!=='active')v.fail('FORBIDDEN',403);}
function get(row,path){return path.split('.').reduce((x,k)=>x&&Object.hasOwn(x,k)?x[k]:undefined,row);}
function allowAction(r,a){return r?.scope!=='none'&&r?.actions?.includes('view')&&!r?.denyActions?.includes('view')&&r?.actions?.includes(a)&&!r?.denyActions?.includes(a);}
function condFilter(s,c){const f=s.fields[c.field],path=f.path;return {[path]:{$type:f.type==='boolean'?'bool':f.type,$exists:true,['$'+c.op]:c.value}};}
function and(filters){return {$and:filters.length?filters:[{}]};}
// Explicit root-only control grant; never infer authority from a target admin.
function controlGrant(user,s){root(user);return {scope:'all',ids:[],assignedIds:[],denyIds:[],actions:s.actions.filter(a=>a!=='request'),denyActions:[],readFields:fieldsOf(s),writeFields:s.write,createFields:s.create||[],conditions:[],actionConditions:{}};}
function filtersFor(user,section,action,{id,now,rootControl=false}={}){
 const s=spec(section),p=rootControl?(root(user),{productScope:'all'}):activePolicy(user,now),r=rootControl?controlGrant(user,s):p.sections?.[section];
 if(!allowAction(r,action))v.fail('ACTION_DENIED',403);
 const filters=[];
 if(section==='users'){
  filters.push({platformRole:'user'});
  // Users are global identities. Product-limited admins may only see users with active
  // membership in an allowed product, implemented in the store's membership join.
 }else if(p.productScope==='selected'){
  filters.push({[section==='products'?'_id':'productId']:{$in:p.products}});
 }
 if(id!==undefined)filters.push({_id:validId(id)});
 if(r.scope==='selected')filters.push({_id:{$in:r.ids}});
 if(r.scope==='assigned')filters.push({_id:{$in:r.assignedIds}});
 if(r.scope==='created')filters.push({createdBy:user._id});
 if(r.denyIds.length)filters.push({_id:{$nin:r.denyIds}});
 for(const c of [...r.conditions,...(r.actionConditions.view||[]),...(action==='view'?[]:r.actionConditions[action]||[])])filters.push(condFilter(s,c));
 return {s,r,filter:and(filters),memberProducts:section==='users'&&p.productScope==='selected'?p.products:undefined};
}
// Only used for catalog entries and memory store. The real database uses the same bounded query.
function matchesQuery(row,q){
 for(const [k,condition] of Object.entries(q)){
  if(k==='$and'){if(!condition.every(x=>matchesQuery(row,x)))return false;continue;}
  const a=get(row,k);
  if(!v.plain(condition)){if(a!==condition)return false;continue;}
  for(const [op,b] of Object.entries(condition)){
   if(op==='$exists'){if((a!==undefined)!==b)return false;continue;}
   if(op==='$type'){if(typeof a!==(b==='bool'?'boolean':b))return false;continue;}
   if(op==='$in'){if(!b.includes(a))return false;continue;}
   if(op==='$nin'){if(b.includes(a))return false;continue;}
   if(a===undefined||typeof a!==typeof b)return false;
   if(op==='$eq'&&a!==b||op==='$ne'&&a===b||op==='$gt'&&!(a>b)||op==='$gte'&&!(a>=b)||op==='$lt'&&!(a<b)||op==='$lte'&&!(a<=b))return false;
   if(!['$eq','$ne','$gt','$gte','$lt','$lte'].includes(op))return false;
  }
 }return true;
}
function projectRow(section,row,r){
 const s=spec(section),out={};
 for(const key of r.readFields){let value;
  if(section==='features'&&key==='features')value=resolveFeatures(row.productId,row.planFeatures,row.featureOverrides);
  else value=get(row,s.fields[key].path);
  if(value!==undefined)out[key]=value;
 }
 return out;
}
function publicAdmin(u){return {...userView(u),policy:u.adminPolicy,createdAt:u.createdAt};}
function makeDelegation(store,{clock=Date.now}={}){
 const revision=x=>v.integer(x,1,2147483646);
 async function listRows(actor,section,{action='view',page=0,id,rootControl=false}={}){
  if(!['view','export','edit'].includes(action))v.fail('ACTION_DENIED',403);
  page=v.integer(page,0,10000);
  const {s,r,filter,memberProducts}=filtersFor(actor,section,action,{id,now:clock(),rootControl});
  let rows;
  if(!s.collection)rows=listProducts().map(x=>({_id:x.id,features:x.features,customModules:x.customModules||[]})).filter(x=>matchesQuery(x,filter)).slice(page*100,page*100+101);
  else rows=await store.scopedAdminRows(s.collection,filter,{skip:page*100,limit:101,memberProducts});
  const visible=rows.slice(0,100),actionIds={};
  if(action==='view'&&r.readFields.includes('id'))for(const a of ['edit','archive','request','approve','reject']){if(allowAction(r,a)&&(a!=='edit'||r.writeFields.length)){const f=filtersFor(actor,section,a,{now:clock(),rootControl}).filter;actionIds[a]=visible.filter(x=>matchesQuery(x,f)).map(x=>x._id);}}
  return {rows:visible.map(x=>projectRow(section,x,r)),editableIds:actionIds.edit||[],actionIds,more:rows.length>100,page};
 }
 function access(user){
  const p=activePolicy(user,clock());
  return {...(p.peerAdminIds?.length?{peerPreview:true}:{}),sections:schema().filter(s=>allowAction(p.sections[s.key],'view')).map(s=>{const r=p.sections[s.key];return {key:s.key,fields:r.readFields,writeFields:r.writeFields,createFields:r.createFields||[],actions:s.actions.filter(a=>allowAction(r,a)&&(a!=='create'||!['selected','assigned','none'].includes(r.scope)&&(s.key!=='users'||p.productScope==='all')))};})};
 }
 async function detail(user,section,id){const result=await listRows(user,section,{id});if(!result.rows.length)v.fail('NOT_FOUND',404);return result.rows[0];}
 async function edit(user,section,id,body,{rootControl=false}={}){
  if(rootControl)root(user);
  v.object(body,['revision','changes']);const expected=revision(body.revision),s=spec(section);if(!v.plain(body.changes)||!Object.keys(body.changes).length)v.fail('INVALID_CHANGES');
  return store.atomic(async tx=>{
   const actor=await tx.findUser(user._id);
   if(!actor||actor.revision!==user.revision)v.fail('AUTH_REQUIRED',401);
   const {r,filter}=filtersFor(actor,section,'edit',{id,now:clock(),rootControl});
   if(!s.collection||!s.write.length)v.fail('ACTION_DENIED',403);
   for(const k of Object.keys(body.changes))if(!s.write.includes(k)||!r.writeFields.includes(k))v.fail('FIELD_DENIED',403);
   // Serialize delegated writes with policy revisions, including concurrent revocations.
   if(rootControl){root(actor);await tx.lockAccount(actor._id,actor.revision);}else await tx.lockAdmin(actor._id,actor.revision);
   const [old]=await tx.scopedAdminRows(s.collection,filter,{skip:0,limit:1});if(!old)v.fail('NOT_FOUND',404);
   if(old.revision!==expected)v.fail('REVISION_CONFLICT',409);
   const b=body.changes,changes={updatedAt:new Date()};
   if(section==='clients'){if(Object.hasOwn(b,'name'))changes.name=v.str(b.name,1,120);if(Object.hasOwn(b,'status'))changes.status=v.choice(b.status,['active','suspended']);}
   else if(section==='subscriptions'){const merged={...old.subscription};for(const [k,x] of Object.entries(b)){const key=k==='subscriptionStatus'?'status':k;if(x===null&&['graceUntil','priceMinor','currency','interval'].includes(key))delete merged[key];else merged[key]=x;}changes.subscription=v.subscription(merged);}
   else if(section==='features'){changes.featureOverrides=v.flags(old.productId,b.featureOverrides);}
   else if(section==='configuration'){if(rootControl){Object.assign(changes,operations.configChanges(old,b));await operations.ensureRoles(tx,old,changes);}else{if(Object.keys(b).some(k=>!['branding','locale','timezone','currency'].includes(k)))v.fail('APPROVAL_REQUIRED',409);const settings={...old.settings,...b};changes.settings=v.settings(old.productId,settings);}}
   else if(section==='plans'){
    if(Object.hasOwn(b,'name'))changes.name=v.str(b.name,1,120);
    if(Object.hasOwn(b,'status'))changes.status=v.choice(b.status,['active','archived']);
    if(Object.hasOwn(b,'priceMinor'))changes.priceMinor=v.integer(b.priceMinor,0,1000000000);
    if(Object.hasOwn(b,'currency'))changes.currency=v.currency(b.currency);
    if(Object.hasOwn(b,'interval'))changes.interval=v.choice(b.interval,['month','year','custom']);
   }else if(section==='members'){
    if(!rootControl&&(old.role==='owner'||old.role==='admin'))v.fail('PROTECTED_MEMBER',403);
    const t=await operations.parentScope(tx,actor,old.tenantId,rootControl);
    if(Object.hasOwn(b,'role'))changes.role=v.choice(b.role,rootControl?[...v.baseRoles,...Object.keys(t.roles||{})]:['manager','staff','viewer']);
    if(Object.hasOwn(b,'status'))changes.status=v.choice(b.status,['active','disabled']);
    if(old.role==='owner'&&old.status==='active'&&((changes.role&&changes.role!=='owner')||changes.status==='disabled')&&await tx.countRole(t._id,'owner')<=1)v.fail('LAST_OWNER',409);
    await tx.updateTenant(t._id,t.revision,{updatedAt:new Date()});
   }else v.fail('ACTION_DENIED',403);
   // Check the proposed row too: a limited action cannot move a record outside its scope.
   if(!matchesQuery({...old,...changes,revision:expected+1},filter))v.fail('TARGET_SCOPE_DENIED',403);
   const configChanged=section==='configuration'||section==='features';
   if(configChanged)await tx.rememberConfig(snapshot(old,actor._id,'baseline'));
   const next=await (s.collection==='tenants'?tx.updateTenant(id,expected,changes):s.collection==='memberships'?tx.updateMembership(id,expected,changes):tx.updatePlan(id,expected,changes));
   if(configChanged)await tx.rememberConfig(snapshot(next,actor._id,rootControl?'published':'delegated_published'));
   await tx.addAudit({_id:randomUUID(),actorId:actor._id,action:(rootControl?'superadmin.control.':'delegated.')+section+'.edited',targetId:id,tenantId:s.collection==='tenants'?id:s.collection==='memberships'?old.tenantId:null,productId:old.productId,fields:Object.keys(b),createdAt:new Date()});
   return projectRow(section,next,r);
  });
 }
 async function auditChange(tx,actor,u,action){
  await tx.addAdminPolicyVersion({_id:u._id+':'+u.revision,adminId:u._id,revision:u.revision,policy:u.adminPolicy,status:u.status,name:u.name,actorId:actor._id,createdAt:new Date(),action});
  await tx.addAudit({_id:randomUUID(),actorId:actor._id,action,targetId:u._id,tenantId:null,productId:null,createdAt:new Date()});
 }
 async function createAdmin(user,body){
  root(user);v.object(body,['name','email','password','policy']);const policy=validatePolicy(body.policy),passwordHash=await hashPassword(body.password);
  return store.atomic(async tx=>{const u={...newUser({email:body.email,name:body.name,passwordHash,platformRole:'platform_admin'}),adminPolicy:policy,createdBy:user._id};await tx.createUser(u);await auditChange(tx,user,u,'platform_admin.created');return publicAdmin(u);});
 }
 async function updateAdmin(user,id,body){
  root(user);validId(id);v.object(body,['revision','policy','name','status']);const expected=revision(body.revision),changes={};
  if(Object.hasOwn(body,'policy'))changes.adminPolicy=validatePolicy(body.policy);
  if(Object.hasOwn(body,'name'))changes.name=v.str(body.name,1,100);
  if(Object.hasOwn(body,'status'))changes.status=v.choice(body.status,['active','disabled']);
  if(!Object.keys(changes).length)v.fail('INVALID_CHANGES');
  return store.atomic(async tx=>{const old=await tx.findUser(id);if(!old||old.platformRole!=='platform_admin')v.fail('NOT_FOUND',404);const u=await tx.updateUser(id,expected,{...changes,updatedAt:new Date()});await tx.revokeUserSessions(id);await auditChange(tx,user,u,'platform_admin.updated');return publicAdmin(u);});
 }
 async function choices(user,section,page){root(user);const s=spec(section);page=v.integer(page,0,10000);const filter=section==='users'?{platformRole:'user'}:{};const rows=!s.collection?listProducts().map(p=>({_id:p.id,name:p.id})).slice(page*100,page*100+101):await store.scopedAdminRows(s.collection,filter,{skip:page*100,limit:101});return {rows:rows.slice(0,100).map(x=>({id:x._id,label:x.name||x.hostname||x.email||x.action||x.role||x._id,productId:x.productId,tenantId:x.tenantId})),more:rows.length>100,page};}
 async function admins(user,after){root(user);return (await store.listPlatformAdmins(after?validId(after):undefined)).map(publicAdmin);}
 async function history(user,id){root(user);const u=await store.findUser(validId(id));if(u?.platformRole!=='platform_admin')v.fail('NOT_FOUND',404);return store.listAdminPolicyVersions(id);}
 async function targetAdmin(id){const u=await store.findUser(validId(id));if(u?.platformRole!=='platform_admin')v.fail('NOT_FOUND',404);return u;}
 async function preview(user,id,section,page){root(user);return listRows(await targetAdmin(id),section,{page});}
 async function controlAccess(user,id){root(user);const target=await targetAdmin(id);return {sections:schema().map(s=>{const g=controlGrant(user,spec(s.key));return {key:s.key,fields:g.readFields,writeFields:g.writeFields,createFields:g.createFields,actions:g.actions};}),initialSection:target.adminPolicy&&schema().find(s=>allowAction(target.adminPolicy.sections?.[s.key],'view'))?.key||'clients'};}
 async function controlTarget(user,id){root(user);await targetAdmin(id);}
 async function peerTarget(user,id){
  const p=activePolicy(user,clock());validId(id);
  if(id===user._id||!p.peerAdminIds?.includes(id))v.fail('NOT_FOUND',404);
  const target=await targetAdmin(id);
  try{activePolicy(target,clock());}catch(e){if(!(e instanceof v.CoreError))throw e;v.fail('NOT_FOUND',404);}
  return target;
 }
 async function peerAdmins(user){
  const p=activePolicy(user,clock()),rows=[];
  for(const id of p.peerAdminIds||[]){try{const t=await peerTarget(user,id);rows.push({id:t._id,name:t.name,status:t.status});}catch(e){if(!(e instanceof v.CoreError)||e.status!==404)throw e;}}
  return rows;
 }
 function sharedSections(user,target){
  const p=activePolicy(user,clock()),q=activePolicy(target,clock());
  return schema().flatMap(s=>{const a=p.sections[s.key],b=q.sections[s.key];if(!allowAction(a,'view')||!allowAction(b,'view'))return [];const fields=a.readFields.filter(k=>b.readFields.includes(k));return fields.length?[{key:s.key,fields,writeFields:[],createFields:[],actions:['view']}]:[];});
 }
 async function peerAccess(user,id){const target=await peerTarget(user,id);return {sections:sharedSections(user,target)};}
 async function peerRows(user,id,section,page=0){
  const target=await peerTarget(user,id),shared=sharedSections(user,target).find(s=>s.key===section);
  if(!shared)v.fail('ACTION_DENIED',403);page=v.integer(page,0,10000);
  const a=filtersFor(user,section,'view',{now:clock()}),b=filtersFor(target,section,'view',{now:clock()});
  const filter=and([a.filter,b.filter]);const memberProducts=a.memberProducts===undefined?b.memberProducts:b.memberProducts===undefined?a.memberProducts:a.memberProducts.filter(p=>b.memberProducts.includes(p));
  const rows=!a.s.collection?listProducts().map(x=>({_id:x.id,features:x.features,customModules:x.customModules||[]})).filter(x=>matchesQuery(x,filter)).slice(page*100,page*100+101):await store.scopedAdminRows(a.s.collection,filter,{skip:page*100,limit:101,memberProducts});
  return {rows:rows.slice(0,100).map(x=>projectRow(section,x,{readFields:shared.fields})),editableIds:[],actionIds:{},page,more:rows.length>100};
 }
 const operations=require('./delegated-operations').makeOperations(store,{clock,root,spec,filtersFor,matchesQuery,projectRow,activePolicy});
 return {schema:user=>{root(user);return schema();},access,listRows,detail,edit,createAdmin,updateAdmin,admins,history,preview,choices,controlAccess,controlTarget,peerAdmins,peerAccess,peerRows,...operations};
}
module.exports={makeDelegation,validatePolicy,activePolicy,matchesQuery,schema,filtersFor};
