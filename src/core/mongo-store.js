'use strict';
const {ensureCoreIndexes}=require('./tenant-store');
const {CoreError}=require('./validation');
const {loadModules}=require('./catalog');
async function initIndexes(db){
  await ensureCoreIndexes(db);
  await db.collection('users').createIndex({email:1},{unique:true,name:'unique_email'});
  await db.collection('sessions').createIndex({accessHash:1},{unique:true,name:'unique_access_hash'});
  await db.collection('sessions').createIndex({refreshHash:1},{unique:true,name:'unique_refresh_hash'});
  await db.collection('sessions').createIndex({absoluteExpiresAt:1},{expireAfterSeconds:0,name:'session_ttl'});
  await db.collection('plans').createIndex({productId:1,slug:1},{unique:true,name:'unique_plan_slug'});
  await db.collection('audit_events').createIndex({createdAt:-1,_id:-1},{name:'audit_time'});
  await db.collection('memberships').createIndex({tenantId:1,role:1},{name:'tenant_roles'});
  await db.collection('config_versions').createIndex({tenantId:1,tenantRevision:-1},{unique:true,name:'tenant_config_revision'});
  try{await db.createCollection('config_drafts');}catch(e){if(e.code!==48)throw e;}
  await db.collection('form_records').createIndex({tenantId:1,module:1,formKey:1,_id:1},{name:'tenant_module_forms'});
  await db.collection('workflow_runs').createIndex({tenantId:1,module:1,_id:1},{name:'tenant_workflows'});
  await db.collection('notification_events').createIndex({tenantId:1,module:1,recipientRole:1,_id:1},{name:'tenant_notifications'});
  await db.collection('module_registry').createIndex({productId:1,key:1},{unique:true,name:'product_module_key'});
  await db.collection('attachments').createIndex({tenantId:1},{name:'tenant_attachment_quota'});
  await db.collection('attachments').createIndex({expiresAt:1},{expireAfterSeconds:0,name:'unlinked_attachment_ttl'});
}
function mongoStore(client,dbName='saryuit_core',session){
  const db=client.db(dbName),c=n=>db.collection(n),o=session?{session}:{};
  const byId=(n,id)=>c(n).findOne({_id:id},o);
  const insert=async(n,doc)=>{await c(n).insertOne(doc,o);return doc;};
  const list=(n,filter={},limit=100)=>c(n).find(filter,o).sort({_id:1}).limit(limit).toArray();
  const update=async(n,id,revision,changes)=>{
    const doc=await c(n).findOneAndUpdate({_id:id,revision},{$set:changes,$inc:{revision:1}},{...o,returnDocument:'after'});
    if(!doc)throw new CoreError(409,'REVISION_CONFLICT');return doc;
  };
  const runtimeFilter=(tenantId,module,q={})=>{
    const f={tenantId,module};if(q.branch)f.branch=q.branch;else if(q.branches)f.branch={$in:q.branches};
    if(q.formKey)f.formKey=q.formKey;if(q.recipientRole)f.recipientRole=q.recipientRole;if(q.after)f._id={$gt:q.after};
    if(q.from||q.to)f.createdAt={...(q.from?{$gte:q.from}:{}),...(q.to?{$lte:q.to}:{})};
    for(const [k,x] of Object.entries(q.filters||{}))f['values.'+k]=x;return f;
  };
  const runtimeUpdate=async(n,tenantId,id,revision,changes)=>{const d=await c(n).findOneAndUpdate({_id:id,tenantId,revision},{$set:changes,$inc:{revision:1}},{...o,returnDocument:'after'});if(!d)throw new CoreError(409,'REVISION_CONFLICT');return d;};
  return {
    async init(){await initIndexes(db);loadModules(await c('module_registry').find({}).limit(271).toArray());},
    async atomic(fn){if(session)return fn(this);return client.withSession(s=>s.withTransaction(()=>fn(mongoStore(client,dbName,s))));},
    findUserByEmail:email=>c('users').findOne({email},o),findUser:id=>byId('users',id),
    createUser:doc=>insert('users',doc),
    listUsers:after=>list('users',after?{_id:{$gt:after}}:{}),updateUser:(id,revision,changes)=>update('users',id,revision,changes),
    createSession:doc=>insert('sessions',doc),
    findSession:(accessHash,now)=>c('sessions').findOne({accessHash,accessExpiresAt:{$gt:now},absoluteExpiresAt:{$gt:now}},o),
    rotateSession:(refreshHash,now,changes)=>c('sessions').findOneAndUpdate({refreshHash,refreshExpiresAt:{$gt:now},absoluteExpiresAt:{$gt:now}},{$set:changes},{...o,returnDocument:'after'}),
    revokeSession:id=>c('sessions').deleteOne({_id:id},o),
    revokeUserSessions:userId=>c('sessions').deleteMany({userId},o),
    listPlans:(after)=>list('plans',after?{_id:{$gt:after}}:{}),findPlan:id=>byId('plans',id),
    createPlan:doc=>insert('plans',doc),updatePlan:(id,revision,changes)=>update('plans',id,revision,changes),
    listTenants:(after)=>list('tenants',after?{_id:{$gt:after}}:{}),findTenant:id=>byId('tenants',id),
    createTenant:doc=>insert('tenants',doc),updateTenant:(id,revision,changes)=>update('tenants',id,revision,changes),
    findMembership:(tenantId,userId)=>c('memberships').findOne({tenantId,userId},o),
    listMemberships:userId=>list('memberships',{userId,status:'active'}),
    listTenantMembers:(tenantId,after)=>list('memberships',{tenantId,...(after?{_id:{$gt:after}}:{})}),
    countRole:(tenantId,role)=>c('memberships').countDocuments({tenantId,role,status:'active'},o),
    createMembership:doc=>insert('memberships',doc),
    updateMembership:(id,revision,changes)=>update('memberships',id,revision,changes),
    createDomain:doc=>insert('domains',doc),listDomains:tenantId=>list('domains',{tenantId}),
    findDomain:(tenantId,id)=>c('domains').findOne({_id:id,tenantId},o),
    async updateDomain(tenantId,id,expected,changes){const d=await c('domains').findOneAndUpdate({_id:id,tenantId,...(expected?{'verification.value':expected}:{verification:{$exists:false}})},{$set:changes},{...o,returnDocument:'after'});if(!d)throw new CoreError(409,'DOMAIN_VERIFICATION_CONFLICT');return d;},
    createRegistryModule:doc=>insert('module_registry',doc),
    rememberConfig:doc=>c('config_versions').updateOne({_id:doc._id},{$setOnInsert:doc},{...o,upsert:true}),
    listConfigVersions:(tenantId,before)=>c('config_versions').find({tenantId,...(before?{tenantRevision:{$lt:before}}:{})},o).sort({tenantRevision:-1}).limit(20).toArray(),
    findConfigVersion:(tenantId,r)=>c('config_versions').findOne({tenantId,tenantRevision:r},o),
    findConfigDraft:tenantId=>byId('config_drafts',tenantId),
    async saveConfigDraft(doc,expected){if(expected===0){try{return await insert('config_drafts',doc);}catch(e){if(e.code===11000)throw new CoreError(409,'DRAFT_CONFLICT');throw e;}}return update('config_drafts',doc._id,expected,{baseRevision:doc.baseRevision,config:doc.config,updatedAt:doc.updatedAt,actorId:doc.actorId});},
    async removeConfigDraft(tenantId,revision){const r=await c('config_drafts').deleteOne({_id:tenantId,revision},o);if(!r.deletedCount)throw new CoreError(409,'DRAFT_CONFLICT');},
    async lockRuntime(id,revision){const r=await c('tenants').updateOne({_id:id,revision},{$inc:{runtimeEpoch:1}},o);if(!r.matchedCount)throw new CoreError(409,'REVISION_CONFLICT');},
    createFormRecord:doc=>insert('form_records',doc),findFormRecord:(tenantId,id)=>c('form_records').findOne({_id:id,tenantId},o),
    countFormRecords:(tenantId,module)=>c('form_records').countDocuments({tenantId,module},o),
    listFormRecords:(id,module,q)=>list('form_records',runtimeFilter(id,module,q),q.limit),
    updateFormRecord:(id,rid,revision,changes)=>runtimeUpdate('form_records',id,rid,revision,changes),
    createWorkflowRun:doc=>insert('workflow_runs',doc),findWorkflowRun:(id,rid)=>c('workflow_runs').findOne({_id:rid,tenantId:id},o),
    listWorkflowRuns:(id,module,q)=>list('workflow_runs',runtimeFilter(id,module,q),q.limit),
    updateWorkflowRun:(id,rid,revision,changes)=>runtimeUpdate('workflow_runs',id,rid,revision,changes),
    createNotification:doc=>insert('notification_events',doc),listNotifications:(id,module,q)=>list('notification_events',runtimeFilter(id,module,q),q.limit),
    findNotification:(id,nid)=>c('notification_events').findOne({_id:nid,tenantId:id},o),updateNotification:(id,nid,revision,changes)=>runtimeUpdate('notification_events',id,nid,revision,changes),
    createAttachment:doc=>insert('attachments',doc),findAttachment:(id,aid)=>c('attachments').findOne({_id:aid,tenantId:id},o),
    async attachmentBytes(id){const rows=await c('attachments').aggregate([{$match:{tenantId:id}},{$group:{_id:null,total:{$sum:'$size'}}}],o).toArray();return rows[0]?.total||0;},
    async claimAttachment(id,aid,recordId){const d=await c('attachments').findOneAndUpdate({_id:aid,tenantId:id,linkedRecordId:null,expiresAt:{$gt:new Date()}},{$set:{linkedRecordId:recordId,linkedAt:new Date()},$unset:{expiresAt:''}},{...o,returnDocument:'after'});if(!d)throw new CoreError(409,'ATTACHMENT_CONFLICT');return d;},
    addAudit:doc=>insert('audit_events',doc),
    listAudit:(after)=>list('audit_events',after?{_id:{$gt:after}}:{})
  };
}
module.exports={mongoStore,initIndexes};
