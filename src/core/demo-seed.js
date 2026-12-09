'use strict';
const {randomUUID,randomBytes}=require('node:crypto');
const {listProducts,resolveFeatures}=require('./catalog');
const {hashPassword,newUser}=require('./auth');
const {snapshot}=require('./versions');
const {makeRuntime}=require('./runtime');
const v=require('./validation');
const {crossValidate}=require('./v2-definitions');
const names={
 company:['Saryu Showcase East','Saryu Showcase West'],
 restaurant:['Royal Darbar Restaurant','Urban Cafe'],
 school:['Sunrise Public School','Green Valley School'],
 college:['Horizon College','Excel College'],
 billing:['Bright Billing Services','Rapid Invoice Desk'],
 retail:['Smart Retail Store','City Supermarket'],
 inventory:['Atlas Stockroom','Metro Warehouse'],
 crm:['Pioneer Sales CRM','Northstar CRM'],
 ecommerce:['Demo Market Online','Urban Basket Online']
};
const labels={company:'Enquiry',restaurant:'Order',school:'Admission',college:'Application',billing:'Invoice request',retail:'Sale request',inventory:'Stock request',crm:'Lead',ecommerce:'Order request'};
function seedConfiguration(p,i,name){
 const keys=Object.keys(p.features),module=keys[0],label=labels[p.id],threshold=i?300:100;
 const role='analyst';
 const roles={[role]:{label:'Report analyst',permissions:['tenant.read','feature.read'],features:{[module]:['read']}}};
 const settings={
  branding:{displayName:name,primaryColor:i?'#7c3aed':'#0f766e',accentColor:i?'#f59e0b':'#2563eb',theme:i?'dark':'light',whiteLabel:!!i},
  locale:'en-IN',timezone:'Asia/Kolkata',currency:'INR',
  modules:{[module]:{demoOnly:true,mode:i?'extended':'basic'}},
  customFields:[{module,key:'reference_note',label:'Reference note',type:'text',required:false}],
  navigation:keys.map((feature,n)=>({feature,label:feature.replaceAll('_',' '),order:n,hidden:n===keys.length-1&&keys.length>1&&i===0})),
  workflows:[{module,key:'approval',label:label+' approval',enabled:true,steps:i?[{label:'Owner review',approvalRole:'owner'}]:[{label:'Manager review',approvalRole:'manager'},{label:'Owner review',approvalRole:'owner'}]}],
  businessRules:[
   {module,key:'approval_rule',label:'Amount above threshold',enabled:true,condition:{all:[{field:'amount',op:'gt',value:threshold},{field:'priority',op:'ne',value:'low'}]},action:{type:'require_approval',value:'approval'}},
   {module,key:'maximum',label:'Limit',enabled:true,condition:{field:'amount',op:'gt',value:100000},action:{type:'restrict',value:'Demo maximum exceeded'}},
   {module,key:'discount',label:'VIP discount suggestion',enabled:true,condition:{field:'vip',op:'eq',value:true},action:{type:'discount_bps',value:i?500:1000}}
  ],
  engine:{
   forms:[{key:'request',module,label:label+' form',enabled:true,fields:[
    {key:'reference',label:'Reference',type:'text',required:true,minLength:2,maxLength:50},
    {key:'amount',label:'Sample amount',type:'number',required:true,min:0,max:100000},
    {key:'date',label:'Requested date',type:'date',required:false},
    {key:'priority',label:'Priority',type:'select',required:true,options:['low','normal','high'],defaultValue:'normal'},
    {key:'vip',label:'VIP',type:'boolean',required:false,defaultValue:false},
    {key:'email',label:'VIP contact email',type:'email',required:true,visibleWhen:{field:'vip',op:'eq',value:true}}
   ]}],
   featureLimits:{[module]:i?100:30},
   accessPolicies:[
    {role:'staff',module,actions:['form.read','form.submit','workflow.read','notification.read'],branches:['main'],readFields:['reference','date','priority','vip'],writeFields:['reference','amount','date','priority','vip','email'],pages:['requests'],buttons:['add','view']},
    {role:'analyst',module,actions:['form.read','report.run','template.render'],readFields:['reference','amount','priority'],pages:['reports'],buttons:['export']}
   ],
   reports:[{key:'summary',module,label:label+' summary',formKey:'request',columns:['reference','amount','priority'],sum:['amount'],groupBy:'priority',sortBy:'amount',descending:true}],
   templates:[{key:'receipt',module,label:'Demo receipt',type:'receipt',numberPrefix:'demo',body:'{{business_name}}\nReference: {{reference}}\nSample amount: {{currency}} {{amount}}\nState: {{workflow_state}}\nDEMO ONLY — not a real transaction.'},
    {key:'email',module,label:'Demo email',type:'email',numberPrefix:'mail',body:'{{business_name}} received {{reference}}.'}],
   notifications:[
    {key:'submitted',module,label:'New request notice',enabled:true,event:'form.submitted',channel:'email',recipientRole:'owner',body:'Demo request {{reference}} received.'},
    {key:'approved',module,label:'Approval notice',enabled:true,event:'workflow.approved',channel:'in_app',recipientRole:'staff',body:'Demo request {{reference}} approved.'},
    {key:'manager',module,label:'Manager review',enabled:true,event:'workflow.started',channel:i?'whatsapp':'sms',recipientRole:'manager',body:'Demo approval {{record_id}} pending.'}
   ]
  }
 };
 return {roles:v.roles(p.id,roles),settings:v.settings(p.id,settings),module};
}
async function seedDemo(store,admin,{passwordFactory=()=>randomBytes(32).toString('hex'),onClient=()=>{},passwordHasher=hashPassword}={}){
 if(admin?.platformRole!=='superadmin'||admin.status!=='active')v.fail('FORBIDDEN',403);
 const results=[];
 for(const p of listProducts())for(let i=0;i<2;i++){
  const suffix=p.id+'-'+(i+1),id='demo-tenant-'+suffix,name=names[p.id][i],slug='demo-'+suffix,planId='demo-plan-'+suffix;
  const existing=await store.findTenant(id);
  if(existing){if(existing.demo!==true||existing.demoSeed!=='v2'||existing.productId!==p.id||existing.slug!==slug)v.fail('DEMO_ID_COLLISION',409);
   results.push({id,name:existing.name,productId:p.id,status:'existing'});onClient(results.at(-1));continue;}
  const {roles,settings,module}=seedConfiguration(p,i,name);
  crossValidate(settings,roles);
  const team=[];
  for(const role of ['owner','manager','staff','analyst']){
   const userId='demo-user-'+suffix+'-'+role,email=slug+'-'+role+'@example.test';
   const doc={...newUser({email,name:name+' '+role,passwordHash:await passwordHasher(passwordFactory())}),_id:userId,demo:true,demoSeed:'v2'};
   team.push({role,doc});
  }
  const outcome=await store.atomic(async tx=>{
   const found=await tx.findTenant(id);if(found){if(found.demo!==true||found.demoSeed!=='v2'||found.productId!==p.id||found.slug!==slug)v.fail('DEMO_ID_COLLISION',409);return 'existing';}
   const now=new Date(),features=Object.fromEntries(Object.keys(p.features).map(k=>[k,true]));
   const plan={_id:planId,productId:p.id,slug,name:'Demo '+(i?'Plus':'Standard')+' — '+p.id,features,priceMinor:i?149900:49900,currency:'INR',interval:i?'year':'month',status:'active',revision:1,demo:true,createdAt:now};
   await tx.createPlan(plan);
   const featureOverrides={};const last=Object.keys(p.features).at(-1);if(i===0&&last!==module)featureOverrides[last]=false;
   resolveFeatures(p.id,features,featureOverrides);
   const t={_id:id,id,productId:p.id,slug,name,status:'active',planId,planRevision:1,planFeatures:features,featureOverrides,
    subscription:v.subscription({status:'trialing',validUntil:Date.now()+90*86400000,priceMinor:plan.priceMinor,currency:'INR',interval:plan.interval}),settings,roles,revision:1,demo:true,demoSeed:'v2',createdAt:now};
   await tx.createTenant(t);await tx.rememberConfig(snapshot(t,admin._id,'demo_initial'));
   for(const {role,doc} of team){await tx.createUser(doc);await tx.createMembership({_id:'demo-member-'+suffix+'-'+role,tenantId:id,productId:p.id,userId:doc._id,role,status:'active',revision:1,demo:true,createdAt:now});}
   const updated=await tx.updateTenant(id,1,{settings:{...settings,branding:{...settings.branding,invoiceFooter:'DEMO — not a real business transaction'}},updatedAt:new Date()});
   await tx.rememberConfig(snapshot(updated,admin._id,'demo_published'));
   await tx.addAudit({_id:randomUUID(),actorId:admin._id,action:'demo.seeded',targetId:id,tenantId:id,productId:p.id,createdAt:now});
   const runtime=makeRuntime(tx),actor=role=>({...team.find(x=>x.role===role).doc,adminActorId:admin._id});
   const make=(tag,amount,priority='normal')=>({module,formKey:'request',branch:'main',requestId:'demo-'+tag,values:{reference:'DEMO-'+tag.toUpperCase(),amount,priority,date:now.toISOString().slice(0,10)}});
   await runtime.submit(actor('staff'),id,make('accepted',80,'low'));
   await runtime.submit(actor('staff'),id,make('pending',500,'high'));
   const approved=await runtime.submit(actor('staff'),id,make('approved',800));
   const wid=approved.workflowIds[0];
   let rev=1;if(i===0){const first=await runtime.decide(actor('manager'),id,wid,{revision:rev,decision:'approve',requestId:'demo-manager'});rev=first.revision;}
   await runtime.decide(actor('owner'),id,wid,{revision:rev,decision:'approve',requestId:'demo-owner'});
   return 'created';
  });
  results.push({id,name,productId:p.id,status:outcome});onClient(results.at(-1));
 }
 return results;
}
module.exports={seedDemo,seedConfiguration};
