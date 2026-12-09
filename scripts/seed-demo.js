'use strict';
const {MongoClient}=require('mongodb');
const {mongoStore}=require('../src/core/mongo-store');
const {seedDemo}=require('../src/core/demo-seed');
(async()=>{
 if(!process.argv.includes('--apply'))throw Error('Explicit --apply required');
 if(!process.env.MONGO_URI)throw Error('Database configuration required');
 const client=new MongoClient(process.env.MONGO_URI,{maxPoolSize:3,serverSelectionTimeoutMS:10000});
 try{
  await client.connect();
  const store=mongoStore(client,process.env.CORE_DB||'saryuit_core');
  await store.init();
  const admin=await store.findUserByEmail('abhishek.kumar@saryuit.com');
  const results=await seedDemo(store,admin,{onClient:r=>console.log('DEMO',r.status,r.productId,r.id)});
  console.log(JSON.stringify({demoClients:results.length,created:results.filter(r=>r.status==='created').length,existing:results.filter(r=>r.status==='existing').length}));
 }finally{await client.close();}
})().catch(e=>{console.error('Demo seed failed:',e.name,e.code||'');process.exitCode=1;});
