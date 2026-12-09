'use strict';
// Local CLI only: load Mongo URI from a protected env file and pass password via stdin.
const fs=require('node:fs');
const {MongoClient}=require('mongodb');
const {hashPassword,newUser}=require('../src/core/auth');
const {mongoStore}=require('../src/core/mongo-store');
(async()=>{
  if(!process.env.MONGO_URI)throw new Error('Missing database configuration');
  const email=process.argv[2],name=process.argv[3]||'Platform Administrator';
  const password=fs.readFileSync(0,'utf8').replace(/\r?\n$/,'');
  const client=new MongoClient(process.env.MONGO_URI,{maxPoolSize:2,serverSelectionTimeoutMS:10000});
  try{
    const store=mongoStore(client,process.env.CORE_DB||'saryuit_core');await store.init();
    const db=client.db(process.env.CORE_DB||'saryuit_core');
    if(await db.collection('users').findOne({platformRole:'superadmin'}))throw new Error('Super admin already exists');
    const user=newUser({email,name,passwordHash:await hashPassword(password),platformRole:'superadmin'});
    user._id='platform-superadmin';
    await store.atomic(async tx=>{
      await tx.createUser(user);
      await tx.addAudit({_id:require('node:crypto').randomUUID(),actorId:user._id,action:'platform.bootstrapped',targetId:user._id,tenantId:null,productId:null,createdAt:new Date()});
    });
    console.log('SUPERADMIN_CREATED');
  }finally{await client.close();}
})().catch(e=>{console.error('Bootstrap failed:',e.name);process.exitCode=1;});
