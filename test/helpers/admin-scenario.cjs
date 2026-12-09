'use strict';
const assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
const {newUser,hashPassword,makeAuth}=require('../../src/core/auth');
const {makeService}=require('../../src/core/service');
const {makeDelegation}=require('../../src/core/delegation');
const {makeSecurity,totp}=require('../../src/core/admin-security');
const grant=(readFields,actions=['view'],extra={})=>({scope:'all',readFields,actions,...extra});
async function scenario(store,{concurrency=false,log=()=>{}}={}){
 const pass=randomUUID()+randomUUID(),passwordHash=await hashPassword(pass);
 const root=await store.createUser(newUser({email:'root@fixture.test',name:'Root',passwordHash,platformRole:'superadmin'}));
 const svc=makeService(store),d=makeDelegation(store);
 const policy={productScope:'all',products:[],sections:{
  users:grant(['id','name','revision','status'],['view','create','archive'],{scope:'created',createFields:['name','email','password']}),
  plans:grant(['id','name','revision','productId','status'],['view','create','archive'],{scope:'created',createFields:['productId','slug','name','features','priceMinor','currency','interval']}),
  clients:grant(['id','name','revision','productId','status'],['view','create','edit','archive','export'],{scope:'created',createFields:['productId','slug','name','ownerUserId','planId','subscription'],writeFields:['name']}),
  configuration:grant(['id','name','revision','forms','branding'],['view','request','approve','reject'],{scope:'created',writeFields:['forms','branding']}),
  members:grant(['id','tenantId','userId','role','revision','status'],['view','create','edit','archive'],{scope:'created',writeFields:['role','status'],createFields:['tenantId','userId','role']}),
  domains:grant(['id','hostname','verification'],['view','create'],{scope:'created',createFields:['tenantId','hostname']})
 }};
 const view=await d.createAdmin(root,{email:'delegate@fixture.test',name:'Delegate',password:pass,policy}),u=await store.findUser(view.id);
 const user=await d.create(u,'users',{name:'Owner',email:'owner@fixture.test',password:pass});
 assert.equal(user.email,undefined);const staff=await d.create(u,'users',{name:'Staff',email:'staff@fixture.test',password:pass});
 const plan=await d.create(u,'plans',{productId:'restaurant',slug:'fixture',name:'Fixture Plan',features:{billing:true},priceMinor:100,currency:'INR',interval:'month'});
 const t=await d.create(u,'clients',{productId:'restaurant',slug:'fixture',name:'Fixture Tenant',ownerUserId:user.id,planId:plan.id,subscription:{status:'active',validUntil:Date.now()+86400000}});
 const other=await svc.createTenant(root,{productId:'restaurant',slug:'other',name:'Other',ownerUserId:user.id,planId:plan.id,subscription:{status:'active',validUntil:Date.now()+86400000},settings:{},roles:{}});
 assert.deepEqual((await d.listRows(u,'clients')).rows.map(x=>x.id),[t.id]);await assert.rejects(d.detail(u,'clients',other.id),/NOT_FOUND/);
 await assert.rejects(d.archive(u,'users',user.id,{revision:user.revision}),/USER_HAS_ACTIVE_MEMBERSHIPS/);
 await assert.rejects(d.create(u,'members',{tenantId:other.id,userId:staff.id,role:'staff'}),/NOT_FOUND/);
 await assert.rejects(d.create(u,'members',{tenantId:t.id,userId:staff.id,role:'owner'}));
 const m=await d.create(u,'members',{tenantId:t.id,userId:staff.id,role:'staff'});assert.equal(m.role,'staff');
 const m2=await d.edit(u,'members',m.id,{revision:m.revision,changes:{role:'viewer'}});assert.equal(m2.role,'viewer');
 await d.archive(u,'members',m.id,{revision:m2.revision});assert.equal((await store.findMembership(t.id,staff.id)).status,'disabled');
 const domain=await d.create(u,'domains',{tenantId:t.id,hostname:'fixture.example.test'});assert.equal(domain.verification.type,'txt');
 const config=(await d.detail(u,'configuration',t.id));
 const form={key:'intake',module:'billing',label:'Intake',enabled:true,fields:[{key:'reference',label:'Reference',type:'text',required:true}]};
 const req=await d.requestConfig(u,t.id,{revision:config.revision,changes:{forms:[form]}});
 assert.equal((await store.findTenant(t.id)).settings.engine,undefined);
 await assert.rejects(d.decideConfig(u,req.id,{revision:req.revision,decision:'approve'}),/SELF_APPROVAL_DENIED/);
 const reviewerPolicy={productScope:'selected',products:['restaurant'],sections:{configuration:grant(['id','revision','forms'],['view','approve','reject'],{scope:'selected',ids:[t.id],writeFields:['forms']})}};
 const rv=await d.createAdmin(root,{email:'reviewer@fixture.test',name:'Reviewer',password:pass,policy:reviewerPolicy}),reviewer=await store.findUser(rv.id);
 assert.equal((await d.requests(reviewer,t.id)).rows.length,1);
 await assert.rejects(d.requests(reviewer,other.id),/NOT_FOUND/);
 if(concurrency){
  const outcomes=await Promise.allSettled([d.decideConfig(reviewer,req.id,{revision:1,decision:'approve'}),d.decideConfig(root,req.id,{revision:1,decision:'approve'})]);
  assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
 }else await d.decideConfig(reviewer,req.id,{revision:1,decision:'approve'});
 assert.equal((await store.findTenant(t.id)).settings.engine.forms[0].key,'intake');
 assert.equal((await d.requests(u,t.id)).rows[0].status,'approved');
 await assert.rejects(d.decideConfig(root,req.id,{revision:1,decision:'approve'}),/REQUEST_CONFLICT/);
 const template=await d.saveTemplate(root,{name:'Reviewer',policy:reviewerPolicy});assert.equal((await d.templates(root)).length,1);
 await d.saveTemplate(root,{name:'Reviewer v2',policy:reviewerPolicy,revision:template.revision,status:'archived'},template._id);
 assert.equal((await d.templates(root))[0].status,'archived');
 assert.equal((await store.findUser(rv.id)).adminPolicy.sections.configuration.scope,'selected');
 const row=await d.detail(u,'clients',t.id);
 const updated=await d.edit(u,'clients',t.id,{revision:row.revision,changes:{name:'Renamed'}});
 await d.archive(u,'clients',t.id,{revision:updated.revision});assert.equal((await store.findTenant(t.id)).status,'suspended');
 assert.equal((await store.findTenant(other.id)).status,'active');
 assert.equal((await d.listRows(u,'users')).rows.length,2);
 const scoped={productScope:'selected',products:['restaurant'],peerAdminIds:[rv.id],sections:{users:grant(['id','name']),clients:grant(['id','name'],['view'],{scope:'selected',ids:[t.id,other.id],denyIds:[other.id]}),subscriptions:grant(['id','revision','priceMinor'],['view','edit'],{scope:'selected',ids:[t.id],writeFields:['priceMinor'],actionConditions:{edit:[{field:'priceMinor',op:'lte',value:100}]}})}};
 let r;
 if(concurrency){
  const before=await store.findTenant(t.id);
  const results=await Promise.allSettled([d.edit(u,'clients',t.id,{revision:before.revision,changes:{name:'Concurrent edit'}}),d.updateAdmin(root,u._id,{revision:u.revision,policy:scoped})]);
  assert.equal(results[1].status,'fulfilled');r=results[1].value;
  await assert.rejects(d.edit(u,'clients',t.id,{revision:(await store.findTenant(t.id)).revision,changes:{name:'After revoke'}}),/AUTH_REQUIRED/);
 }else r=await d.updateAdmin(root,u._id,{revision:u.revision,policy:scoped});
 const actor=await store.findUser(r.id);
 assert.equal((await d.listRows(actor,'clients')).rows.length,1);assert.equal((await d.listRows(actor,'users')).rows.length,1);
 await assert.rejects(d.listRows(actor,'clients',{action:'export'}),/ACTION_DENIED/);
 log('ADMIN_SCOPE_CREATION_ARCHIVE_APPROVAL_TEMPLATES_OK');
 assert.equal((await d.peerAdmins(actor))[0].id,rv.id);
 assert.equal((await d.peerAccess(actor,rv.id)).sections.length,0);
 await assert.rejects(d.peerRows(actor,rv.id,'clients'),/ACTION_DENIED/);
 const peer=await d.createAdmin(root,{email:'peer@fixture.test',name:'Peer',password:pass,policy:{productScope:'all',products:[],sections:{clients:grant(['id','name','status'],['view','edit'],{readFields:['id','name','status','revision'],writeFields:['name']}),users:grant(['id','name','email'])}}});
 const peerGrant=await d.updateAdmin(root,rv.id,{revision:rv.revision,policy:{...reviewerPolicy,peerAdminIds:[peer.id],sections:{...reviewerPolicy.sections,clients:grant(['id','name'],['view'],{scope:'selected',ids:[t.id]}),users:grant(['id','name'])}}});
 const peerViewer=await store.findUser(peerGrant.id);
 assert.deepEqual((await d.peerRows(peerViewer,peer.id,'clients')).rows.map(x=>x.id),[t.id]);
 assert.ok((await d.peerRows(peerViewer,peer.id,'users')).rows.every(x=>x.email===undefined));
 assert.equal((await d.peerRows(peerViewer,peer.id,'clients')).editableIds.length,0);
 const control=await d.controlAccess(root,peer.id);assert.ok(control.sections.find(x=>x.key==='configuration').actions.includes('edit'));
 assert.equal((await d.listRows(root,'clients',{rootControl:true})).rows.length,2);
 await assert.rejects(d.listRows(peerViewer,'clients',{rootControl:true}),/FORBIDDEN/);
 const otherBefore=await store.findTenant(other.id);
 const rootEdited=await d.edit(root,'clients',other.id,{revision:otherBefore.revision,changes:{name:'Root control edit'}},{rootControl:true});assert.equal(rootEdited.name,'Root control edit');
 await d.edit(root,'configuration',other.id,{revision:rootEdited.revision,changes:{forms:[form]}},{rootControl:true});
 assert.equal((await store.findTenant(other.id)).settings.engine.forms[0].key,'intake');
 const rootPlan=await d.create(root,'plans',{productId:'restaurant',slug:'rootcontrol',name:'Root control plan',features:{billing:true},priceMinor:100,currency:'INR',interval:'month'},{rootControl:true});
 await d.archive(root,'plans',rootPlan.id,{revision:rootPlan.revision},{rootControl:true});
 assert.equal((await store.findPlan(rootPlan.id)).status,'archived');
 assert.ok((await store.scopedAdminRows('audit_events',{action:'superadmin.control.clients.edited'})).some(x=>x.actorId===root._id&&x.targetId===other.id));
 await d.updateAdmin(root,peer.id,{revision:peer.revision,status:'disabled'});
 await assert.rejects(d.peerAccess(peerViewer,peer.id),/NOT_FOUND/);
 log('ADMIN_REDIRECT_ROOT_CONTROL_PEER_INTERSECTION_OK');
 let now=Date.now();const key=randomBytes(32).toString('hex'),clock=()=>now,auth=makeAuth(store,{clock,mfaKey:key}),security=makeSecurity(store,{clock,key});
 const session=await auth.login({email:actor.email,password:pass},'fixture','Fixture browser');assert.equal((await security.sessions(actor,'')).length,1);
 const enrollment=await security.begin(actor,{currentPassword:pass});
 const enabled=await security.confirm(actor,{code:totp(enrollment.secret,Math.floor(now/30000))});assert.equal(enabled.recoveryCodes.length,8);
 await assert.rejects(auth.authenticate(session.accessToken),/AUTH_REQUIRED/);
 const current=await store.findUser(actor._id);assert.equal((await security.status(current)).enabled,true);
 await assert.rejects(auth.login({email:current.email,password:pass}),/MFA_REQUIRED/);
 now+=30000;const code=totp(enrollment.secret,Math.floor(now/30000));
 let first;
 if(concurrency){
  const attempts=await Promise.allSettled([auth.login({email:current.email,password:pass,code},'fixture','Browser A'),auth.login({email:current.email,password:pass,code},'fixture','Browser A duplicate')]);
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);first=attempts.find(x=>x.status==='fulfilled').value;
 }else{first=await auth.login({email:current.email,password:pass,code},'fixture','Browser A');await assert.rejects(auth.login({email:current.email,password:pass,code}),/INVALID_MFA_CODE/);}
 const second=await auth.login({email:current.email,password:pass,code:enabled.recoveryCodes[0]},'fixture','Browser B');
 await assert.rejects(auth.login({email:current.email,password:pass,code:enabled.recoveryCodes[0]}),/INVALID_MFA_CODE/);
 const a=await auth.authenticate(first.accessToken),b=await auth.authenticate(second.accessToken);
 const sessions=await security.sessions(root,'',actor._id);assert.equal(sessions.length,2);assert.ok(sessions.every(x=>x.accessHash===undefined&&x.refreshHash===undefined));
 await assert.rejects(security.revoke(reviewer,a.sessionId,actor._id),/FORBIDDEN/);
 await security.revoke(root,a.sessionId,actor._id);await assert.rejects(auth.authenticate(first.accessToken),/AUTH_REQUIRED/);
 await auth.authenticate(second.accessToken);
 const saved=await store.findAdminSecurity(actor._id);assert.ok(saved.sealed.ciphertext!==enrollment.secret&&!JSON.stringify(saved).includes(enabled.recoveryCodes[0]));
 await security.disable(current,{currentPassword:pass,code:enabled.recoveryCodes[1]});await assert.rejects(auth.authenticate(second.accessToken),/AUTH_REQUIRED/);
 const final=await store.findUser(actor._id);assert.equal((await security.status(final)).enabled,false);
 assert.ok((await security.history(root,actor._id)).length>=3);
 await d.updateAdmin(root,actor._id,{revision:final.revision,status:'disabled'});assert.equal((await store.findUser(actor._id)).status,'disabled');
 log('ADMIN_MFA_RECOVERY_REPLAY_AND_DEVICE_REVOCATION_OK');
}
module.exports={scenario};
