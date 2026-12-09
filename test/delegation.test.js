'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {memoryStore}=require('./helpers/memory-store.cjs');
const {newUser,hashPassword,makeAuth}=require('../src/core/auth');
const {makeService}=require('../src/core/service');
const {makeDelegation,validatePolicy}=require('../src/core/delegation');
const pw='fixture-only-strong-password';
const grant=(extra={})=>({scope:'all',actions:['view'],readFields:['id','name'],...extra});
async function fixture(){
 const store=memoryStore(),service=makeService(store),d=makeDelegation(store),auth=makeAuth(store);
 const h=await hashPassword(pw),root=await store.createUser(newUser({name:'Root',email:'root@example.test',passwordHash:h,platformRole:'superadmin'})),owner=await store.createUser(newUser({name:'Restaurant owner',email:'owner@example.test',passwordHash:h})),other=await store.createUser(newUser({name:'School owner',email:'other@example.test',passwordHash:h}));
 const create=async(productId,slug,ownerUserId)=>{const plan=await service.createPlan(root,{productId,slug,name:slug,features:{},priceMinor:500,currency:'INR',interval:'month'});return service.createTenant(root,{productId,slug,name:slug,ownerUserId,planId:plan._id,subscription:{status:'active',validUntil:Date.now()+86400000,priceMinor:500,currency:'INR',interval:'month'},settings:{branding:{displayName:slug}},roles:{}})};
 const a=await create('restaurant','alpha',owner._id),b=await create('restaurant','beta',owner._id),c=await create('school','gamma',other._id);
 const policy={productScope:'selected',products:['restaurant'],sections:{
 clients:grant({scope:'selected',ids:[a.id,b.id,c.id],denyIds:[b.id],actions:['view','edit','export'],denyActions:['export'],readFields:['id','name','revision','status'],writeFields:['name'],conditions:[{field:'status',op:'eq',value:'active'}]}),
 subscriptions:grant({actions:['view','edit'],readFields:['id','name','priceMinor','revision'],writeFields:['priceMinor'],actionConditions:{edit:[{field:'priceMinor',op:'lte',value:1000}]}}),
 users:grant({readFields:['id','name']}),
 features:grant({scope:'assigned',assignedIds:[a.id],readFields:['id','features']}),
 configuration:grant({scope:'none'}),
 products:grant({readFields:['id']}),
 plans:grant({scope:'conditional',conditions:[{field:'priceMinor',op:'lte',value:1000}],readFields:['id','name']})
 }};
 const view=await d.createAdmin(root,{name:'Sales',email:'sales@example.test',password:pw,policy});const user=await store.findUser(view.id);
 return {store,service,d,auth,root,owner,other,a,b,c,policy,view,user};
}
test('delegated policies filter rows, products and columns; deny actions and fields; no root impersonation',async()=>{
 const {d,store,service,user,root,owner,a,b,c}=await fixture();
 assert.deepEqual((await d.listRows(user,'clients')).rows,[{id:a.id,name:'alpha',revision:1,status:'active'}]);
 await assert.rejects(d.detail(user,'clients',b.id),/NOT_FOUND/);await assert.rejects(d.detail(user,'clients',c.id),/NOT_FOUND/);
 await assert.rejects(d.listRows(user,'clients',{action:'export'}),/ACTION_DENIED/);
 assert.equal((await d.listRows(user,'users')).rows.length,1);assert.deepEqual((await d.listRows(user,'users')).rows[0],{id:owner._id,name:owner.name});
 assert.deepEqual((await d.listRows(user,'products')).rows,[{id:'restaurant'}]);
 assert.equal((await d.listRows(user,'features')).rows.length,1);
 assert.equal((await d.listRows(user,'subscriptions')).rows.length,2);
 assert.equal((await d.listRows(user,'plans')).rows.length,2);
 await assert.rejects(d.listRows(user,'configuration'),/ACTION_DENIED/);
 await assert.rejects(service.tenants(user),/FORBIDDEN/);await assert.rejects(d.admins(user),/FORBIDDEN/);
 await assert.rejects(d.edit(user,'clients',a.id,{revision:1,changes:{status:'suspended'}}),/FIELD_DENIED/);
 await assert.rejects(d.edit(user,'clients',b.id,{revision:1,changes:{name:'blocked'}}),/NOT_FOUND/);
 await assert.rejects(d.edit(user,'subscriptions',a.id,{revision:1,changes:{priceMinor:1001}}),/TARGET_SCOPE_DENIED/);
 const updated=await d.edit(user,'clients',a.id,{revision:1,changes:{name:'Renamed'}});assert.equal(updated.name,'Renamed');assert.equal(updated.subscription,undefined);
 await assert.rejects(d.edit(user,'clients',a.id,{revision:1,changes:{name:'stale'}}),/REVISION_CONFLICT/);
 assert.equal((await store.findTenant(b.id)).name,'beta');
 const sub=await d.edit(user,'subscriptions',a.id,{revision:2,changes:{priceMinor:900}});assert.equal(sub.priceMinor,900);assert.equal(sub.subscriptionStatus,undefined);
 assert.equal((await store.findTenant(a.id)).subscription.status,'active');
 assert.equal((await d.preview(root,user._id,'clients',0)).rows[0].name,'Renamed');
});
test('policy changes revoke sessions, retain version history and fail closed on new/unknown permissions',async()=>{
 const {d,auth,root,user,view,policy,a}=await fixture();
 const login=await auth.login({email:user.email,password:pw});assert.equal(login.user.platformRole,'platform_admin');assert.equal(login.user.adminPolicy,undefined);
 await auth.authenticate(login.accessToken);
 await assert.rejects(d.updateAdmin(user,user._id,{revision:1,policy}),/FORBIDDEN/);
 await assert.rejects(d.updateAdmin(root,root._id,{revision:1,status:'disabled'}),/NOT_FOUND/);
 const revised=await d.updateAdmin(root,user._id,{revision:view.revision,policy:{...policy,sections:{}}});assert.equal(revised.revision,2);
 await assert.rejects(auth.authenticate(login.accessToken),/AUTH_REQUIRED/);await assert.rejects(auth.refresh({refreshToken:login.refreshToken}),/INVALID_SESSION/);
 await assert.rejects(d.edit(user,'clients',a.id,{revision:1,changes:{name:'stale'}}),/AUTH_REQUIRED/);
 const next=await auth.login({email:user.email,password:pw});assert.deepEqual(d.access((await auth.authenticate(next.accessToken)).user),{sections:[]});
 assert.equal((await d.history(root,user._id)).length,2);
 assert.throws(()=>validatePolicy({...policy,sections:{new_section:grant()}}),/UNKNOWN_SECTION/);
 assert.throws(()=>validatePolicy({...policy,sections:{clients:grant({readFields:['passwordHash']})}}));
 assert.throws(()=>validatePolicy({...policy,sections:{clients:grant({actions:['delete']})}}));
 assert.throws(()=>validatePolicy({...policy,sections:{clients:grant({conditions:[{field:'name',op:'eq',value:{$ne:'x'}}]})}}));
 const expired=await d.updateAdmin(root,user._id,{revision:2,policy:{...policy,expiresAt:Date.now()-1}});
 assert.equal(expired.revision,3);await assert.rejects(auth.login({email:user.email,password:pw}),/ADMIN_ACCESS_EXPIRED/);
});
test('HTTP separates delegated routes and root management, rejects direct record ID and export bypasses',async t=>{
 const {store,auth,user,root,a,b}=await fixture();
 const app=require('../server').createApp({core:require('../src/core/http').makeCoreHttp(store)});
 app.listen(0,'127.0.0.1');await require('node:events').once(app,'listening');t.after(()=>new Promise(r=>app.close(r)));
 const base='http://127.0.0.1:'+app.address().port+'/api/v1/core';
 const login=await auth.login({email:user.email,password:pw}),adminLogin=await auth.login({email:root.email,password:pw});
 const req=async(path,token,method='GET',body)=>{const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};};
 const token=login.accessToken;
 assert.equal((await req('/admin/tenants',token)).status,403);
 assert.equal((await req('/admin/platform-admins',token)).status,403);
 assert.equal((await req('/admin/tenants/'+a.id+'/config/draft',token)).status,403);
 assert.equal((await req('/delegated/clients/'+b.id,token)).status,404);
 assert.equal((await req('/delegated/clients?action=export',token)).status,403);
 assert.equal((await req('/delegated/clients/'+a.id,token,'PATCH',{revision:1,changes:{name:'Updated over HTTP'}})).status,200);
 assert.equal((await req('/admin/platform-admins',adminLogin.accessToken)).data[0].id,user._id);
 assert.equal((await req('/admin/platform-admins/'+user._id+'/preview?section=clients',adminLogin.accessToken)).data.rows.length,1);
});
