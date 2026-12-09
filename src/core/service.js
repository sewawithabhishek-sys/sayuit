'use strict';
const {randomUUID}=require('node:crypto');
const v=require('./validation');
const {product,listProducts,resolveFeatures,cleanModule,installModule}=require('./catalog');
const {challenge,checkOwnership}=require('./domain-verification');
const {hashPassword,verifyPassword,newUser,userView}=require('./auth');
const {authorize}=require('./access');
const {snapshot,makeVersionService}=require('./versions');
function revision(x){return v.integer(x,1,2147483646);}
function id(x){return v.str(x,1,128);}
function requireFound(x){if(!x)v.fail('NOT_FOUND',404);return x;}
function platform(user){if(user?.status!=='active'||user.platformRole!=='superadmin')v.fail('FORBIDDEN',403);}
function tenantView(t){return {id:t._id,productId:t.productId,slug:t.slug,name:t.name,status:t.status,planId:t.planId,planRevision:t.planRevision,subscription:t.subscription,features:resolveFeatures(t.productId,t.planFeatures,t.featureOverrides),featureOverrides:t.featureOverrides,settings:t.settings,roles:t.roles,revision:t.revision,...(t.demo===true?{demo:true}:{})};}
function validateWorkflowRoles(settings,roles){for(const w of settings.workflows||[])for(const step of w.steps){if(!v.baseRoles.includes(step.approvalRole)&&!Object.hasOwn(roles,step.approvalRole))v.fail('UNKNOWN_WORKFLOW_ROLE');}for(const rule of settings.businessRules||[])if(rule.enabled&&rule.action.type==='require_approval'&&!(settings.workflows||[]).some(w=>w.enabled&&w.key===rule.action.value&&w.module===rule.module))v.fail('UNKNOWN_RULE_WORKFLOW');require('./v2-definitions').crossValidate(settings,roles);const nav=settings.navigation||[],by=new Map(nav.map(n=>[n.feature,n]));for(const n of nav){for(const r of n.roles||[])if(!v.baseRoles.includes(r)&&!Object.hasOwn(roles,r))v.fail('UNKNOWN_MENU_ROLE');const visited=new Set([n.feature]);let cur=n;while(cur.parent){if(visited.has(cur.parent)||!by.has(cur.parent))v.fail('INVALID_MENU_PARENT');visited.add(cur.parent);cur=by.get(cur.parent);}}}
function planFields(body,partial=false){
  v.object(body,partial?['revision','name','features','priceMinor','currency','interval','status']:['productId','slug','name','features','priceMinor','currency','interval']);
  const p=partial?null:v.productId(body.productId);
  const out={};
  if(!partial||Object.hasOwn(body,'name'))out.name=v.str(body.name,1,120);
  if(!partial||Object.hasOwn(body,'priceMinor'))out.priceMinor=v.integer(body.priceMinor,0,1000000000);
  if(!partial||Object.hasOwn(body,'currency'))out.currency=v.currency(body.currency);
  if(!partial||Object.hasOwn(body,'interval'))out.interval=v.choice(body.interval,['month','year','custom']);
  if(!partial){out.productId=p;out.slug=v.slug(body.slug);out.features=v.flags(p,body.features);out.status='active';}
  else if(Object.hasOwn(body,'status'))out.status=v.choice(body.status,['active','archived']);
  return out;
}
function makeService(store,{resolveTxt}={}){
  let registering=false;
  const audit=(tx,user,action,target,tenant=null)=>tx.addAudit({_id:randomUUID(),actorId:user._id,action,targetId:target,tenantId:tenant?tenant._id:null,productId:tenant?tenant.productId:null,createdAt:new Date()});
  const write=(user,fn)=>{platform(user);return store.atomic(fn);};
  async function createUser(user,body){
    platform(user);v.object(body,['email','name','password']);const passwordHash=await hashPassword(body.password);
    return write(user,async tx=>{const record={...newUser({...body,passwordHash}),createdBy:user._id};await tx.createUser(record);await audit(tx,user,'user.created',record._id);return userView(record);});
  }
  async function createPlan(user,body){
    const fields=planFields(body);return write(user,async tx=>{const plan={_id:randomUUID(),...fields,revision:1,createdBy:user._id,createdAt:new Date()};await tx.createPlan(plan);await audit(tx,user,'plan.created',plan._id);return plan;});
  }
  async function updatePlan(user,planId,body){
    const fields=planFields(body,true);const expected=revision(body.revision);
    return write(user,async tx=>{const old=requireFound(await tx.findPlan(planId));if(Object.hasOwn(body,'features'))fields.features=v.flags(old.productId,body.features);const plan=await tx.updatePlan(planId,expected,{...fields,updatedAt:new Date()});await audit(tx,user,'plan.updated',planId);return plan;});
  }
  async function createTenant(user,body){
    v.object(body,['productId','slug','name','ownerUserId','planId','subscription','featureOverrides','settings','roles']);
    const p=v.productId(body.productId),slug=v.slug(body.slug),name=v.str(body.name,1,120),ownerId=id(body.ownerUserId);
    const sub=v.subscription(body.subscription),overrides=v.flags(p,body.featureOverrides||{}),settings=v.settings(p,body.settings||{}),roles=v.roles(p,body.roles||{});
    validateWorkflowRoles(settings,roles);
    return write(user,async tx=>{
      const owner=requireFound(await tx.findUser(ownerId));if(owner.status!=='active'||owner.platformRole!=='user')v.fail('INVALID_OWNER');
      const plan=requireFound(await tx.findPlan(id(body.planId)));if(plan.productId!==p||plan.status!=='active')v.fail('INVALID_PLAN');
      const tenantId=randomUUID();
      const t={_id:tenantId,id:tenantId,productId:p,slug,name,status:'active',planId:plan._id,planRevision:plan.revision,planFeatures:plan.features,featureOverrides:overrides,subscription:sub,settings,roles,revision:1,createdBy:user._id,createdAt:new Date()};
      await tx.createTenant(t);await tx.rememberConfig(snapshot(t,user._id,'initial'));await tx.createMembership({_id:randomUUID(),tenantId,productId:p,userId:ownerId,role:'owner',status:'active',revision:1,createdBy:user._id,createdAt:new Date()});await audit(tx,user,'tenant.created',tenantId,t);return tenantView(t);
    });
  }
  async function updateTenant(user,tenantId,body){
    v.object(body,['revision','name','status','planId','subscription','featureOverrides','settings','roles']);const expected=revision(body.revision);
    return write(user,async tx=>{
      const old=requireFound(await tx.findTenant(tenantId)),p=old.productId,changes={updatedAt:new Date()};
      if(Object.hasOwn(body,'name'))changes.name=v.str(body.name,1,120);
      if(Object.hasOwn(body,'status'))changes.status=v.choice(body.status,['active','suspended']);
      if(Object.hasOwn(body,'subscription'))changes.subscription=v.subscription(body.subscription);
      if(Object.hasOwn(body,'featureOverrides'))changes.featureOverrides=v.flags(p,body.featureOverrides);
      if(Object.hasOwn(body,'settings'))changes.settings=v.settings(p,body.settings);
      if(Object.hasOwn(body,'roles')){
        changes.roles=v.roles(p,body.roles);
        for(const role of Object.keys(old.roles||{}))if(!Object.hasOwn(changes.roles,role)&&await tx.countRole(tenantId,role))v.fail('ROLE_IN_USE',409);
      }
      validateWorkflowRoles(changes.settings||old.settings,changes.roles||old.roles);
      if(Object.hasOwn(body,'planId')){
        const plan=requireFound(await tx.findPlan(id(body.planId)));if(plan.productId!==p||plan.status!=='active')v.fail('INVALID_PLAN');
        changes.planId=plan._id;changes.planRevision=plan.revision;changes.planFeatures=plan.features;
      }
      const configChanged=['settings','roles','featureOverrides'].some(k=>Object.hasOwn(changes,k));
      if(configChanged)await tx.rememberConfig(snapshot(old,user._id,'baseline'));
      const t=await tx.updateTenant(tenantId,expected,changes);
      if(configChanged)await tx.rememberConfig(snapshot(t,user._id,'published'));
      await audit(tx,user,'tenant.updated',tenantId,t);return tenantView(t);
    });
  }
  async function addMember(user,tenantId,body){
    v.object(body,['userId','role']);const memberId=id(body.userId),role=v.slug(body.role);
    return write(user,async tx=>{
      const t=requireFound(await tx.findTenant(tenantId)),account=requireFound(await tx.findUser(memberId));
      if(account.status!=='active'||account.platformRole!=='user')v.fail('INVALID_MEMBER');
      if(!v.baseRoles.includes(role)&&!Object.hasOwn(t.roles,role))v.fail('UNKNOWN_ROLE');
      const doc={_id:randomUUID(),tenantId,productId:t.productId,userId:memberId,role,status:'active',revision:1,createdBy:user._id,createdAt:new Date()};
      // Touch tenant revision to serialize membership/role definition changes.
      await tx.updateTenant(tenantId,t.revision,{updatedAt:new Date()});await tx.createMembership(doc);await audit(tx,user,'member.created',doc._id,t);return doc;
    });
  }
  async function updateMember(user,tenantId,memberId,body){
    v.object(body,['revision','role','status']);const expected=revision(body.revision);
    return write(user,async tx=>{
      const t=requireFound(await tx.findTenant(tenantId)),m=requireFound(await tx.findMembership(tenantId,memberId)),changes={updatedAt:new Date()};
      if(Object.hasOwn(body,'role')){const role=v.slug(body.role);if(!v.baseRoles.includes(role)&&!Object.hasOwn(t.roles,role))v.fail('UNKNOWN_ROLE');changes.role=role;}
      if(Object.hasOwn(body,'status'))changes.status=v.choice(body.status,['active','disabled']);
      if(m.role==='owner'&&m.status==='active'&&((changes.role&&changes.role!=='owner')||changes.status==='disabled')&&(await tx.countRole(tenantId,'owner'))<=1)v.fail('LAST_OWNER',409);
      await tx.updateTenant(tenantId,t.revision,{updatedAt:new Date()});const result=await tx.updateMembership(m._id,expected,changes);await audit(tx,user,'member.updated',result._id,t);return result;
    });
  }
  async function addDomain(user,tenantId,body){
    v.object(body,['hostname']);const hostname=v.hostname(body.hostname);
    if(['saryuit.com','www.saryuit.com','server.saryuit.com','admin.saryuit.com'].includes(hostname))v.fail('RESERVED_DOMAIN');
    return write(user,async tx=>{const t=requireFound(await tx.findTenant(tenantId));const d={_id:randomUUID(),tenantId,productId:t.productId,hostname,status:'pending_verification',verification:challenge(hostname),createdBy:user._id,createdAt:new Date()};await tx.createDomain(d);await audit(tx,user,'domain.requested',d._id,t);return d;});
  }
  async function issueDomainChallenge(user,tenantId,domainId){
    return write(user,async tx=>{
      const t=requireFound(await tx.findTenant(tenantId)),d=requireFound(await tx.findDomain(tenantId,domainId));
      if(d.verification)return d;
      const result=await tx.updateDomain(tenantId,domainId,null,{verification:challenge(d.hostname),status:'pending_verification'});
      await audit(tx,user,'domain.challenge_issued',domainId,t);return result;
    });
  }
  async function verifyDomain(user,tenantId,domainId){
    platform(user);const d=requireFound(await store.findDomain(tenantId,domainId));
    await checkOwnership(d.verification,resolveTxt);
    return write(user,async tx=>{
      const t=requireFound(await tx.findTenant(tenantId)),latest=requireFound(await tx.findDomain(tenantId,domainId));
      if(latest.verification?.value!==d.verification.value)v.fail('DOMAIN_VERIFICATION_CONFLICT',409);
      const result=await tx.updateDomain(tenantId,domainId,d.verification.value,{status:'verified',verifiedAt:new Date()});
      await audit(tx,user,'domain.ownership_verified',domainId,t);return result;
    });
  }
  async function registerModule(user,p,body){
    platform(user);v.object(body,['key','label','dependencies']);v.productId(p);
    if(registering)v.fail('REGISTRY_BUSY',409);registering=true;
    try{
      let definition;try{definition=cleanModule({productId:p,key:body.key,label:body.label,dependencies:body.dependencies});}catch(e){v.fail(e.message==='INVALID_OR_DUPLICATE_MODULE'?'INVALID_OR_DUPLICATE_MODULE':e.message,400);}
      const doc={_id:p+':'+definition.key,...definition,createdAt:new Date()};
      await write(user,async tx=>{await tx.createRegistryModule(doc);await audit(tx,user,'module.registered',doc._id);});
      return installModule(definition);
    }finally{registering=false;}
  }
  async function tenantConfig(user,tenantId){
    const t=await store.findTenant(tenantId);const m=await store.findMembership(tenantId,user._id);
    try{authorize({identity:{userId:user._id},tenant:t,membership:m,permission:'tenant.read'});}catch{v.fail('FORBIDDEN',403);}
    const {roles,featureOverrides,...config}=tenantView(t);return {...config,role:m.role};
  }
  async function myTenants(user){
    const ms=await store.listMemberships(user._id),result=[];
    for(const m of ms){const t=await store.findTenant(m.tenantId);try{authorize({identity:{userId:user._id},tenant:t,membership:m,permission:'tenant.read'});result.push({id:t._id,productId:t.productId,name:t.name,slug:t.slug,role:m.role});}catch{}}
    return result;
  }
  async function changePassword(user,body){
    v.object(body,['currentPassword','newPassword']);
    if(!await verifyPassword(body.currentPassword,user.passwordHash))v.fail('INVALID_CREDENTIALS',401);
    const passwordHash=await hashPassword(body.newPassword);
    return store.atomic(async tx=>{
      await tx.updateUser(user._id,user.revision,{passwordHash,updatedAt:new Date()});
      await tx.revokeUserSessions(user._id);await audit(tx,user,'user.password_changed',user._id);
      return {status:'ok',loginRequired:true};
    });
  }
  const versions=makeVersionService(store,{platform,validateWorkflowRoles,update:(tx,user,tenantId,body)=>makeService(tx).updateTenant(user,tenantId,body),audit});
  return {...versions,changePassword,users:async(user,after)=>{platform(user);return (await store.listUsers(after)).map(userView);},createUser,createPlan,updatePlan,createTenant,updateTenant,addMember,updateMember,addDomain,issueDomainChallenge,verifyDomain,registerModule,tenantConfig,myTenants,
    products:user=>{platform(user);return listProducts();},
    plans:(user,after)=>{platform(user);return store.listPlans(after);},
    tenants:async(user,after)=>{platform(user);return (await store.listTenants(after)).map(tenantView);},
    tenant:async(user,tenantId)=>{platform(user);return tenantView(requireFound(await store.findTenant(tenantId)));},
    members:(user,tenantId,after)=>{platform(user);return store.listTenantMembers(tenantId,after);},
    domains:(user,tenantId)=>{platform(user);return store.listDomains(tenantId);},
    audit:(user,after)=>{platform(user);return store.listAudit(after);}
  };
}
module.exports={makeService,tenantView,validateWorkflowRoles};
