'use strict';
const v=require('./validation');
const {product,resolveFeatures}=require('./catalog');
const {evaluateRules}=require('./rules');
const rev=x=>v.integer(x,1,2147483646);
const found=x=>{if(!x)v.fail('NOT_FOUND',404);return x;};
function configOf(t){return structuredClone({settings:t.settings||{},roles:t.roles||{},featureOverrides:t.featureOverrides||{}});}
function snapshot(t,actorId,source){return {_id:t._id+':'+t.revision,tenantId:t._id,productId:t.productId,tenantRevision:t.revision,config:configOf(t),source,actorId,createdAt:new Date()};}
function makeVersionService(store,{platform,validateWorkflowRoles,update,audit}){
 function validate(t,config){
  v.object(config,['settings','roles','featureOverrides']);
  const c={settings:v.settings(t.productId,config.settings),roles:v.roles(t.productId,config.roles),featureOverrides:v.flags(t.productId,config.featureOverrides)};
  validateWorkflowRoles(c.settings,c.roles);return c;
 }
 async function ensureRoles(tx,t,c){for(const role of Object.keys(t.roles||{}))if(!Object.hasOwn(c.roles,role)&&await tx.countRole(t._id,role))v.fail('ROLE_IN_USE',409);}
 async function configDraft(user,id){platform(user);const t=found(await store.findTenant(id));return {tenantRevision:t.revision,published:configOf(t),draft:await store.findConfigDraft(id)};}
 async function configHistory(user,id,before){platform(user);const t=found(await store.findTenant(id));const r=before===null||before===undefined?undefined:rev(Number(before));const rows=await store.listConfigVersions(id,r);return {tenantRevision:t.revision,published:configOf(t),versions:rows,nextBefore:rows.length===20?rows.at(-1).tenantRevision:null};}
 async function saveDraft(user,id,body){
  platform(user);v.object(body,['baseRevision','draftRevision','config']);const base=rev(body.baseRevision),expected=v.integer(body.draftRevision,0,2147483646);
  return store.atomic(async tx=>{
   const t=found(await tx.findTenant(id));if(t.revision!==base)v.fail('REVISION_CONFLICT',409);
   const old=await tx.findConfigDraft(id);if((old?.revision||0)!==expected)v.fail('DRAFT_CONFLICT',409);
   const config=validate(t,body.config);await ensureRoles(tx,t,config);
   const d=await tx.saveConfigDraft({_id:id,baseRevision:base,revision:expected+1,config,actorId:user._id,updatedAt:new Date()},expected);
   await audit(tx,user,'config.draft_saved',id,t);return d;
  });
 }
 async function publishDraft(user,id,body){
  platform(user);v.object(body,['draftRevision','baseRevision']);const r=rev(body.draftRevision),base=rev(body.baseRevision);
  return store.atomic(async tx=>{
   const t=found(await tx.findTenant(id)),d=found(await tx.findConfigDraft(id));
   if(d.revision!==r||d.baseRevision!==base)v.fail('DRAFT_CONFLICT',409);if(t.revision!==d.baseRevision)v.fail('REVISION_CONFLICT',409);
   const c=validate(t,d.config);await ensureRoles(tx,t,c);
   const result=await update(tx,user,id,{revision:t.revision,...c});await tx.removeConfigDraft(id,r);
   await audit(tx,user,'config.published',id,t);return result;
  });
 }
 async function rollbackConfig(user,id,body){
  platform(user);v.object(body,['revision','targetRevision']);const r=rev(body.revision),target=rev(body.targetRevision);
  return store.atomic(async tx=>{
   const t=found(await tx.findTenant(id));if(t.revision!==r)v.fail('REVISION_CONFLICT',409);
   const version=found(await tx.findConfigVersion(id,target));const c=validate(t,version.config);await ensureRoles(tx,t,c);
   const result=await update(tx,user,id,{revision:r,...c});await audit(tx,user,'config.rolled_back',version._id,t);return result;
  });
 }
 async function previewRules(user,id,body){
  platform(user);v.object(body,['module','input','source']);const t=found(await store.findTenant(id));
  if(!Object.hasOwn(product(t.productId).features,body.module))v.fail('UNKNOWN_MODULE');
  const source=v.choice(body.source||'published',['published','draft']);
  const c=source==='draft'?found(await store.findConfigDraft(id)).config:configOf(t);
  if(!v.plain(body.input)||Object.keys(body.input).length>50)v.fail('INVALID_RULE_INPUT');
  for(const [k,x] of Object.entries(body.input)){v.slug(k);if(!(typeof x==='boolean'||typeof x==='number'&&Number.isFinite(x)||typeof x==='string'&&x.length<=500))v.fail('INVALID_RULE_INPUT');}
  const enabled=resolveFeatures(t.productId,t.planFeatures,c.featureOverrides)[body.module];
  return {simulation:true,source,module:body.module,featureEnabled:enabled,actions:enabled?evaluateRules(c.settings.businessRules||[],body.module,body.input):[]};
 }
 return {configDraft,configHistory,saveDraft,publishDraft,rollbackConfig,previewRules};
}
module.exports={snapshot,configOf,makeVersionService};
