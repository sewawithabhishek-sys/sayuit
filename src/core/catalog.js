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
function product(id) {
  if (typeof id !== 'string' || !Object.hasOwn(definitions,id)) throw new Error('UNKNOWN_PRODUCT');
  const d=definitions[id];
  return {id,database:d.database,features:structuredClone(d.features)};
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
module.exports={product,listProducts,resolveFeatures};
