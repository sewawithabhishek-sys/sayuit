'use strict';
const http = require('node:http');
const { MongoClient } = require('mongodb');
const {mongoStore}=require('./src/core/mongo-store');
const {makeCoreHttp,handleCoreError}=require('./src/core/http');

function createApp({checkDb=async()=>false,origins=[],core=null}={}){
  const allowed=new Set(origins);
  return http.createServer(async(req,res)=>{
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Vary','Origin');
    const send=(status,body)=>{if(res.writableEnded||res.destroyed)return;res.writeHead(status);res.end(JSON.stringify(body));};
    const origin=req.headers.origin;
    if(origin&&!allowed.has(origin))return send(403,{error:'Origin not allowed'});
    if(origin)res.setHeader('Access-Control-Allow-Origin',origin);
    if(req.method==='OPTIONS'){
      res.setHeader('Access-Control-Allow-Methods','GET, POST, PATCH, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age','600');
      res.writeHead(204);return res.end();
    }
    try{
      const url=new URL(req.url||'/','http://localhost');
      const path=url.pathname;
      if(path==='/api/v1/core'||path.startsWith('/api/v1/core/')){
        if(!core)return send(503,{error:'CORE_UNAVAILABLE'});
        return await core(req,url,send);
      }
      if(req.method!=='GET')return send(405,{error:'Method not allowed'});
      if(['/','/health','/api/health'].includes(path))return send(200,{status:'ok',service:'saryuit-backend'});
      if(['/ready','/api/ready'].includes(path)){
        let ready=false;try{ready=await checkDb();}catch{}
        return send(ready?200:503,{status:ready?'ready':'not_ready',database:ready?'connected':'unavailable'});
      }
      return send(404,{error:'Not found'});
    }catch(err){return handleCoreError(err,send);}
  });
}
async function start(){
  const port=Number(process.env.PORT||5000),host=process.env.HOST||'127.0.0.1';
  const origins=(process.env.CORS_ORIGINS||'https://saryuit.com,https://www.saryuit.com,https://sayuit.vercel.app,https://admin.saryuit.com').split(',').map(s=>s.trim()).filter(Boolean);
  const client=process.env.MONGO_URI?new MongoClient(process.env.MONGO_URI,{maxPoolSize:5,minPoolSize:0,serverSelectionTimeoutMS:5000,connectTimeoutMS:5000}):null;
  const store=client?mongoStore(client,process.env.CORE_DB||'saryuit_core'):null;
  let initialized=false,lastInit=0,initPending;
  async function ensureReady(){
    if(!store)return false;
    if(initialized)return true;
    if(!initPending&&Date.now()-lastInit<15000)return false;
    if(!initPending){lastInit=Date.now();initPending=store.init().then(()=>{initialized=true;console.log('Core indexes ready');return true;},()=>{console.error('Core index initialization failed');return false;}).finally(()=>{initPending=null;});}
    return initPending;
  }
  if(store)void ensureReady();
  let lastCheck=0,cached=false,pending;
  const checkDb=async()=>{
    if(!client||!await ensureReady())return false;
    if(Date.now()-lastCheck<5000)return cached;
    if(!pending)pending=client.db(process.env.MONGO_DB||'saryuit').command({ping:1}).then(()=>true,()=>false).then(result=>{cached=result;lastCheck=Date.now();return result;}).finally(()=>{pending=null;});
    return pending;
  };
  const core=store?makeCoreHttp(store,{ready:ensureReady,trustProxy:process.env.TRUST_NGINX_PROXY==='true'}):null;
  const server=createApp({origins,checkDb,core});
  server.requestTimeout=15000;server.headersTimeout=10000;
  server.listen(port,host,()=>console.log('Saryu IT API listening on '+host+':'+port));
  const stop=()=>{server.close(async()=>{if(client)await client.close();process.exit(0);});setTimeout(()=>process.exit(1),10000).unref();};
  process.once('SIGTERM',stop);process.once('SIGINT',stop);
}
if(require.main===module)start().catch(()=>{console.error('Startup failed');process.exit(1);});
module.exports={createApp};
