'use strict';
const {requireScope,AccessDenied}=require('./access');
const {fail,plain}=require('./validation');
function validateCustomValues(tenant,scope,input){
  requireScope(scope);
  if(scope.permission!=='feature.write'||scope.tenantId!==tenant.id||scope.productId!==tenant.productId)throw new AccessDenied('WRITE_DENIED');
  if(!plain(input))fail('INVALID_CUSTOM_VALUES');
  const definitions=(tenant.settings?.customFields||[]).filter(f=>f.module===scope.feature);
  const byKey=new Map(definitions.map(f=>[f.key,f]));
  const result={};
  for(const k of Object.keys(input))if(!byKey.has(k))fail('UNKNOWN_CUSTOM_FIELD');
  for(const f of definitions){
    const value=Object.hasOwn(input,f.key)?input[f.key]:undefined;
    if(value===undefined||value===null||value===''){if(f.required)fail('REQUIRED_CUSTOM_FIELD');continue;}
    let ok=false;
    switch(f.type){
      case 'text':ok=typeof value==='string'&&value.length<=2000;break;
      case 'number':ok=typeof value==='number'&&Number.isFinite(value);break;
      case 'boolean':ok=typeof value==='boolean';break;
      case 'date':ok=typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;break;
      case 'select':ok=f.options.includes(value);break;
    }
    if(!ok)fail('INVALID_CUSTOM_FIELD_VALUE');
    result[f.key]=value;
  }return result;
}
// A definition snapshot keeps in-flight approvals stable when tenant configuration changes.
// Integrating product services must persist transitions with optimistic concurrency and audit.
function beginWorkflow(tenant,scope,key){
  requireScope(scope);
  if(scope.permission!=='feature.write'||scope.tenantId!==tenant.id||scope.productId!==tenant.productId)throw new AccessDenied('WRITE_DENIED');
  const definition=(tenant.settings?.workflows||[]).find(w=>w.module===scope.feature&&w.key===key&&w.enabled);
  if(!definition)fail('WORKFLOW_DISABLED',409);
  return {tenantId:scope.tenantId,productId:scope.productId,feature:scope.feature,key,steps:structuredClone(definition.steps),state:'pending',step:0,revision:1,history:[]};
}
function advanceWorkflow(workflow,scope,membership,expectedRevision,decision,now=Date.now()){
  requireScope(scope);
  if(scope.permission!=='feature.write'||scope.tenantId!==workflow.tenantId||scope.productId!==workflow.productId||scope.feature!==workflow.feature||membership?.status!=='active'||membership.userId!==scope.userId||membership.tenantId!==scope.tenantId||membership.productId!==scope.productId)throw new AccessDenied('WRITE_DENIED');
  if(workflow.state!=='pending'||workflow.revision!==expectedRevision)fail('WORKFLOW_CONFLICT',409);
  if(!['approve','reject'].includes(decision))fail('INVALID_DECISION');
  if(membership.role!==workflow.steps[workflow.step]?.approvalRole)throw new AccessDenied('APPROVAL_ROLE_REQUIRED');
  const next=workflow.step+1;
  return {...workflow,step:decision==='approve'?next:workflow.step,state:decision==='reject'?'rejected':next===workflow.steps.length?'approved':'pending',revision:workflow.revision+1,history:[...workflow.history,{actorId:scope.userId,step:workflow.step,decision,at:now}]};
}
module.exports={validateCustomValues,beginWorkflow,advanceWorkflow};
