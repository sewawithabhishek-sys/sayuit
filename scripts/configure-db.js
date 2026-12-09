'use strict';
// Read a password from stdin. Invoke on Ubuntu with a hidden shell prompt.
// Never pass the password as a command argument or commit the resulting file.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {MongoClient}=require('mongodb');
(async()=>{
  const pass=fs.readFileSync(0,'utf8').replace(/\r?\n$/,'');
  if(!pass) throw new Error('Missing password');
  const uri='mongodb+srv://backend_user:'+encodeURIComponent(pass)+'@backenddb.shujkhs.mongodb.net/?retryWrites=true&w=majority';
  const client=new MongoClient(uri,{serverSelectionTimeoutMS:10000,maxPoolSize:2});
  try{
    await client.connect();
    const db=client.db('saryuit');
    await db.command({ping:1});
    const collection=db.collection('_connection_test');
    const record=await collection.insertOne({purpose:'deployment-check',createdAt:new Date()});
    try {if(!await collection.findOne({_id:record.insertedId})) throw new Error('Read verification failed');}
    finally {await collection.deleteOne({_id:record.insertedId});}
    const dir=path.join(os.homedir(),'.config','saryuit');
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const target=path.join(dir,'backend.env');
    const temp=target+'.'+process.pid+'.tmp';
    fs.writeFileSync(temp,'HOST=127.0.0.1\nPORT=5000\nMONGO_DB=saryuit\nCORE_DB=saryuit_core\nTRUST_NGINX_PROXY=true\nMONGO_URI='+uri+'\nCORS_ORIGINS=https://saryuit.com,https://www.saryuit.com,https://sayuit.vercel.app,https://admin.saryuit.com\n',{mode:0o600,flag:'wx'});
    fs.renameSync(temp,target);
    console.log('ATLAS_PING_AND_CRUD_OK');
    console.log('Private server configuration saved. Restart saryuit-backend with PM2.');
  } finally {await client.close();}
})().catch(e=>{console.error('Database configuration failed: '+e.name+(e.code?' (code '+e.code+')':''));process.exitCode=1;});
