'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {product,listProducts,resolveFeatures}=require('../src/core/catalog');
const {authorize}=require('../src/core/access');
const {tenantFilter,tenantCollection,ensureCoreIndexes}=require('../src/core/tenant-store');
const now=1700000000000;
function fixture(overrides={}){
  return {identity:{userId:'user_1'},tenant:{id:'rest_a',productId:'restaurant',status:'active',subscription:{status:'active',validUntil:now+10000},planFeatures:{billing:true,tables:true},featureOverrides:{advance_booking:true}},
    membership:{tenantId:'rest_a',productId:'restaurant',userId:'user_1',status:'active',role:'owner'},permission:'feature.write',feature:'billing',now,...overrides};
}
test('nine product definitions use distinct server-selected databases',()=>{
  const all=listProducts();assert.equal(all.length,9);
  assert.equal(new Set(all.map(p=>p.database)).size,9);
  assert.equal(product('inventory').database,'saryuit_inventory');
  assert.throws(()=>product('constructor'),/UNKNOWN_PRODUCT/);
  const p=product('restaurant');p.features.billing.push('x');assert.deepEqual(product('restaurant').features.billing,[]);
});
test('feature flags default off, permit client overrides, enforce dependencies',()=>{
  const a=resolveFeatures('restaurant',{billing:true,tables:true},{advance_booking:true});
  const b=resolveFeatures('restaurant',{billing:true,tables:true},{tables:false,advance_booking:true});
  assert.equal(a.advance_booking,true);assert.equal(b.advance_booking,false);assert.equal(b.billing,true);assert.equal(b.inventory,false);
  assert.throws(()=>resolveFeatures('restaurant',{not_a_feature:true}),/INVALID_FEATURE_FLAG/);
  assert.throws(()=>resolveFeatures('restaurant',{billing:'true'}),/INVALID_FEATURE_FLAG/);
});
test('tenant scope requires matching active membership and a valid subscription',()=>{
  const a=fixture();const scope=authorize(a);assert.equal(scope.tenantId,'rest_a');
  for(const membership of [{...a.membership,tenantId:'rest_b'},{...a.membership,productId:'school'},{...a.membership,userId:'user_2'},{...a.membership,status:'disabled'}]){
    assert.throws(()=>authorize({...a,membership}),/MEMBERSHIP_REQUIRED/);
  }
  assert.throws(()=>authorize({...a,identity:null}),/AUTH_REQUIRED/);
  assert.throws(()=>authorize({...a,tenant:{...a.tenant,status:'suspended'}}),/TENANT_UNAVAILABLE/);
  assert.throws(()=>authorize({...a,tenant:{...a.tenant,subscription:{status:'active',validUntil:now}}}),/SUBSCRIPTION_REQUIRED/);
});
test('disabled feature, role and unknown permissions fail closed',()=>{
  const a=fixture();
  assert.throws(()=>authorize({...a,feature:'inventory'}),/FEATURE_DISABLED/);
  assert.throws(()=>authorize({...a,membership:{...a.membership,role:'viewer'}}),/PERMISSION_DENIED/);
  assert.throws(()=>authorize({...a,membership:{...a.membership,role:'superadmin'}}),/PERMISSION_DENIED/);
  assert.throws(()=>authorize({...a,permission:'unknown'}),/PERMISSION_DENIED/);
});
test('tenant query cannot replace its mandatory filter or use forged scope',()=>{
  const scope=authorize(fixture());
  assert.deepEqual(tenantFilter(scope,{tenantId:'rest_b'}),{$and:[{tenantId:'rest_a',productId:'restaurant'},{tenantId:'rest_b'}]});
  assert.throws(()=>tenantFilter({...scope}),/AUTHORIZATION_REQUIRED/);
});
test('data gateway binds product, feature and tenant; write scope cannot modify identifiers',async()=>{
  const calls=[];
  const client={db(name){calls.push(['db',name]);return{collection(name){calls.push(['collection',name]);return{
    findOne(filter){calls.push(['findOne',filter]);return Promise.resolve(null);},
    insertOne(doc){calls.push(['insertOne',doc]);return Promise.resolve({});},
    updateOne(filter,update,options){calls.push(['updateOne',filter,update,options]);return Promise.resolve({});}
  };}};}};
  const scope=authorize(fixture());
  const gateway=tenantCollection(client,scope,'billing_invoices');
  await gateway.insertOne({total:100});
  assert.deepEqual(calls[2],['insertOne',{total:100,tenantId:'rest_a',productId:'restaurant'}]);
  await gateway.updateOne({number:'1'},{total:200});
  assert.deepEqual(calls[3][1].$and[0],{tenantId:'rest_a',productId:'restaurant'});
  assert.equal(calls[3][3].upsert,false);
  assert.throws(()=>gateway.insertOne({tenantId:'rest_b'}),/RESERVED_FIELD/);
  assert.throws(()=>gateway.updateOne({}, {'tenantId.x':'evil'}),/RESERVED_FIELD/);
  assert.throws(()=>tenantCollection(client,scope,'tables_bookings'),/INVALID_COLLECTION/);
  const read=authorize(fixture({permission:'feature.read'}));
  assert.throws(()=>tenantCollection(client,read,'billing_invoices').insertOne({total:10}),/WRITE_DENIED/);
});
test('core index definitions include unique membership and domain constraints',async()=>{
  const calls=[];const db={collection(name){return{async createIndex(keys,options){calls.push({name,keys,options});}};}};
  await ensureCoreIndexes(db);
  assert.equal(calls.length,5);
  assert.equal(calls.find(x=>x.options.name==='unique_membership').options.unique,true);
  assert.equal(calls.find(x=>x.options.name==='unique_hostname').options.unique,true);
});
