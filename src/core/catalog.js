'use strict';
const definitions = {
  company: { database: 'saryuit', features: { enquiries: [] } },
  restaurant: { database: 'saryuit_restaurant', features: {
    billing: [], tables: [], qr_menu: [], inventory: [], online_ordering: ['qr_menu'],
    kitchen_display: [], employees: [], custom_reports: [], whatsapp_billing: ['billing'],
    multi_branch: [], advance_booking: ['tables']
  }},
  school: { database: 'saryuit_school', features: { students: [], attendance: ['students'], fees: ['students'], examinations: ['students'], transport: ['students'] } },
  college: { database: 'saryuit_college', features: { students: [], courses: [], attendance: ['students'], fees: ['students'], examinations: ['students','courses'] } },
  billing: { database: 'saryuit_billing', features: { invoices: [], inventory: [], reports: ['invoices'] } },
  retail: { database: 'saryuit_retail', features: { pos: [], inventory: [], reports: ['pos'] } },
  inventory: { database: 'saryuit_inventory', features: { items: [], stock: ['items'], purchases: ['items','stock'], transfers: ['stock'], reports: ['stock'] } },
  crm: { database: 'saryuit_crm', features: { contacts: [], leads: [], followups: ['leads'], reports: [] } },
  ecommerce: { database: 'saryuit_ecommerce', features: { catalog: [], orders: ['catalog'], payments: ['orders'], inventory: ['catalog'] } }
};
let registry=new Map();
function featuresOf(id,map=registry){
 if(typeof id!=='string'||!Object.hasOwn(definitions,id))throw Error('UNKNOWN_PRODUCT');
 const custom=map.get(id)||[];
 return {...structuredClone(definitions[id].features),...Object.fromEntries(custom.map(m=>[m.key,[...m.dependencies]]))};
}
function cleanModule(row,map=registry){
 if(!row||typeof row.productId!=='string'||!Object.hasOwn(definitions,row.productId))throw Error('UNKNOWN_PRODUCT');
 const features=featuresOf(row.productId,map),existing=map.get(row.productId)||[];
 if(typeof row.key!=='string'||!/^[a-z][a-z0-9_]{0,39}$/.test(row.key)||['constructor','prototype','__proto__'].includes(row.key)||Object.hasOwn(features,row.key))throw Error('INVALID_OR_DUPLICATE_MODULE');
 if(existing.length>=30||typeof row.label!=='string'||!row.label.trim()||row.label.length>80)throw Error('INVALID_MODULE');
 if(!Array.isArray(row.dependencies)||row.dependencies.length>10||new Set(row.dependencies).size!==row.dependencies.length||row.dependencies.some(k=>typeof k!=='string'||!Object.hasOwn(features,k)))throw Error('INVALID_MODULE_DEPENDENCY');
 return {productId:row.productId,key:row.key,label:row.label.trim(),dependencies:[...row.dependencies],kind:'generic'};
}
function installModule(row){const clean=cleanModule(row);registry.set(clean.productId,[...(registry.get(clean.productId)||[]),clean]);return structuredClone(clean);}
function loadModules(rows){
 if(!Array.isArray(rows)||rows.length>270)throw Error('INVALID_MODULE_REGISTRY');
 const next=new Map(),pending=[...rows];
 while(pending.length){
  let progress=false;
  for(let i=pending.length-1;i>=0;i--){
   try{const m=cleanModule(pending[i],next);next.set(m.productId,[...(next.get(m.productId)||[]),m]);pending.splice(i,1);progress=true;}
   catch(e){if(e.message!=='INVALID_MODULE_DEPENDENCY')throw e;}
  }
  if(!progress)throw Error('INVALID_MODULE_DEPENDENCY');
 }
 registry=next;
}
function product(id) {
 const features=featuresOf(id),d=definitions[id],customModules=structuredClone(registry.get(id)||[]);
 return {id,database:d.database,features,customModules};
}
function listProducts() {return Object.keys(definitions).map(product);}
function resolveFeatures(productId, planFeatures = {}, overrides = {}) {
  const {features}=product(productId);
  for(const source of [planFeatures,overrides]) {
    if (!source || Object.getPrototypeOf(source)!==Object.prototype) throw new Error('INVALID_FEATURE_MAP');
    for(const [key,value] of Object.entries(source)) {
      if(!Object.hasOwn(features,key) || typeof value!=='boolean') throw new Error('INVALID_FEATURE_FLAG');
    }
  }
  const requested=Object.fromEntries(Object.keys(features).map(key=>[key,Object.hasOwn(overrides,key)?overrides[key]:planFeatures[key]===true]));
  const resolved={};
  const visiting=new Set();
  function enabled(key) {
    if(Object.hasOwn(resolved,key)) return resolved[key];
    if(visiting.has(key)) throw new Error('FEATURE_DEPENDENCY_CYCLE');
    visiting.add(key);
    const value=requested[key] && features[key].every(enabled);
    visiting.delete(key);
    return resolved[key]=value;
  }
  for(const key of Object.keys(features)) enabled(key);
  return Object.freeze(resolved);
}
module.exports={product,listProducts,resolveFeatures,cleanModule,installModule,loadModules};
