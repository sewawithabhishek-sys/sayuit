'use strict';
const {createHash}=require('node:crypto');
const v=require('./validation');
const {authorize,AccessDenied}=require('./access');
const {beginWorkflow,advanceWorkflow}=require('./customization');
const {validateValues,renderText}=require('./v2-definitions');
const {evaluateRules}=require('./rules');
const {resolveFeatures}=require('./catalog');
const {TENANT_LIMIT,decodeAttachment,attachmentId,metadata}=require('./attachments');
const {attemptDelivery}=require('./notification-adapters');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const object=(x,keys)=>v.object(x,keys);
const find=x=>{if(!x)v.fail('NOT_FOUND',404);return x;};
const revision=x=>v.integer(x,1,2147483646);
const branchOf=x=>v.slug(x??'main');
function policy(t,role,module){return (t.settings?.engine?.accessPolicies||[]).find(x=>x.role===role&&x.module===module)||{};}
function demand(p,key,value){if(p[key]&&!p[key].includes(value))v.fail('ACTION_DENIED',403);}
function project(values,allowed){return !allowed?values:Object.fromEntries(Object.entries(values||{}).filter(([k])=>allowed.includes(k)));}
function cleanRecord(r,p){
 const {requestHash,requestId,...out}=r;return {...out,values:project(r.values,p.readFields)};
}
function audit(tx,t,user,action,targetId){
 return tx.addAudit({_id:require('node:crypto').randomUUID(),actorId:user._id,action,targetId,tenantId:t._id,productId:t.productId,...(user.adminActorId?{initiatedBy:user.adminActorId,demoSimulation:true}:{}),createdAt:new Date()});
}
function csvEscape(x){
 let s=String(x??'');if(/^[\s]*[=+\-@\t\r]/.test(s)&&typeof x!=='number')s="'"+s;
 return '"'+s.replaceAll('"','""')+'"';
}
function reportData(r,records){
 const rows=records.map(x=>Object.fromEntries(r.columns.map(k=>[k,x.values?.[k]??null])));
 if(r.sortBy){const k=r.sortBy;rows.sort((a,b)=>{
 const x=a[k],y=b[k];const order=x===y?0:x===null?-1:y===null?1:typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y));
 return r.descending?-order:order;
 });}
 const sum=rows=>Object.fromEntries(r.sum.map(k=>[k,rows.reduce((n,row)=>n+(typeof row[k]==='number'?row[k]:0),0)]));
 const groups=new Map();
 if(r.groupBy)for(const row of rows){const key=row[r.groupBy];const id=JSON.stringify(key);if(!groups.has(id))groups.set(id,{key,rows:[]});groups.get(id).rows.push(row);}
 return {columns:r.columns,rows,totals:sum(rows),groups:[...groups.values()].map(g=>({key:g.key,count:g.rows.length,totals:sum(g.rows)})),csv:[r.columns.map(csvEscape).join(','),...rows.map(x=>r.columns.map(k=>csvEscape(x[k])).join(','))].join('\r\n')};
}
async function demoActor(store,admin,id,as){
 if(admin?.platformRole!=='superadmin'||admin.status!=='active')v.fail('FORBIDDEN',403);
 const t=await store.findTenant(id);if(t?.demo!==true)v.fail('DEMO_TENANT_REQUIRED',403);
 const u=await store.findUser(as),m=await store.findMembership(id,as);
 if(u?.demo!==true||u.status!=='active'||u.platformRole!=='user'||m?.status!=='active'||m.tenantId!==id||m.productId!==t.productId)v.fail('DEMO_MEMBER_REQUIRED',403);
 return {...u,adminActorId:admin._id};
}
function makeRuntime(store){
 async function context(tx,user,id,module,action,permission,branch){
  const t=await tx.findTenant(id),m=await tx.findMembership(id,user._id);
  let scope;try{scope=authorize({identity:{userId:user._id},tenant:t,membership:m,permission,feature:module});}catch(e){if(e instanceof AccessDenied)v.fail(e.code,403);throw e;}
  const p=policy(t,m.role,module);
  demand(p,'actions',action);
  if(branch!==undefined)demand(p,'branches',branch);
  return {t,m,scope,p};
 }
 async function lock(tx,t){await tx.lockRuntime(t._id,t.revision);}
 function form(t,module,key){return find((t.settings?.engine?.forms||[]).find(x=>x.enabled&&x.module===module&&x.key===key));}
 function templateContext(t,user,r,event,flow){
  return {business_name:t.settings?.branding?.displayName||t.name,actor_name:user.name,record_id:r?._id||flow?._id||'',form_label:r?.formLabel||'',workflow_state:flow?.state||r?.state||'',event,created_at:new Date().toISOString(),amount:r?.values?.amount??'',currency:t.settings?.currency||'INR',reference:r?.values?.reference??''};
 }
 async function notify(tx,t,user,module,event,source,branch,r,flow){
  for(const n of t.settings?.engine?.notifications||[]){
   if(!n.enabled||n.module!==module||n.event!==event)continue;
   const id=digest([t._id,source,event,n.key]);
   const recipientPolicy=policy(t,n.recipientRole,module);
   if(recipientPolicy.branches&&!recipientPolicy.branches.includes(branch))continue;
   const visible=r?cleanRecord(r,recipientPolicy):null;
   const result=attemptDelivery(n.channel,{demo:t.demo===true,failOnce:n.sandboxFailOnce===true,attempt:1});
   await tx.createNotification({_id:id,tenantId:t._id,productId:t.productId,module,branch,source,event,channel:n.channel,recipientRole:n.recipientRole,body:renderText(n.body,templateContext(t,user,visible,event,flow)),status:result.status,adapter:result.adapter,attempts:1,history:[result],revision:1,createdAt:new Date()});
  }
 }
 async function newWorkflow(tx,t,user,scope,key,branch,id,sourceRecordId,requestHash){
  const initial=beginWorkflow(t,scope,key);
  const run={...initial,_id:id,module:scope.feature,branch,sourceRecordId:sourceRecordId||null,createdBy:user._id,requestHash,createdAt:new Date()};
  await tx.createWorkflowRun(run);await audit(tx,t,user,'workflow.started',id);
  await notify(tx,t,user,scope.feature,'workflow.started',id,branch,null,run);return run;
 }
 async function definitions(user,id){
  const t=await store.findTenant(id),m=await store.findMembership(id,user._id);
  try{authorize({identity:{userId:user._id},tenant:t,membership:m,permission:'tenant.read'});}catch(e){if(e instanceof AccessDenied)v.fail(e.code,403);throw e;}
  const x=t.settings?.engine||{},enabled=resolveFeatures(t.productId,t.planFeatures,t.featureOverrides);
  function available(module,action,write=false){try{authorize({identity:{userId:user._id},tenant:t,membership:m,permission:write?'feature.write':'feature.read',feature:module});demand(policy(t,m.role,module),'actions',action);return true;}catch{return false;}}
  return {tenantId:id,revision:t.revision,role:m.role,forms:(x.forms||[]).filter(f=>f.enabled&&(available(f.module,'form.read')||available(f.module,'form.submit',true))).map(f=>{const p=policy(t,m.role,f.module);return {...f,fields:f.fields.filter(a=>!p.readFields||p.readFields.includes(a.key)||(available(f.module,'form.submit',true)&&(!p.writeFields||p.writeFields.includes(a.key)))).map(a=>({...a,writable:available(f.module,'form.submit',true)&&(!p.writeFields||p.writeFields.includes(a.key))})),writable:available(f.module,'form.submit',true)};}),workflows:(t.settings?.workflows||[]).filter(w=>w.enabled&&available(w.module,'workflow.read')),reports:(x.reports||[]).filter(r=>available(r.module,'report.run')),templates:(x.templates||[]).filter(r=>available(r.module,'template.render')),navigation:(t.settings?.navigation||[]).filter(n=>enabled[n.feature]&&n.hidden!==true&&(!n.roles||n.roles.includes(m.role))&&available(n.feature,'form.read')),policies:(x.accessPolicies||[]).filter(p=>p.role===m.role)};
 }
 async function submit(user,id,body){
  object(body,['module','formKey','branch','requestId','values']);
  const module=v.slug(body.module),key=v.slug(body.formKey),branch=branchOf(body.branch),requestId=v.slug(body.requestId);
  const rowId=digest([id,'form',module,key,requestId]),hash=digest([user._id,branch,body.values]);
  return store.atomic(async tx=>{
   const {t,scope,p}=await context(tx,user,id,module,'form.submit','feature.write',branch);
   const old=await tx.findFormRecord(id,rowId);
   if(old){if(old.requestHash!==hash)v.fail('IDEMPOTENCY_CONFLICT',409);return cleanRecord(old,p);}
   await lock(tx,t);const f=form(t,module,key);
   const values=validateValues(f,body.values,{allowedFields:p.writeFields});
   const limit=t.settings?.engine?.featureLimits?.[module];
   if(limit!==undefined&&await tx.countFormRecords(id,module)>=limit)v.fail('FEATURE_QUOTA_EXCEEDED',409);
   for(const field of f.fields){if(field.type!=='file'||!Object.hasOwn(values,field.key))continue;
    const a=await tx.findAttachment(id,attachmentId(values[field.key]));
    if(!a||a.module!==module||a.formKey!==key||a.fieldKey!==field.key||a.branch!==branch||a.createdBy!==user._id||a.linkedRecordId!==null||!a.expiresAt||new Date(a.expiresAt)<=new Date())v.fail('ATTACHMENT_DENIED',403);
    await tx.claimAttachment(id,a._id,rowId);
   }
   const actions=evaluateRules(t.settings?.businessRules||[],module,values);
   if(actions.some(a=>a.type==='restrict'))v.fail('BUSINESS_RULE_RESTRICTION',409);
   const keys=[...new Set(actions.filter(a=>a.type==='require_approval').map(a=>a.value))];
   const ids=[];
   for(const k of keys){
    const wid=digest([id,'form_workflow',rowId,k]);
    await newWorkflow(tx,t,user,scope,k,branch,wid,rowId,hash);ids.push(wid);
   }
   const r={_id:rowId,tenantId:id,productId:t.productId,module,formKey:key,formLabel:f.label,branch,values,workflowIds:ids,state:ids.length?'pending':'accepted',ruleActions:actions,createdBy:user._id,requestId,requestHash:hash,configRevision:t.revision,revision:1,createdAt:new Date()};
   await tx.createFormRecord(r);await audit(tx,t,user,'form.submitted',rowId);await notify(tx,t,user,module,'form.submitted',rowId,branch,r,null);
   return cleanRecord(r,p);
  });
 }
 async function records(user,id,query){
  const module=v.slug(query.module),branch=query.branch?branchOf(query.branch):undefined;
  const {p}=await context(store,user,id,module,'form.read','feature.read',branch);
  const rows=await store.listFormRecords(id,module,{branch,branches:p.branches,formKey:query.formKey?v.slug(query.formKey):undefined,after:query.after?v.str(query.after,1,128):undefined,limit:100});
  return rows.map(r=>cleanRecord(r,p));
 }
 async function start(user,id,body){
  object(body,['module','key','branch','requestId']);
  const module=v.slug(body.module),key=v.slug(body.key),branch=branchOf(body.branch),requestId=v.slug(body.requestId),wid=digest([id,'workflow',module,key,requestId]),hash=digest([user._id,branch]);
  return store.atomic(async tx=>{
   const {t,scope}=await context(tx,user,id,module,'workflow.start','feature.write',branch);
   const old=await tx.findWorkflowRun(id,wid);
   if(old){if(old.requestHash!==hash)v.fail('IDEMPOTENCY_CONFLICT',409);return old;}
   await lock(tx,t);return newWorkflow(tx,t,user,scope,key,branch,wid,null,hash);
  });
 }
 async function decide(user,id,wid,body){
  object(body,['revision','decision','requestId']);const expected=revision(body.revision),decision=v.choice(body.decision,['approve','reject']),requestId=v.slug(body.requestId);
  return store.atomic(async tx=>{
   const w=find(await tx.findWorkflowRun(id,wid));const {t,m,scope,p}=await context(tx,user,id,w.module,'workflow.decide','feature.write',w.branch);
   const prior=w.history.find(h=>h.requestId===requestId);
   if(prior){if(prior.actorId!==user._id||prior.decision!==decision||prior.expectedRevision!==expected)v.fail('IDEMPOTENCY_CONFLICT',409);return w;}
   await lock(tx,t);
   let next;try{next=advanceWorkflow(w,scope,m,expected,decision);}catch(e){if(e instanceof AccessDenied)v.fail(e.code,403);throw e;}
   next.history.at(-1).requestId=requestId;next.history.at(-1).expectedRevision=expected;
   await tx.updateWorkflowRun(id,wid,expected,{step:next.step,state:next.state,history:next.history,updatedAt:new Date()});
   await audit(tx,t,user,'workflow.'+decision,wid);
   let r=null;
   if(w.sourceRecordId){
    r=find(await tx.findFormRecord(id,w.sourceRecordId));
    const all=[];for(const x of r.workflowIds)all.push(x===wid?next:await tx.findWorkflowRun(id,x));
    if(all.some(x=>!x))v.fail('WORKFLOW_LINK_MISSING',409);
    const state=all.some(x=>x.state==='rejected')?'rejected':all.every(x=>x.state==='approved')?'approved':'pending';
    if(state!==r.state){await tx.updateFormRecord(id,r._id,r.revision,{state,updatedAt:new Date()});r={...r,state};}
   }
   if(next.state==='approved'||next.state==='rejected')await notify(tx,t,user,w.module,'workflow.'+next.state,wid,w.branch,r,next);
   return next;
  });
 }
 async function workflows(user,id,query){
  const module=v.slug(query.module),branch=query.branch?branchOf(query.branch):undefined;
  const {p}=await context(store,user,id,module,'workflow.read','feature.read',branch);
  return store.listWorkflowRuns(id,module,{branch,branches:p.branches,after:query.after?v.str(query.after,1,128):undefined,limit:100});
 }
 async function report(user,id,body){
  object(body,['module','key','branch','from','to','filters']);const module=v.slug(body.module),key=v.slug(body.key),branch=body.branch?branchOf(body.branch):undefined;
  const {t,p}=await context(store,user,id,module,'report.run','feature.read',branch);
  const def=find((t.settings?.engine?.reports||[]).find(x=>x.key===key&&x.module===module));
  if(p.readFields&&def.columns.some(k=>!p.readFields.includes(k)))v.fail('REPORT_FIELD_DENIED',403);
  const date=x=>{if(x===undefined)return undefined;if(typeof x!=='string'||!Number.isFinite(Date.parse(x)))v.fail('INVALID_DATE');return new Date(x);};
  const from=date(body.from),to=date(body.to);if(from&&to&&from>to)v.fail('INVALID_DATE_RANGE');
  const filters=body.filters??{};if(!v.plain(filters)||Object.keys(filters).length>20)v.fail('INVALID_FILTERS');
  for(const [k,x] of Object.entries(filters))if(!def.columns.includes(k)||!(typeof x==='string'&&x.length<=500||typeof x==='boolean'||typeof x==='number'&&Number.isFinite(x)))v.fail('INVALID_FILTERS');
  const rows=await store.listFormRecords(id,module,{branch,branches:p.branches,formKey:def.formKey,from,to,filters,limit:501});
  return {...reportData(def,rows.slice(0,500)),truncated:rows.length>500,scope:'form_records',label:def.label};
 }
 async function render(user,id,body){
  object(body,['module','key','recordId']);const module=v.slug(body.module),key=v.slug(body.key),recordId=v.str(body.recordId,1,128);
  const {t,p}=await context(store,user,id,module,'template.render','feature.read');
  const tpl=find((t.settings?.engine?.templates||[]).find(x=>x.key===key&&x.module===module));
  const r=find(await store.findFormRecord(id,recordId));if(r.module!==module)v.fail('NOT_FOUND',404);demand(p,'branches',r.branch);
  return {type:tpl.type,label:tpl.label,reference:tpl.numberPrefix+'-'+r._id.slice(0,12),text:renderText(tpl.body,templateContext(t,user,cleanRecord(r,p),'preview',null)),preview:true};
 }
 async function uploadAttachment(user,id,body){
  object(body,['module','formKey','fieldKey','branch','requestId','name','mime','data']);
  const module=v.slug(body.module),formKey=v.slug(body.formKey),fieldKey=v.slug(body.fieldKey),branch=branchOf(body.branch),requestId=v.slug(body.requestId),file=decodeAttachment(body),aid=digest([id,'attachment',module,formKey,fieldKey,requestId]);
  return store.atomic(async tx=>{
   const {t,p}=await context(tx,user,id,module,'form.submit','feature.write',branch);
   demand(p,'writeFields',fieldKey);
   const f=form(t,module,formKey);if(!f.fields.some(x=>x.key===fieldKey&&x.type==='file'))v.fail('ATTACHMENT_FIELD_REQUIRED');
   const existing=await tx.findAttachment(id,aid);
   if(existing){if(existing.createdBy!==user._id||existing.branch!==branch||existing.contentHash!==file.contentHash||existing.name!==file.name||existing.mime!==file.mime)v.fail('IDEMPOTENCY_CONFLICT',409);if(existing.expiresAt&&new Date(existing.expiresAt)<=new Date())v.fail('ATTACHMENT_EXPIRED',409);return metadata(existing);}
   await lock(tx,t);
   if(await tx.attachmentBytes(id)+file.size>TENANT_LIMIT)v.fail('ATTACHMENT_QUOTA_EXCEEDED',409);
   const a={_id:aid,tenantId:id,productId:t.productId,module,formKey,fieldKey,branch,createdBy:user._id,...file,linkedRecordId:null,expiresAt:new Date(Date.now()+86400000),createdAt:new Date()};
   await tx.createAttachment(a);await audit(tx,t,user,'attachment.uploaded',aid);return metadata(a);
  });
 }
 async function getAttachment(user,id,query){
  const a=find(await store.findAttachment(id,attachmentId(query.id)));
  const {p}=await context(store,user,id,a.module,'form.read','feature.read',a.branch);demand(p,'readFields',a.fieldKey);
  if(a.linkedRecordId){const r=find(await store.findFormRecord(id,a.linkedRecordId));if(r.module!==a.module||r.branch!==a.branch||r.values?.[a.fieldKey]!==a._id)v.fail('ATTACHMENT_DENIED',403);}
  else if(a.createdBy!==user._id||!a.expiresAt||new Date(a.expiresAt)<=new Date())v.fail('ATTACHMENT_DENIED',403);
  return {...metadata(a),data:a.data};
 }
 async function retryNotification(user,id,nid,body){
  object(body,['revision','requestId']);const expected=revision(body.revision),requestId=v.slug(body.requestId);
  return store.atomic(async tx=>{
   const n=find(await tx.findNotification(id,nid));const {t,m}=await context(tx,user,id,n.module,'notification.retry','feature.write',n.branch);
   if(n.recipientRole!==m.role)v.fail('NOTIFICATION_ROLE_REQUIRED',403);
   const previous=(n.history||[]).find(h=>h.requestId===requestId);
   if(previous){if(previous.actorId!==user._id||previous.expectedRevision!==expected)v.fail('IDEMPOTENCY_CONFLICT',409);return n;}
   if(n.revision!==expected||n.status!=='failed'||n.attempts>=3||!String(n.adapter||'').startsWith('sandbox_'))v.fail('NOTIFICATION_RETRY_CONFLICT',409);
   await lock(tx,t);
   const result={...attemptDelivery(n.channel,{demo:t.demo===true,failOnce:false,attempt:n.attempts+1}),actorId:user._id,requestId,expectedRevision:expected};
   const next=await tx.updateNotification(id,nid,expected,{status:result.status,adapter:result.adapter,attempts:result.attempt,history:[...n.history,result],updatedAt:new Date()});
   await audit(tx,t,user,'notification.retried',nid);return next;
  });
 }
 async function notifications(user,id,query){
  const module=v.slug(query.module),branch=query.branch?branchOf(query.branch):undefined;
  const {m,p}=await context(store,user,id,module,'notification.read','feature.read',branch);
  return store.listNotifications(id,module,{branch,branches:p.branches,recipientRole:m.role,after:query.after?v.str(query.after,1,128):undefined,limit:100});
 }
 return {definitions,submit,records,start,decide,workflows,report,render,notifications,retryNotification,uploadAttachment,getAttachment};
}
module.exports={makeRuntime,demoActor,policy,reportData,csvEscape};
