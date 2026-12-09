'use strict';
// Opt-in integration verification. Only random, isolated test databases are modified.
const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
const {MongoClient}=require('mongodb');
const {mongoStore}=require('../src/core/mongo-store');
const {makeService}=require('../src/core/service');
const {makeAuth,hashPassword,newUser}=require('../src/core/auth');
const {authorize}=require('../src/core/access');
const {tenantCollection}=require('../src/core/tenant-store');
(async()=>{
  if(!process.env.MONGO_URI)throw new Error('Database configuration required');
  // Atlas Free limits database names to 38 bytes; keep even the longest test name within that limit.
  const prefix='st_'+randomUUID().replace(/-/g,'').slice(0,24);
  const core=prefix+'_core',restaurant=prefix+'_restaurant';
  const client=new MongoClient(process.env.MONGO_URI,{maxPoolSize:4,serverSelectionTimeoutMS:10000});
  const allowedCore=['users','sessions','plans','tenants','memberships','domains','audit_events','config_versions','config_drafts','form_records','workflow_runs','notification_events','module_registry','attachments','admin_policy_versions','admin_templates','delegated_config_requests','admin_security'];
  for(const name of [core,restaurant])assert.ok(Buffer.byteLength(name)<=38,'Atlas test database name too long');
  let completed=false,primaryError;
  try{
    await client.connect();
    const store=mongoStore(client,core);await store.init();console.log('ATLAS_CORE_INDEXES_OK');
    const service=makeService(store),pass=randomUUID()+randomUUID(),passwordHash=await hashPassword(pass);
    const admin=await store.createUser(newUser({email:'admin@example.test',name:'Test admin',passwordHash,platformRole:'superadmin'}));
    const one=await store.createUser(newUser({email:'one@example.test',name:'One',passwordHash}));
    const two=await store.createUser(newUser({email:'two@example.test',name:'Two',passwordHash}));
    const plan=await service.createPlan(admin,{productId:'restaurant',slug:'test',name:'Test plan',features:{billing:true,tables:true},priceMinor:0,currency:'INR',interval:'month'});
    const base={productId:'restaurant',name:'Test restaurant',planId:plan._id,subscription:{status:'trialing',validUntil:Date.now()+600000},settings:{},roles:{}};
    const a=await service.createTenant(admin,{...base,slug:'one',ownerUserId:one._id});
    const b=await service.createTenant(admin,{...base,slug:'two',ownerUserId:two._id,featureOverrides:{tables:false}});
    assert.equal(a.features.tables,true);assert.equal(b.features.tables,false);
    await assert.rejects(service.tenantConfig(one,b.id),/FORBIDDEN/);
    const auth=makeAuth(store);const login=await auth.login({email:one.email,password:pass});const rotated=await auth.refresh({refreshToken:login.refreshToken});
    await assert.rejects(auth.authenticate(login.accessToken),/AUTH_REQUIRED/);
    await auth.logout(rotated.accessToken);console.log('ATLAS_AUTH_ROTATION_OK');
    const sc=async(user,t)=>authorize({identity:{userId:user._id},tenant:await store.findTenant(t.id),membership:await store.findMembership(t.id,user._id),permission:'feature.write',feature:'billing'});
    // Explicit mapping keeps the real product database completely untouched.
    const sandboxClient={db(name){if(name!=='saryuit_restaurant')throw new Error('Unexpected product database');return client.db(restaurant);}};
    const ga=tenantCollection(sandboxClient,await sc(one,a),'billing_test');
    const gb=tenantCollection(sandboxClient,await sc(two,b),'billing_test');
    await ga.insertOne({reference:'same',amount:100});await gb.insertOne({reference:'same',amount:200});
    assert.equal((await ga.findOne({reference:'same'})).amount,100);
    assert.equal((await gb.findOne({reference:'same'})).amount,200);
    assert.equal(await ga.findOne({tenantId:b.id}),null);
    assert.equal((await ga.updateOne({tenantId:b.id},{amount:999})).matchedCount,0);
    assert.equal((await gb.findOne({reference:'same'})).amount,200);
    const changed=await service.updateTenant(admin,a.id,{revision:1,featureOverrides:{billing:false}});
    assert.equal(changed.features.billing,false);assert.equal((await service.tenant(admin,b.id)).features.billing,true);
    await assert.rejects(service.updateTenant(admin,a.id,{revision:1,name:'Stale'}),/REVISION_CONFLICT/);
    assert.ok((await store.listAudit()).length>=4);
    console.log('ATLAS_TRANSACTIONS_AND_TENANT_ISOLATION_OK');
    const conf=await service.configDraft(admin,a.id);
    const draft=await service.saveDraft(admin,a.id,{baseRevision:conf.tenantRevision,draftRevision:0,config:{...conf.published,featureOverrides:{billing:true},settings:{businessRules:[{key:'limit',module:'billing',label:'Limit',enabled:true,condition:{field:'amount',op:'gt',value:100},action:{type:'restrict',value:'Limit exceeded'}}]}}});
    assert.equal((await service.tenant(admin,a.id)).features.billing,false);
    assert.equal((await service.previewRules(admin,a.id,{source:'draft',module:'billing',input:{amount:200}})).actions.length,1);
    const request={baseRevision:conf.tenantRevision,draftRevision:draft.revision};
    const publishes=await Promise.allSettled([service.publishDraft(admin,a.id,request),service.publishDraft(admin,a.id,request)]);
    assert.equal(publishes.filter(x=>x.status==='fulfilled').length,1);
    const published=publishes.find(x=>x.status==='fulfilled').value;
    assert.equal(published.features.billing,true);
    assert.equal((await service.configHistory(admin,a.id)).versions.length,3);
    assert.equal((await service.configDraft(admin,b.id)).draft,null);
    const rollback=await service.rollbackConfig(admin,a.id,{revision:published.revision,targetRevision:conf.tenantRevision});
    assert.equal(rollback.features.billing,false);
    assert.equal((await service.tenant(admin,b.id)).features.billing,true);
    assert.equal((await gb.findOne({reference:'same'})).amount,200);
    console.log('ATLAS_CONFIG_VERSION_CONCURRENCY_AND_ROLLBACK_OK');
    // Exercise the complete demo fixture on the same isolated database. No live tenants touched.
    const {seedDemo}=require('../src/core/demo-seed'),{makeRuntime,demoActor}=require('../src/core/runtime');
    const demoOptions={passwordHasher:async()=>passwordHash,onClient:r=>console.log('ATLAS_DEMO',r.status,r.productId,r.id)};
    const seeded=await seedDemo(store,admin,demoOptions);
    assert.equal(seeded.filter(x=>x.status==='created').length,18);
    const db=client.db(core);
    assert.equal(await db.collection('tenants').countDocuments({demo:true}),18);
    assert.equal(await db.collection('form_records').countDocuments(),54);
    assert.equal(await db.collection('workflow_runs').countDocuments({state:'approved'}),18);
    assert.equal(await db.collection('workflow_runs').countDocuments({state:'pending'}),18);
    const again=await seedDemo(store,admin,{...demoOptions,onClient:()=>{}});assert.equal(again.filter(x=>x.status==='existing').length,18);
    assert.equal(await db.collection('form_records').countDocuments(),54);
    const demoId='demo-tenant-restaurant-1',demoOwner=await demoActor(store,admin,demoId,'demo-user-restaurant-1-owner'),runtime=makeRuntime(store);
    const formBody={module:'billing',formKey:'request',branch:'main',requestId:'concurrent-duplicate',values:{reference:'ATLAS-DUP',amount:500}};
    const submissions=await Promise.allSettled([runtime.submit(demoOwner,demoId,formBody),runtime.submit(demoOwner,demoId,formBody)]);
    assert.ok(submissions.some(x=>x.status==='fulfilled'));assert.equal(await db.collection('form_records').countDocuments({tenantId:demoId,requestId:'concurrent-duplicate'}),1);
    const report=await runtime.report(demoOwner,demoId,{module:'billing',key:'summary'});assert.equal(report.rows.length,4);assert.equal(report.totals.amount,1880);
    await assert.rejects(demoActor(store,admin,demoId,'demo-user-school-1-owner'),/DEMO_MEMBER_REQUIRED/);
    console.log('ATLAS_DEMO_SEED_RUNTIME_AND_IDEMPOTENCY_OK');
    const generic=await service.registerModule(admin,'restaurant',{key:'generic_requests',label:'Generic requests',dependencies:['billing']});
    assert.equal(generic.kind,'generic');await store.init();
    assert.deepEqual(require('../src/core/catalog').product('restaurant').features.generic_requests,['billing']);
    const current=await service.tenant(admin,demoId),settings=structuredClone(current.settings);
    settings.engine.forms[0].fields.push({key:'attachment',label:'Attachment',type:'file',required:false});
    settings.engine.forms.push({key:'generic',module:'generic_requests',label:'Generic request',enabled:true,fields:[{key:'reference',label:'Reference',type:'text',required:true}]});
    settings.engine.notifications[0].sandboxFailOnce=true;
    await service.updateTenant(admin,demoId,{revision:current.revision,settings,featureOverrides:{...current.featureOverrides,generic_requests:true}});
    const file=Buffer.from('%PDF-1.4\nIsolated Atlas fixture').toString('base64');
    const attach=await runtime.uploadAttachment(demoOwner,demoId,{module:'billing',formKey:'request',fieldKey:'attachment',branch:'main',requestId:'atlas-file',name:'fixture.pdf',mime:'application/pdf',data:file});
    const linked=await runtime.submit(demoOwner,demoId,{module:'billing',formKey:'request',branch:'main',requestId:'atlas-file-submit',values:{reference:'FILE-TEST',amount:10,attachment:attach.id}});
    assert.equal((await runtime.getAttachment(demoOwner,demoId,{id:attach.id})).data,file);
    assert.equal((await db.collection('attachments').findOne({_id:attach.id})).linkedRecordId,linked._id);
    const notice=(await runtime.notifications(demoOwner,demoId,{module:'billing'})).find(n=>n.status==='failed');
    assert.ok(notice);const retried=await runtime.retryNotification(demoOwner,demoId,notice._id,{revision:notice.revision,requestId:'atlas-retry'});
    assert.equal(retried.status,'sandbox');assert.equal(retried.attempts,2);
    assert.equal((await runtime.submit(demoOwner,demoId,{module:'generic_requests',formKey:'generic',requestId:'atlas-generic',values:{reference:'GENERIC-TEST'}})).state,'accepted');
    let txt=[];const domains=makeService(store,{resolveTxt:async()=>txt});
    const domain=await domains.addDomain(admin,demoId,{hostname:'atlas-fixture.example.test'});txt=[[domain.verification.value]];
    assert.equal((await domains.verifyDomain(admin,demoId,domain._id)).status,'verified');
    console.log('ATLAS_REGISTRY_ATTACHMENT_AND_SANDBOX_RETRY_OK');completed=true;
  }catch(e){
    primaryError=e;console.error('Atlas test failed before cleanup:',e.name,e.code||'', e.name==='AssertionError'?e.message:'');throw e;
  }finally{
    let cleanupOK=true;
    for(const [db,names] of [[core,allowedCore],[restaurant,['billing_test']]]){
      for(const name of names){try{const database=client.db(db);if(await database.listCollections({name},{nameOnly:true}).hasNext())await database.collection(name).drop();}catch(e){if(e.code!==26){cleanupOK=false;console.error('Test collection cleanup failed:',db,name,e.name,e.code||'');}}}
    }
    await client.close();
    if(!cleanupOK&&!primaryError)throw new Error('Test cleanup incomplete');
    if(completed&&cleanupOK)console.log('ATLAS_CORE_INTEGRATION_OK; isolated test collections removed');
  }
})().catch(e=>{console.error('Atlas integration failed:',e.name,e.code||'');process.exitCode=1;});
