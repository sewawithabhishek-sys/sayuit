'use strict';
// Declarative settings for the shared low-code runtime. No user-supplied code, queries or URLs.
const v=require('./validation');
const {product}=require('./catalog');
const {validateCondition,matches}=require('./rules');
const ACTIONS=['form.read','form.submit','workflow.read','workflow.start','workflow.decide','report.run','template.render','notification.read'];
const FIELD_TYPES=['text','number','date','select','boolean','email','file'];
const EVENTS=['form.submitted','workflow.started','workflow.approved','workflow.rejected'];
const CHANNELS=['in_app','email','sms','whatsapp'];
function arr(x,min=0,max=30){if(!Array.isArray(x)||x.length<min||x.length>max)v.fail('INVALID_BUILDER_LIST');return x;}
function unique(list,key){const seen=new Set();for(const item of list){const k=key(item);if(seen.has(k))v.fail('DUPLICATE_BUILDER_KEY');seen.add(k);}return list;}
function moduleId(p,x){if(typeof x!=='string'||!Object.hasOwn(product(p).features,x))v.fail('UNKNOWN_MODULE');return x;}
const bool=x=>{if(typeof x!=='boolean')v.fail('INVALID_BOOLEAN');return x;};
const keys=(x,max=50)=>[...new Set(arr(x,0,max).map(v.slug))];
function cleanValue(f,x){
 if(x===null||x===undefined||x==='')return undefined;
 let ok=false;
 if(f.type==='text'||f.type==='email'){
  ok=typeof x==='string'&&x.length<=f.maxLength&&x.length>=f.minLength;
  if(ok&&f.type==='email')ok=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x);
 }else if(f.type==='number')ok=typeof x==='number'&&Number.isFinite(x)&&x>=f.min&&x<=f.max;
 else if(f.type==='boolean')ok=typeof x==='boolean';
 else if(f.type==='select')ok=f.options.includes(x);
 else if(f.type==='date')ok=typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
 // File field only references an existing opaque attachment id. Binary upload and ownership
 // verification must be supplied by a product's trusted storage adapter; generic runtime rejects it.
 else if(f.type==='file')v.fail('FILE_STORAGE_NOT_CONFIGURED',409);
 if(!ok)v.fail('INVALID_FIELD_VALUE');
 return x;
}
function fields(x){
 const result=unique(arr(x,1,40).map(f=>{
  v.object(f,['key','label','type','required','defaultValue','options','min','max','minLength','maxLength','visibleWhen']);
  const type=v.choice(f.type,FIELD_TYPES),out={key:v.slug(f.key),label:v.str(f.label,1,80),type,required:bool(f.required)};
  if(type==='text'||type==='email'){out.minLength=v.integer(f.minLength??0,0,500);out.maxLength=v.integer(f.maxLength??(type==='email'?254:500),1,500);if(out.minLength>out.maxLength)v.fail('INVALID_FIELD_RANGE');}
  if(type==='number'){out.min=f.min??-1000000000;out.max=f.max??1000000000;if(!Number.isFinite(out.min)||!Number.isFinite(out.max)||out.min>out.max||Math.abs(out.min)>1e12||Math.abs(out.max)>1e12)v.fail('INVALID_FIELD_RANGE');}
  if(type==='select')out.options=[...new Set(arr(f.options,1,30).map(x=>v.str(x,1,80)))];
  if(Object.hasOwn(f,'defaultValue')){const d=cleanValue(out,f.defaultValue);if(d!==undefined)out.defaultValue=d;}
  if(Object.hasOwn(f,'visibleWhen'))out.visibleWhen=validateCondition(f.visibleWhen);
  return out;
 }),f=>f.key);
 // A conditional field may only depend on preceding, validated fields, preventing cycles.
 const prior=new Set();
 function check(node){if(node.all||node.any){for(const c of node.all||node.any)check(c);}else if(!prior.has(node.field))v.fail('INVALID_VISIBILITY_REFERENCE');}
 for(const f of result){if(f.visibleWhen)check(f.visibleWhen);prior.add(f.key);}
 return result;
}
function validateValues(form,raw,{allowedFields=null}={}){
 if(!v.plain(raw))v.fail('INVALID_FORM_VALUES');
 const allowed=new Set(form.fields.map(f=>f.key));
 for(const k of Object.keys(raw))if(!allowed.has(k)||allowedFields&&!allowedFields.includes(k))v.fail('FORM_FIELD_DENIED',403);
 const values={};
 for(const f of form.fields){
  const visible=!f.visibleWhen||matches(f.visibleWhen,values);
  if(!visible){if(Object.hasOwn(raw,f.key)&&raw[f.key]!==''&&raw[f.key]!==null)v.fail('HIDDEN_FIELD_VALUE');continue;}
  const input=Object.hasOwn(raw,f.key)?raw[f.key]:f.defaultValue;
  const value=cleanValue(f,input);
  if(value===undefined){if(f.required)v.fail('REQUIRED_FIELD');continue;}values[f.key]=value;
 }
 return values;
}
function validateForms(p,x){return unique(arr(x,0,20).map(f=>{
 v.object(f,['key','module','label','enabled','fields']);
 return {key:v.slug(f.key),module:moduleId(p,f.module),label:v.str(f.label,1,80),enabled:bool(f.enabled),fields:fields(f.fields)};
 }),f=>f.key);}
function validatePolicies(p,x){return unique(arr(x,0,50).map(a=>{
 v.object(a,['role','module','actions','branches','readFields','writeFields','pages','buttons']);
 const out={role:v.slug(a.role),module:moduleId(p,a.module)};
 if(Object.hasOwn(a,'actions'))out.actions=[...new Set(arr(a.actions,0,ACTIONS.length).map(x=>v.choice(x,ACTIONS)))];
 for(const k of ['branches','readFields','writeFields','pages','buttons'])if(Object.hasOwn(a,k))out[k]=keys(a[k]);
 return out;
 }),a=>a.role+':'+a.module);}
function validateLimits(p,x){
 if(!v.plain(x))v.fail('INVALID_LIMITS');
 return Object.fromEntries(Object.entries(x).map(([k,n])=>[moduleId(p,k),v.integer(n,0,1000000)]));
}
function validateReports(p,x){return unique(arr(x,0,20).map(r=>{
 v.object(r,['key','module','label','formKey','columns','groupBy','sum','sortBy','descending']);
 const out={key:v.slug(r.key),module:moduleId(p,r.module),label:v.str(r.label,1,80),formKey:v.slug(r.formKey),columns:keys(r.columns,40)};
 if(!out.columns.length)v.fail('REPORT_COLUMNS_REQUIRED');
 for(const k of ['groupBy','sortBy'])if(r[k]){out[k]=v.slug(r[k]);if(!out.columns.includes(out[k]))v.fail('UNKNOWN_REPORT_COLUMN');}
 if(r.sum)out.sum=keys(r.sum,20);else out.sum=[];
 if(out.sum.some(x=>!out.columns.includes(x)))v.fail('UNKNOWN_REPORT_COLUMN');
 out.descending=bool(r.descending??false);
 return out;
 }),r=>r.key);}
const templateVars=new Set(['business_name','record_id','form_label','workflow_state','actor_name','event','created_at','amount','currency','reference']);
function templateText(value,max=4000){
 const text=v.str(value,1,max);
 if(/\{\{|\}\}/.test(text.replace(/\{\{([a-z_]+)\}\}/g,(whole,key)=>{if(!templateVars.has(key))v.fail('UNKNOWN_TEMPLATE_VARIABLE');return '';})))v.fail('INVALID_TEMPLATE_VARIABLE');
 return text;
}
function renderText(text,context){return text.replace(/\{\{([a-z_]+)\}\}/g,(_,k)=>Object.hasOwn(context,k)?String(context[k]??''):'');}
function validateTemplates(p,x){return unique(arr(x,0,20).map(t=>{
 v.object(t,['key','module','label','type','body','numberPrefix']);
 return {key:v.slug(t.key),module:moduleId(p,t.module),label:v.str(t.label,1,80),type:v.choice(t.type,['invoice','receipt','certificate','email']),body:templateText(t.body),numberPrefix:t.numberPrefix?v.slug(t.numberPrefix):'doc'};
 }),t=>t.key);}
function validateNotifications(p,x){return unique(arr(x,0,20).map(n=>{
 v.object(n,['key','module','label','enabled','event','channel','recipientRole','body']);
 return {key:v.slug(n.key),module:moduleId(p,n.module),label:v.str(n.label,1,80),enabled:bool(n.enabled),event:v.choice(n.event,EVENTS),channel:v.choice(n.channel,CHANNELS),recipientRole:v.slug(n.recipientRole),body:templateText(n.body,1000)};
 }),n=>n.key);}
function validateExtensions(p,x){
 v.object(x,['forms','accessPolicies','featureLimits','reports','templates','notifications']);
 const out={};
 for(const [key,fn] of Object.entries({forms:validateForms,accessPolicies:validatePolicies,featureLimits:validateLimits,reports:validateReports,templates:validateTemplates,notifications:validateNotifications}))if(Object.hasOwn(x,key))out[key]=fn(p,x[key]);
 return out;
}
function crossValidate(settings,roles){
 const x=settings.engine||{},role=r=>v.baseRoles.includes(r)||Object.hasOwn(roles,r);
 for(const a of x.accessPolicies||[])if(!role(a.role))v.fail('UNKNOWN_POLICY_ROLE');
 for(const n of x.notifications||[])if(!role(n.recipientRole))v.fail('UNKNOWN_NOTIFICATION_ROLE');
 for(const r of x.reports||[]){
  const form=(x.forms||[]).find(f=>f.key===r.formKey&&f.module===r.module);
  if(!form||r.columns.some(c=>!form.fields.some(f=>f.key===c))||r.sum.some(c=>!form.fields.some(f=>f.key===c&&f.type==='number')))v.fail('INVALID_REPORT_FORM');
 }
}
module.exports={ACTIONS,FIELD_TYPES,EVENTS,CHANNELS,validateExtensions,crossValidate,validateValues,renderText};
