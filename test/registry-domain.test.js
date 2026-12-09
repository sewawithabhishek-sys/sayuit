'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {memoryStore}=require('./helpers/memory-store.cjs');
const {makeService}=require('../src/core/service');
const {newUser}=require('../src/core/auth');
const {product,resolveFeatures,loadModules}=require('../src/core/catalog');
test('custom generic module registry is bounded, dependency-aware and reloadable',async()=>{
 const store=memoryStore(),service=makeService(store),admin=await store.createUser(newUser({email:'admin@example.test',name:'Admin',passwordHash:'fixture',platformRole:'superadmin'})),owner=await store.createUser(newUser({email:'owner@example.test',name:'Owner',passwordHash:'fixture'}));
 try{
  await assert.rejects(service.registerModule(owner,'restaurant',{key:'booking_requests',label:'Booking requests',dependencies:['tables']}),/FORBIDDEN/);
  await assert.rejects(service.registerModule(admin,'restaurant',{key:'booking_requests',label:'Booking requests',dependencies:['unknown']}),/INVALID_MODULE_DEPENDENCY/);
  const m=await service.registerModule(admin,'restaurant',{key:'booking_requests',label:'Booking requests',dependencies:['tables']});
  assert.equal(m.kind,'generic');assert.deepEqual(product('restaurant').features.booking_requests,['tables']);
  assert.equal(resolveFeatures('restaurant',{tables:false,booking_requests:true}).booking_requests,false);
  assert.equal(resolveFeatures('restaurant',{tables:true,booking_requests:true}).booking_requests,true);
  await service.registerModule(admin,'restaurant',{key:'booking_reviews',label:'Booking reviews',dependencies:['booking_requests']});
  await assert.rejects(service.registerModule(admin,'restaurant',{key:'booking_requests',label:'Duplicate',dependencies:[]}),/INVALID_OR_DUPLICATE_MODULE/);
  const docs=store.snapshot().registry;loadModules([]);assert.equal(product('restaurant').features.booking_requests,undefined);loadModules([...docs].reverse());assert.deepEqual(product('restaurant').features.booking_reviews,['booking_requests']);
  assert.equal(product('school').features.booking_requests,undefined);
 }finally{loadModules([]);}
});
test('DNS ownership verification checks exact TXT and preserves tenant scope; no routing change',async()=>{
 const store=memoryStore(),admin=await store.createUser(newUser({email:'admin@example.test',name:'Admin',passwordHash:'fixture',platformRole:'superadmin'})),owner=await store.createUser(newUser({email:'owner@example.test',name:'Owner',passwordHash:'fixture'}));
 let answers=[];const service=makeService(store,{resolveTxt:async name=>{assert.equal(name,'_saryu-verify.pos.example.test');return answers}});
 const plan=await service.createPlan(admin,{productId:'restaurant',slug:'test',name:'Plan',features:{billing:true},priceMinor:0,currency:'INR',interval:'month'});
 const input={productId:'restaurant',name:'Client',ownerUserId:owner._id,planId:plan._id,subscription:{status:'active',validUntil:Date.now()+60000},settings:{},roles:{}};
 const a=await service.createTenant(admin,{...input,slug:'client-a'}),b=await service.createTenant(admin,{...input,slug:'client-b'});
 const d=await service.addDomain(admin,a.id,{hostname:'pos.example.test'});
 assert.match(d.verification.value,/^saryu-verification=[a-f0-9]{48}$/);
 await assert.rejects(service.verifyDomain(admin,b.id,d._id),/NOT_FOUND/);
 await assert.rejects(service.verifyDomain(owner,a.id,d._id),/FORBIDDEN/);
 await assert.rejects(service.verifyDomain(admin,a.id,d._id),/DNS_VERIFICATION_PENDING/);
 answers=[[d.verification.value.slice(0,20),d.verification.value.slice(20)]];
 const verified=await service.verifyDomain(admin,a.id,d._id);assert.equal(verified.status,'verified');assert.ok(verified.verifiedAt);assert.equal(verified.routingEnabled,undefined);
 assert.equal((await service.issueDomainChallenge(admin,a.id,d._id)).verification.value,d.verification.value);
});
