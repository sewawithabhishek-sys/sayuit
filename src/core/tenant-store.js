'use strict';
const {product}=require('./catalog');
const {requireScope,AccessDenied}=require('./access');
const collectionPattern=/^[a-z][a-z0-9_]{0,63}$/;
const reserved=new Set(['tenantId','productId','_id','__proto__','constructor','prototype']);
function plain(value){return value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;}
function safeFields(data){
  if(!plain(data)||!Object.keys(data).length) throw new Error('INVALID_DOCUMENT');
  for(const key of Object.keys(data)){
    if(reserved.has(key)||key.startsWith('$')||key.includes('.')) throw new Error('RESERVED_FIELD');
  }
  return data;
}
function tenantFilter(scope,filter={}){
  requireScope(scope);
  if(!plain(filter)) throw new Error('INVALID_FILTER');
  // Caller is application code, not raw request input. Mandatory scope cannot be overwritten.
  return {$and:[{tenantId:scope.tenantId,productId:scope.productId},filter]};
}
function tenantCollection(client,scope,collectionName){
  requireScope(scope);
  if(!scope.feature||!['feature.read','feature.write'].includes(scope.permission)) throw new AccessDenied('FEATURE_SCOPE_REQUIRED');
  // Collection names are defined by trusted product module code, never an HTTP parameter.
  if(typeof collectionName!=='string'||!collectionPattern.test(collectionName)||!collectionName.startsWith(scope.feature+'_')) throw new Error('INVALID_COLLECTION');
  const collection=client.db(product(scope.productId).database).collection(collectionName);
  const write=()=>{if(scope.permission!=='feature.write')throw new AccessDenied('WRITE_DENIED');};
  return Object.freeze({
    findOne(filter={}){return collection.findOne(tenantFilter(scope,filter));},
    find(filter={},limit=100){
      if(!Number.isInteger(limit)||limit<1||limit>100)throw new Error('INVALID_LIMIT');
      return collection.find(tenantFilter(scope,filter)).limit(limit).toArray();
    },
    insertOne(data){
      write();safeFields(data);
      return collection.insertOne({...data,tenantId:scope.tenantId,productId:scope.productId});
    },
    updateOne(filter,changes){
      write();safeFields(changes);
      return collection.updateOne(tenantFilter(scope,filter),{$set:changes},{upsert:false});
    },
    deleteOne(filter){write();return collection.deleteOne(tenantFilter(scope,filter));}
  });
}
async function ensureCoreIndexes(db){
  await db.collection('tenants').createIndex({productId:1,slug:1},{unique:true,name:'unique_product_slug'});
  await db.collection('memberships').createIndex({tenantId:1,productId:1,userId:1},{unique:true,name:'unique_membership'});
  await db.collection('memberships').createIndex({userId:1,status:1},{name:'user_memberships'});
  await db.collection('domains').createIndex({hostname:1},{unique:true,name:'unique_hostname'});
  await db.collection('audit_events').createIndex({tenantId:1,productId:1,createdAt:-1},{name:'tenant_audit_history'});
}
module.exports={tenantFilter,tenantCollection,ensureCoreIndexes};
