'use strict';
// In-memory contract double. Does not replace real MongoDB transaction/concurrency tests.
const {CoreError}=require('../../src/core/validation');
function memoryStore(){
  let data={users:[],sessions:[],plans:[],tenants:[],memberships:[],domains:[],audit:[],versions:[],drafts:[],formRecords:[],workflowRuns:[],notifications:[],registry:[],attachments:[],adminVersions:[],adminTemplates:[],delegatedRequests:[],adminSecurity:[]};
  const clone=x=>structuredClone(x);
  const find=(n,id)=>clone(data[n].find(x=>x._id===id)||null);
  const select=(n,p=()=>true)=>clone(data[n].filter(p));
  const list=(n,after,p=()=>true)=>select(n,x=>p(x)&&(!after||x._id>after)).sort((a,b)=>a._id.localeCompare(b._id)).slice(0,100);
  function unique(n,doc,keys){if(data[n].some(x=>keys.every(k=>x[k]===doc[k]))){const e=new Error('duplicate');e.code=11000;throw e;}}
  function insert(n,doc,keys=['_id']){unique(n,doc,keys);data[n].push(clone(doc));return clone(doc);}
  function update(n,id,revision,changes){const x=data[n].find(x=>x._id===id&&x.revision===revision);if(!x)throw new CoreError(409,'REVISION_CONFLICT');Object.assign(x,clone(changes),{revision:revision+1});return clone(x);}
  function runtimeList(n,id,module,q){return select(n,x=>x.tenantId===id&&x.module===module&&(!q.branch||x.branch===q.branch)&&(q.branch||!q.branches||q.branches.includes(x.branch))&&(!q.formKey||x.formKey===q.formKey)&&(!q.recipientRole||x.recipientRole===q.recipientRole)&&(!q.after||x._id>q.after)&&(!q.from||x.createdAt>=q.from)&&(!q.to||x.createdAt<=q.to)&&Object.entries(q.filters||{}).every(([k,v])=>x.values?.[k]===v)).sort((a,b)=>a._id.localeCompare(b._id)).slice(0,q.limit);}
  const runtimeFind=(n,id,rid)=>select(n,x=>x.tenantId===id&&x._id===rid)[0]||null;
  const runtimeUpdate=(n,id,rid,r,changes)=>{if(!runtimeFind(n,id,rid))throw new CoreError(404,'NOT_FOUND');return update(n,rid,r,changes);};
  const store={
    async atomic(fn){const saved=clone(data);try{return await fn(store);}catch(e){data=saved;throw e;}},
    async findUserByEmail(email){return select('users',x=>x.email===email)[0]||null;},
    async findUser(id){return find('users',id);},
    async createUser(x){return insert('users',x,['email']);},
    async listUsers(after){return list('users',after);},
    async updateUser(id,r,c){return update('users',id,r,c);},
    async listAdminTemplates(after){return list('adminTemplates',after);},async createAdminTemplate(x){return insert('adminTemplates',x);},async updateAdminTemplate(id,r,c){return update('adminTemplates',id,r,c);},async createDelegatedRequest(x){return insert('delegatedRequests',x);},async findDelegatedRequest(id){return find('delegatedRequests',id);},async updateDelegatedRequest(id,r,c){return update('delegatedRequests',id,r,c);},async listDelegatedRequests(filter,{skip=0,limit=100}={}){return select('delegatedRequests',x=>Object.entries(filter).every(([k,v])=>x[k]===v)).sort((a,b)=>a._id.localeCompare(b._id)).slice(skip,skip+limit);},
    async findAdminSecurity(id){return find('adminSecurity',id);},async createAdminSecurity(x){return insert('adminSecurity',x);},async updateAdminSecurity(id,r,c){return update('adminSecurity',id,r,c);},
    async lockAccount(id,r){const a=data.users.find(x=>x._id===id&&x.revision===r&&x.status==='active');if(!a)throw new CoreError(401,'AUTH_REQUIRED');a.authEpoch=(a.authEpoch||0)+1;},async listUserSessions(id,now){return select('sessions',x=>x.userId===id&&x.absoluteExpiresAt>now&&x.refreshExpiresAt>now);},async revokeOwnedSession(id,sid){const n=data.sessions.length;data.sessions=data.sessions.filter(x=>x.userId!==id||x._id!==sid);return data.sessions.length<n;},async listAdminLoginHistory(id){return select('audit',x=>x.actorId===id&&x.action==='admin.login').sort((a,b)=>b.createdAt-a.createdAt).slice(0,50);},
    async listPlatformAdmins(after){return list('users',after,x=>x.platformRole==='platform_admin');},async addAdminPolicyVersion(x){return insert('adminVersions',x);},async listAdminPolicyVersions(id){return select('adminVersions',x=>x.adminId===id).sort((a,b)=>b.revision-a.revision).slice(0,20);},
    async lockAdmin(id,r){const a=data.users.find(x=>x._id===id&&x.revision===r&&x.platformRole==='platform_admin'&&x.status==='active');if(!a)throw new CoreError(401,'AUTH_REQUIRED');a.adminEpoch=(a.adminEpoch||0)+1;},
    async scopedAdminRows(n,filter,{skip=0,limit=101,memberProducts}={}){const {matchesQuery}=require('../../src/core/delegation'),key=n==='audit_events'?'audit':n;return select(key,x=>matchesQuery(x,filter)&&(n!=='users'||memberProducts===undefined||data.memberships.some(m=>m.userId===x._id&&m.status==='active'&&memberProducts.includes(m.productId)))).sort((a,b)=>a._id.localeCompare(b._id)).slice(skip,skip+limit);},
    async createSession(x){return insert('sessions',x);},
    async findSession(hash,now){return select('sessions',x=>x.accessHash===hash&&x.accessExpiresAt>now&&x.absoluteExpiresAt>now)[0]||null;},
    async rotateSession(hash,now,changes){const x=data.sessions.find(x=>x.refreshHash===hash&&x.refreshExpiresAt>now&&x.absoluteExpiresAt>now);if(!x)return null;Object.assign(x,clone(changes));return clone(x);},
    async revokeSession(id){data.sessions=data.sessions.filter(x=>x._id!==id);},
    async revokeUserSessions(id){data.sessions=data.sessions.filter(x=>x.userId!==id);},
    async listPlans(after){return list('plans',after);},async findPlan(id){return find('plans',id);},
    async createPlan(x){return insert('plans',x,['productId','slug']);},async updatePlan(id,r,c){return update('plans',id,r,c);},
    async listTenants(after){return list('tenants',after);},async findTenant(id){return find('tenants',id);},
    async createTenant(x){return insert('tenants',x,['productId','slug']);},async updateTenant(id,r,c){return update('tenants',id,r,c);},
    async findMembership(tenantId,userId){return select('memberships',x=>x.tenantId===tenantId&&x.userId===userId)[0]||null;},
    async listMemberships(id){return select('memberships',x=>x.userId===id&&x.status==='active');},
    async listTenantMembers(id,after){return list('memberships',after,x=>x.tenantId===id);},
    async countRole(id,role){return data.memberships.filter(x=>x.tenantId===id&&x.role===role&&x.status==='active').length;},
    async createMembership(x){return insert('memberships',x,['tenantId','userId']);},async updateMembership(id,r,c){return update('memberships',id,r,c);},
    async createDomain(x){return insert('domains',x,['hostname']);},async listDomains(id){return select('domains',x=>x.tenantId===id);},
    async findDomain(id,rid){return select('domains',x=>x.tenantId===id&&x._id===rid)[0]||null;},
    async updateDomain(id,rid,expected,changes){const d=data.domains.find(x=>x._id===rid&&x.tenantId===id&&(expected?x.verification?.value===expected:!x.verification));if(!d)throw new CoreError(409,'DOMAIN_VERIFICATION_CONFLICT');Object.assign(d,clone(changes));return clone(d);},
    async createRegistryModule(x){return insert('registry',x,['productId','key']);},
    async rememberConfig(x){if(!data.versions.some(y=>y._id===x._id))return insert('versions',x);},
    async listConfigVersions(id,before){return select('versions',x=>x.tenantId===id&&(!before||x.tenantRevision<before)).sort((a,b)=>b.tenantRevision-a.tenantRevision).slice(0,20);},
    async findConfigVersion(id,r){return select('versions',x=>x.tenantId===id&&x.tenantRevision===r)[0]||null;},
    async findConfigDraft(id){return find('drafts',id);},
    async saveConfigDraft(doc,r){if(r===0){if(find('drafts',doc._id))throw new CoreError(409,'DRAFT_CONFLICT');return insert('drafts',doc);}const {revision,_id,...changes}=doc;return update('drafts',_id,r,changes);},
    async removeConfigDraft(id,r){if(!data.drafts.some(x=>x._id===id&&x.revision===r))throw new CoreError(409,'DRAFT_CONFLICT');data.drafts=data.drafts.filter(x=>x._id!==id);},
    async lockRuntime(id,revision){const x=data.tenants.find(x=>x._id===id&&x.revision===revision);if(!x)throw new CoreError(409,'REVISION_CONFLICT');x.runtimeEpoch=(x.runtimeEpoch||0)+1;},
    async createFormRecord(x){return insert('formRecords',x);},async findFormRecord(id,rid){return runtimeFind('formRecords',id,rid);},async countFormRecords(id,module){return data.formRecords.filter(x=>x.tenantId===id&&x.module===module).length;},async listFormRecords(id,m,q){return runtimeList('formRecords',id,m,q);},async updateFormRecord(id,rid,r,c){return runtimeUpdate('formRecords',id,rid,r,c);},
    async createWorkflowRun(x){return insert('workflowRuns',x);},async findWorkflowRun(id,rid){return runtimeFind('workflowRuns',id,rid);},async listWorkflowRuns(id,m,q){return runtimeList('workflowRuns',id,m,q);},async updateWorkflowRun(id,rid,r,c){return runtimeUpdate('workflowRuns',id,rid,r,c);},
    async createNotification(x){return insert('notifications',x);},async listNotifications(id,m,q){return runtimeList('notifications',id,m,q);},async findNotification(id,nid){return runtimeFind('notifications',id,nid);},async updateNotification(id,nid,r,c){return runtimeUpdate('notifications',id,nid,r,c);},
    async createAttachment(x){return insert('attachments',x);},async findAttachment(id,aid){return runtimeFind('attachments',id,aid);},async attachmentBytes(id){return data.attachments.filter(x=>x.tenantId===id).reduce((n,x)=>n+x.size,0);},async claimAttachment(id,aid,rid){const a=data.attachments.find(x=>x._id===aid&&x.tenantId===id&&x.linkedRecordId===null&&x.expiresAt>new Date());if(!a)throw new CoreError(409,'ATTACHMENT_CONFLICT');a.linkedRecordId=rid;delete a.expiresAt;return clone(a);},
    async addAudit(x){return insert('audit',x);},async listAudit(after){return list('audit',after);},
    snapshot:()=>clone(data)
  };return store;
}
module.exports={memoryStore};
