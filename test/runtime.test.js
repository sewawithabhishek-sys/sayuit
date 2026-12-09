'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {memoryStore}=require('./helpers/memory-store.cjs');
const {makeService}=require('../src/core/service');
const {makeRuntime}=require('../src/core/runtime');
const {newUser,hashPassword}=require('../src/core/auth');
const {validateExtensions}=require('../src/core/v2-definitions');
const {authorize}=require('../src/core/access');
const {randomUUID}=require('node:crypto');
const moduleId='billing';
const settings={
 branding:{displayName:'Demo brand',theme:'dark',whiteLabel:true},
 workflows:[{module:moduleId,key:'approval',label:'Approval',enabled:true,steps:[{label:'Manager',approvalRole:'manager'},{label:'Owner',approvalRole:'owner'}]}],
 businessRules:[{module:moduleId,key:'approval_rule',label:'Large order',enabled:true,condition:{field:'amount',op:'gt',value:100},action:{type:'require_approval',value:'approval'}},{module:moduleId,key:'restriction',label:'Limit',enabled:true,condition:{field:'amount',op:'gt',value:1000},action:{type:'restrict',value:'Limit exceeded'}}],
 engine:{
  forms:[{key:'order',label:'Order',module:moduleId,enabled:true,fields:[
   {key:'reference',label:'Reference',type:'text',required:true,minLength:2,maxLength:30},
   {key:'amount',label:'Amount',type:'number',required:true,min:0,max:2000},
   {key:'vip',label:'VIP',type:'boolean',required:false,defaultValue:false},
   {key:'email',label:'VIP email',type:'email',required:true,visibleWhen:{field:'vip',op:'eq',value:true}}
  ]}],
  accessPolicies:[{role:'staff',module:moduleId,actions:['form.read','form.submit','workflow.read','notification.read'],branches:['main'],readFields:['reference','vip'],writeFields:['reference','amount','vip','email']}],
  featureLimits:{billing:2},
  reports:[{key:'summary',module:moduleId,label:'Summary',formKey:'order',columns:['reference','amount'],sum:['amount'],sortBy:'amount',descending:true,groupBy:'reference'}],
  templates:[{key:'receipt',module:moduleId,label:'Receipt',type:'receipt',body:'{{business_name}} {{reference}} {{amount}}',numberPrefix:'receipt'}],
  notifications:[{key:'submitted',label:'New order',module:moduleId,enabled:true,event:'form.submitted',channel:'email',recipientRole:'owner',body:'New {{reference}}'},{key:'approved',label:'Approved',module:moduleId,enabled:true,event:'workflow.approved',channel:'in_app',recipientRole:'staff',body:'Approved {{reference}}'}]
 }
};
async function fixture(){
 const store=memoryStore(),service=makeService(store),runtime=makeRuntime(store);
 const passwordHash=await hashPassword(randomUUID()+randomUUID());
 const user=async(role,platformRole='user')=>store.createUser(newUser({email:role+'@example.test',name:role,passwordHash,platformRole}));
 const admin=await user('admin','superadmin'),owner=await user('owner'),manager=await user('manager'),staff=await user('staff'),other=await user('other');
 const plan=await service.createPlan(admin,{productId:'restaurant',slug:'runtime',name:'Runtime plan',features:{billing:true},priceMinor:0,currency:'INR',interval:'month'});
 const t=await service.createTenant(admin,{productId:'restaurant',slug:'runtime-a',name:'A',ownerUserId:owner._id,planId:plan._id,subscription:{status:'active',validUntil:Date.now()+86400000},settings,roles:{}});
 await service.addMember(admin,t.id,{userId:manager._id,role:'manager'});await service.addMember(admin,t.id,{userId:staff._id,role:'staff'});
 const b=await service.createTenant(admin,{productId:'restaurant',slug:'runtime-b',name:'B',ownerUserId:other._id,planId:plan._id,subscription:{status:'active',validUntil:Date.now()+86400000},settings,roles:{}});
 return {store,service,runtime,admin,owner,manager,staff,other,t,b};
}
const submission=(requestId,values,branch='main')=>({module:moduleId,formKey:'order',branch,requestId,values});
test('runtime: form validation, field projection, tenant isolation, idempotency, approval and quota',async()=>{
 const {store,runtime,owner,staff,manager,other,t,b}=await fixture();
 await assert.rejects(runtime.submit(other,t.id,submission('unauthorized',{reference:'X1',amount:1})),/MEMBERSHIP_REQUIRED/);
 await assert.rejects(runtime.submit(staff,t.id,submission('branch',{reference:'X1',amount:1},'other')),/ACTION_DENIED/);
 await assert.rejects(runtime.submit(staff,t.id,submission('missing',{reference:'X1'})),/REQUIRED_FIELD/);
 await assert.rejects(runtime.submit(staff,t.id,submission('hidden',{reference:'X1',amount:1,email:'staff@example.test'})),/HIDDEN_FIELD_VALUE/);
 await assert.rejects(runtime.submit(staff,t.id,submission('vip',{reference:'X1',amount:1,vip:true})),/REQUIRED_FIELD/);
 await assert.rejects(runtime.submit(staff,t.id,submission('restricted',{reference:'X1',amount:1500})),/BUSINESS_RULE_RESTRICTION/);
 assert.equal(store.snapshot().formRecords.length,0);
 const body=submission('order-a',{reference:'X1',amount:200});
 const a=await runtime.submit(staff,t.id,body);assert.equal(a.state,'pending');assert.equal(a.values.amount,undefined);assert.equal(a.values.vip,false);
 assert.equal((await runtime.submit(staff,t.id,body))._id,a._id);
 await assert.rejects(runtime.submit(staff,t.id,{...body,values:{reference:'X1',amount:250}}),/IDEMPOTENCY_CONFLICT/);
 const wid=a.workflowIds[0];assert.equal(store.snapshot().workflowRuns.length,1);
 await assert.rejects(runtime.decide(staff,t.id,wid,{revision:1,decision:'approve',requestId:'denied'}),/ACTION_DENIED/);
 await assert.rejects(runtime.decide(owner,t.id,wid,{revision:1,decision:'approve',requestId:'wrong-role'}),/APPROVAL_ROLE_REQUIRED/);
 await assert.rejects(runtime.decide(other,b.id,wid,{revision:1,decision:'approve',requestId:'cross'}),/NOT_FOUND/);
 const first=await runtime.decide(manager,t.id,wid,{revision:1,decision:'approve',requestId:'manager-first'});assert.equal(first.state,'pending');
 assert.equal((await runtime.decide(manager,t.id,wid,{revision:1,decision:'approve',requestId:'manager-first'})).revision,2);
 const last=await runtime.decide(owner,t.id,wid,{revision:2,decision:'approve',requestId:'owner-final'});assert.equal(last.state,'approved');
 assert.equal((await runtime.records(owner,t.id,{module:moduleId}))[0].state,'approved');
 assert.equal((await runtime.notifications(owner,t.id,{module:moduleId}))[0].status,'sandbox');
 assert.equal((await runtime.notifications(staff,t.id,{module:moduleId}))[0].status,'available');
 assert.equal((await runtime.records(other,b.id,{module:moduleId})).length,0);
 await runtime.submit(owner,t.id,submission('order-b',{reference:'X2',amount:10},'west'));
 assert.equal((await runtime.records(staff,t.id,{module:moduleId})).length,1);
 await assert.rejects(runtime.submit(owner,t.id,submission('order-c',{reference:'X3',amount:1})),/FEATURE_QUOTA_EXCEEDED/);
 assert.equal(store.snapshot().formRecords.length,2);
});
test('runtime: authorized reports, exports, template preview and configuration controls',async()=>{
 const {service,runtime,owner,staff,admin,t}=await fixture();
 const a=await runtime.submit(owner,t.id,submission('report-a',{reference:'=2+2',amount:20}));
 await runtime.submit(owner,t.id,submission('report-b',{reference:'B1',amount:30}));
 const result=await runtime.report(owner,t.id,{module:moduleId,key:'summary'});
 assert.equal(result.totals.amount,50);assert.equal(result.rows[0].amount,30);assert.match(result.csv,/'=2\+2/);
 assert.equal((await runtime.report(owner,t.id,{module:moduleId,key:'summary',filters:{reference:'B1'}})).totals.amount,30);
 await assert.rejects(runtime.report(staff,t.id,{module:moduleId,key:'summary'}),/ACTION_DENIED/);
 const preview=await runtime.render(owner,t.id,{module:moduleId,key:'receipt',recordId:a._id});
 assert.equal(preview.text,'Demo brand =2+2 20');assert.equal(preview.preview,true);
 const conf=await service.tenant(admin,t.id);
 await service.updateTenant(admin,t.id,{revision:conf.revision,featureOverrides:{billing:false}});
 await assert.rejects(runtime.records(owner,t.id,{module:moduleId}),/FEATURE_DISABLED/);
});
test('runtime definitions reject unsafe references and values',()=>{
 const bad={...settings.engine,forms:[{...settings.engine.forms[0],fields:[{key:'first',label:'First',type:'text',required:false,visibleWhen:{field:'first',op:'eq',value:'x'}}]}]};
 assert.throws(()=>validateExtensions('restaurant',bad),/INVALID_VISIBILITY_REFERENCE/);
 assert.throws(()=>validateExtensions('restaurant',{templates:[{...settings.engine.templates[0],body:'{{constructor}}'}]}),/UNKNOWN_TEMPLATE_VARIABLE/);
 assert.throws(()=>validateExtensions('restaurant',{accessPolicies:[{role:'staff',module:'billing',actions:['execute_code']}]}));
});
test('subscription grace applies only to an active, bounded subscription',()=>{
 const now=Date.now(),t={id:'tenant',productId:'restaurant',status:'active',subscription:{status:'active',validUntil:now-1,graceUntil:now+1000},planFeatures:{billing:true},featureOverrides:{}};
 const input={identity:{userId:'owner'},tenant:t,membership:{tenantId:'tenant',userId:'owner',productId:'restaurant',role:'owner',status:'active'},permission:'feature.read',feature:'billing',now};
 assert.ok(authorize(input));assert.throws(()=>authorize({...input,tenant:{...t,subscription:{...t.subscription,status:'suspended'}}}),/SUBSCRIPTION_REQUIRED/);
 assert.throws(()=>authorize({...input,now:now+1001}),/SUBSCRIPTION_REQUIRED/);
});

test('attachments enforce file type, field and tenant scope, single claim, and protected reads',async()=>{
 const {store,service,runtime,admin,owner,staff,other,t,b}=await fixture();
 const conf=await service.tenant(admin,t.id),s=structuredClone(conf.settings);
 s.engine.forms[0].fields.push({key:'attachment',label:'Attachment',type:'file',required:false});
 s.engine.accessPolicies[0].writeFields.push('attachment');
 await service.updateTenant(admin,t.id,{revision:conf.revision,settings:s});
 const data=Buffer.from('%PDF-1.4\n harmless test fixture\n').toString('base64');
 const input={module:moduleId,formKey:'order',fieldKey:'attachment',branch:'main',requestId:'file-one',name:'fixture.pdf',mime:'application/pdf',data};
 await assert.rejects(runtime.uploadAttachment(staff,t.id,{...input,name:'fixture.exe'}),/INVALID_ATTACHMENT_EXTENSION/);
 await assert.rejects(runtime.uploadAttachment(staff,t.id,{...input,data:Buffer.from('not a pdf').toString('base64')}),/INVALID_ATTACHMENT_CONTENT/);
 await assert.rejects(runtime.uploadAttachment(staff,t.id,{...input,branch:'west'}),/ACTION_DENIED/);
 const a=await runtime.uploadAttachment(staff,t.id,input);assert.equal(a.size,Buffer.from(data,'base64').length);assert.equal(a.data,undefined);
 assert.equal((await runtime.uploadAttachment(staff,t.id,input)).id,a.id);
 await assert.rejects(runtime.uploadAttachment(staff,t.id,{...input,name:'different.pdf'}),/IDEMPOTENCY_CONFLICT/);
 await assert.rejects(runtime.getAttachment(owner,t.id,{id:a.id}),/ATTACHMENT_DENIED/);
 await assert.rejects(runtime.submit(other,b.id,submission('crossfile',{reference:'X1',amount:10,attachment:a.id})));
 await assert.rejects(runtime.submit(owner,t.id,submission('steal',{reference:'X1',amount:10,attachment:a.id})),/ATTACHMENT_DENIED/);
 const body=submission('with-file',{reference:'X1',amount:10,attachment:a.id});
 const record=await runtime.submit(staff,t.id,body);assert.equal(record.values.attachment,undefined);
 assert.equal((await runtime.submit(staff,t.id,body))._id,record._id);
 assert.equal((await runtime.getAttachment(owner,t.id,{id:a.id})).data,data);
 await assert.rejects(runtime.getAttachment(staff,t.id,{id:a.id}),/ACTION_DENIED/);
 await assert.rejects(runtime.getAttachment(other,b.id,{id:a.id}),/NOT_FOUND/);
 await assert.rejects(runtime.submit(staff,t.id,submission('reuse',{reference:'X2',amount:20,attachment:a.id})),/ATTACHMENT_DENIED/);
 assert.equal(store.snapshot().attachments[0].linkedRecordId,record._id);
 assert.equal(store.snapshot().attachments[0].expiresAt,undefined);
});
test('sandbox adapter simulates demo failure and retries exactly once with role and revision checks',async()=>{
 const {store,service,runtime,admin,owner,staff,other,t,b}=await fixture();
 const conf=await service.tenant(admin,t.id),s=structuredClone(conf.settings);
 s.engine.notifications[0].sandboxFailOnce=true;
 const next=await service.updateTenant(admin,t.id,{revision:conf.revision,settings:s});
 await store.updateTenant(t.id,next.revision,{demo:true});
 await runtime.submit(owner,t.id,submission('retry-notice',{reference:'X1',amount:10}));
 const [n]=await runtime.notifications(owner,t.id,{module:moduleId});
 assert.equal(n.status,'failed');assert.equal(n.attempts,1);assert.equal(n.adapter,'sandbox_email');
 const body={revision:1,requestId:'retry-one'};
 await assert.rejects(runtime.retryNotification(staff,t.id,n._id,body),/ACTION_DENIED/);
 await assert.rejects(runtime.retryNotification(other,b.id,n._id,body),/NOT_FOUND/);
 const done=await runtime.retryNotification(owner,t.id,n._id,body);assert.equal(done.status,'sandbox');assert.equal(done.attempts,2);
 assert.equal((await runtime.retryNotification(owner,t.id,n._id,body)).attempts,2);
 await assert.rejects(runtime.retryNotification(owner,t.id,n._id,{revision:2,requestId:'retry-two'}),/NOTIFICATION_RETRY_CONFLICT/);
 assert.equal(store.snapshot().notifications[0].history.length,2);
});

test('authenticated HTTP demo runtime and attachment upload routes preserve access boundaries',async t=>{
 const store=memoryStore(),service=makeService(store),pass='fixture-admin-password-2026';
 const admin=await store.createUser(newUser({email:'admin@fixture.test',name:'Admin',passwordHash:await hashPassword(pass),platformRole:'superadmin'}));
 await require('../src/core/demo-seed').seedDemo(store,admin,{passwordHasher:async()=> 'fixture-only'});
 const tid='demo-tenant-restaurant-1',as='demo-user-restaurant-1-owner',conf=await service.tenant(admin,tid),s=structuredClone(conf.settings);
 s.engine.forms[0].fields.push({key:'file',label:'File',type:'file',required:false});
 await service.updateTenant(admin,tid,{revision:conf.revision,settings:s});
 const app=require('../server').createApp({core:require('../src/core/http').makeCoreHttp(store)});
 app.listen(0,'127.0.0.1');await require('node:events').once(app,'listening');t.after(()=>new Promise(r=>app.close(r)));
 const base='http://127.0.0.1:'+app.address().port+'/api/v1/core';
 async function request(path,token,body){const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {status:res.status,data:await res.json()};}
 const login=await request('/auth/login',null,{email:admin.email,password:pass});assert.equal(login.status,200);const token=login.data.accessToken;
 const path='/admin/tenants/'+tid+'/demo-runtime';
 assert.equal((await request(path+'/definitions?as='+as)).status,401);
 assert.equal((await request(path+'/definitions?as=demo-user-school-1-owner',token)).status,403);
 assert.equal((await request(path+'/definitions?as='+as,token)).status,200);
 const data=Buffer.concat([Buffer.from('%PDF-1.4\n'),Buffer.alloc(40000,32)]).toString('base64');
 const upload=await request(path+'/attachments',token,{as,payload:{module:'billing',formKey:'request',fieldKey:'file',branch:'main',requestId:'http-file',name:'fixture.pdf',mime:'application/pdf',data}});
 assert.equal(upload.status,201);
 const submit=await request(path+'/forms',token,{as,payload:{module:'billing',formKey:'request',branch:'main',requestId:'http-submit',values:{reference:'HTTP',amount:10,file:upload.data.id}}});
 assert.equal(submit.status,200);
 assert.equal((await request(path+'/attachments?as='+as+'&id='+upload.data.id,token)).data.data,data);
 assert.equal((await request('/tenants/'+tid+'/runtime/attachments?id='+upload.data.id,token)).status,403);
 assert.ok(store.snapshot().audit.some(a=>a.action==='attachment.uploaded'&&a.initiatedBy===admin._id&&a.demoSimulation));
});
