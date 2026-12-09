'use strict';
// Uses a randomly named, disposable database, never the production database.
const {randomUUID}=require('node:crypto');
const {MongoClient}=require('mongodb');
const {mongoStore}=require('../src/core/mongo-store');
const {scenario}=require('../test/helpers/admin-scenario.cjs');
async function main(){
 if(!process.env.MONGO_URI)throw Error('MongoDB test connection is not configured');
 const name='saryu_admtest_'+randomUUID().replace(/-/g,'').slice(0,20);
 const client=new MongoClient(process.env.MONGO_URI,{maxPoolSize:4,serverSelectionTimeoutMS:10000});
 const collections=['users','sessions','plans','tenants','memberships','domains','audit_events','config_versions','config_drafts','form_records','workflow_runs','notification_events','module_registry','attachments','admin_policy_versions','admin_templates','delegated_config_requests','admin_security'];
 let passed=false;
 try{await client.connect();const store=mongoStore(client,name);await store.init();await scenario(store,{concurrency:true,log:console.log});passed=true;}
 finally{try{for(const c of collections){const db=client.db(name);if(await db.listCollections({name:c},{nameOnly:true}).hasNext())await db.collection(c).drop();}}finally{await client.close();}}
 if(passed)console.log('ATLAS_ADMIN_INTEGRATION_OK; isolated collections removed');
}
main().catch(e=>{console.error('Atlas admin test failed:',e.name,e.code||'',e.message);if(e.name==='AssertionError')console.error(e.stack);process.exitCode=1;});
