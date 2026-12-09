'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {memoryStore}=require('./helpers/memory-store.cjs');
const {seedDemo}=require('../src/core/demo-seed');
const {demoActor,makeRuntime}=require('../src/core/runtime');
const {newUser}=require('../src/core/auth');
test('demo seed: two per registered product, isolated sample workflows, history and repeat safety',async()=>{
 const store=memoryStore();
 const admin=await store.createUser(newUser({email:'admin@example.test',name:'Admin',passwordHash:'fixture-only',platformRole:'superadmin'}));
 const opts={passwordHasher:async()=> 'fixture-only-hash'};
 const first=await seedDemo(store,admin,opts);assert.equal(first.length,18);assert.equal(first.filter(x=>x.status==='created').length,18);
 const state=store.snapshot();assert.equal(state.tenants.length,18);assert.equal(state.plans.length,18);assert.equal(state.memberships.length,72);assert.equal(state.users.length,73);assert.equal(state.formRecords.length,54);assert.equal(state.workflowRuns.length,36);assert.equal(state.versions.length,36);
 assert.equal(state.workflowRuns.filter(x=>x.state==='approved').length,18);
 assert.equal(state.workflowRuns.filter(x=>x.state==='pending').length,18);
 assert.ok(state.tenants.every(t=>t.demo===true));assert.ok(state.notifications.every(n=>['available','sandbox'].includes(n.status)));
 const second=await seedDemo(store,admin,opts);assert.equal(second.filter(x=>x.status==='existing').length,18);assert.deepEqual(store.snapshot(),state);
 const id='demo-tenant-restaurant-1',user='demo-user-restaurant-1-staff';
 const actor=await demoActor(store,admin,id,user),runtime=makeRuntime(store);
 const rows=await runtime.records(actor,id,{module:'billing'});assert.equal(rows.length,3);assert.ok(rows.every(r=>r.values.amount===undefined));
 await assert.rejects(demoActor(store,admin,id,'demo-user-school-1-staff'),/DEMO_MEMBER_REQUIRED/);
 await assert.rejects(demoActor(store,actor,id,user),/FORBIDDEN/);
 await assert.rejects(demoActor(store,admin,'not-demo',user),/DEMO_TENANT_REQUIRED/);
});
test('demo seed refuses a non-demo ID collision without modifying existing records',async()=>{
 const store=memoryStore(),admin=await store.createUser(newUser({email:'admin@example.test',name:'Admin',passwordHash:'fixture',platformRole:'superadmin'}));
 await store.createTenant({_id:'demo-tenant-company-1',name:'Real client',demo:false});
 const before=store.snapshot();
 await assert.rejects(seedDemo(store,admin,{passwordHasher:async()=> 'fixture'}),/DEMO_ID_COLLISION/);assert.deepEqual(store.snapshot(),before);
});
