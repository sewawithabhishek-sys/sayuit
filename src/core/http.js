'use strict';
const {CoreError,fail}=require('./validation');
const {makeAuth,makeLimiter,userView}=require('./auth');
const {makeService}=require('./service');
const {makeRuntime,demoActor}=require('./runtime');
const {makeDelegation}=require('./delegation');
const {makeSecurity}=require('./admin-security');
const MAX_BODY=32768;
const {ATTACHMENT_BODY}=require('./attachments');
async function body(req,max=MAX_BODY){
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))fail('JSON_REQUIRED',415);
  if(Number(req.headers['content-length'])>max)fail('BODY_TOO_LARGE',413);
  const chunks=[];let n=0;
  for await(const chunk of req){n+=chunk.length;if(n>max)fail('BODY_TOO_LARGE',413);chunks.push(chunk);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail('INVALID_JSON');}
}
function bearer(req){const match=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'');if(!match)fail('AUTH_REQUIRED',401);return match[1];}
const idPattern=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
function makeCoreHttp(store,{ready=async()=>true,trustProxy=false,clock=Date.now,mfaKey}={}){
  const auth=makeAuth(store,{clock,mfaKey}),security=makeSecurity(store,{clock,key:mfaKey}),service=makeService(store),rate=makeLimiter({limit:300,windowMs:60000}),passwordRate=makeLimiter({limit:4,windowMs:60000});
  const runtime=makeRuntime(store),delegation=makeDelegation(store,{clock});
  let passwordOps=0;
  return async(req,url,send)=>{
    if(!await ready())fail('CORE_UNAVAILABLE',503);
    const path=url.pathname.replace(/\/$/,'');
    const method=req.method;
    const source=trustProxy&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)?
      String(req.headers['x-real-ip']||req.socket.remoteAddress).slice(0,100):req.socket.remoteAddress||'unknown';
    rate(source,clock());
    if(path==='/api/v1/core/auth/login'&&method==='POST')return send(200,await auth.login(await body(req),source,String(req.headers['user-agent']||'Unknown device').slice(0,300)));
    if(path==='/api/v1/core/auth/refresh'&&method==='POST')return send(200,await auth.refresh(await body(req)));
    const token=bearer(req),{user,sessionId}=await auth.authenticate(token);
    if(path==='/api/v1/core/auth/logout'&&method==='POST'){await auth.logout(token);return send(200,{status:'ok'});}
    if(path==='/api/v1/core/auth/change-password'&&method==='POST'){
      passwordRate(user._id,clock());if(passwordOps>=1)fail('TRY_LATER',429);passwordOps++;
      try{return send(200,await service.changePassword(user,await body(req)));}finally{passwordOps--;}
    }
    if(path==='/api/v1/core/auth/security'&&method==='GET')return send(200,await security.status(user));
    if(path==='/api/v1/core/auth/sessions'&&method==='GET')return send(200,await security.sessions(user,sessionId));
    if(path==='/api/v1/core/auth/login-history'&&method==='GET')return send(200,await security.history(user));
    let ownSession=/^\/api\/v1\/core\/auth\/sessions\/([^/]+)\/revoke$/.exec(path);
    if(ownSession&&method==='POST'){require('./validation').object(await body(req),[]);return send(200,await security.revoke(user,ownSession[1]));}
    const mfa=/^\/api\/v1\/core\/auth\/mfa\/(begin|confirm|disable)$/.exec(path);
    if(mfa&&method==='POST'){passwordRate(user._id,clock());if(passwordOps>=1)fail('TRY_LATER',429);passwordOps++;try{return send(200,await security[mfa[1]](user,await body(req)));}finally{passwordOps--;}}
    if(path==='/api/v1/core/me'&&method==='GET')return send(200,userView(user));
    if(path==='/api/v1/core/my-tenants'&&method==='GET')return send(200,await service.myTenants(user));
    let match=/^\/api\/v1\/core\/tenants\/([^/]+)\/config$/.exec(path);
    if(match&&method==='GET'){if(!idPattern.test(match[1]))fail('NOT_FOUND',404);return send(200,await service.tenantConfig(user,match[1]));}
    match=/^\/api\/v1\/core\/tenants\/([^/]+)\/runtime\/(definitions|forms|workflows|reports|templates|notifications|attachments)(?:\/([^/]+)\/(decide|retry))?$/.exec(path);
    if(match&&idPattern.test(match[1])&&(!match[3]||idPattern.test(match[3]))){
      const [,id,op,rid,action]=match,q=Object.fromEntries(url.searchParams);
      if(op==='definitions'&&!rid&&method==='GET')return send(200,await runtime.definitions(user,id));
      if(op==='forms'&&!rid&&method==='GET')return send(200,await runtime.records(user,id,q));
      if(op==='forms'&&!rid&&method==='POST')return send(200,await runtime.submit(user,id,await body(req)));
      if(op==='workflows'&&!rid&&method==='GET')return send(200,await runtime.workflows(user,id,q));
      if(op==='workflows'&&!rid&&method==='POST')return send(200,await runtime.start(user,id,await body(req)));
      if(op==='workflows'&&rid&&action==='decide'&&method==='POST')return send(200,await runtime.decide(user,id,rid,await body(req)));
      if(op==='reports'&&!rid&&method==='POST')return send(200,await runtime.report(user,id,await body(req)));
      if(op==='templates'&&!rid&&method==='POST')return send(200,await runtime.render(user,id,await body(req)));
      if(op==='notifications'&&!rid&&method==='GET')return send(200,await runtime.notifications(user,id,q));
      if(op==='notifications'&&rid&&action==='retry'&&method==='POST')return send(200,await runtime.retryNotification(user,id,rid,await body(req)));
      if(op==='attachments'&&!rid&&method==='POST')return send(201,await runtime.uploadAttachment(user,id,await body(req,ATTACHMENT_BODY)));
      if(op==='attachments'&&!rid&&method==='GET')return send(200,await runtime.getAttachment(user,id,q));
    }
    // Peer preview is a dedicated read-only API. It never issues a target session.
    if(path==='/api/v1/core/delegated/peer-admins'||path.startsWith('/api/v1/core/delegated/peer-admins/')){
      if(method!=='GET')fail('READ_ONLY_PREVIEW',403);
      if(path.endsWith('/peer-admins'))return send(200,await delegation.peerAdmins(user));
      const peer=/^\/api\/v1\/core\/delegated\/peer-admins\/([^/]+)\/(access|rows)$/.exec(path);
      if(!peer||!idPattern.test(peer[1]))fail('NOT_FOUND',404);
      if(peer[2]==='access')return send(200,await delegation.peerAccess(user,peer[1]));
      if(url.searchParams.has('action'))fail('READ_ONLY_PREVIEW',403);
      return send(200,await delegation.peerRows(user,peer[1],url.searchParams.get('section'),Number(url.searchParams.get('page')||0)));
    }
    if(path==='/api/v1/core/delegated/access'&&method==='GET')return send(200,delegation.access(user));
    if(path==='/api/v1/core/delegated/config-requests'&&method==='GET')return send(200,await delegation.requests(user,url.searchParams.get('tenantId'),Number(url.searchParams.get('page')||0)));
    match=/^\/api\/v1\/core\/delegated\/config-requests\/([^/]+)\/decide$/.exec(path);
    if(match&&method==='POST')return send(200,await delegation.decideConfig(user,match[1],await body(req)));
    match=/^\/api\/v1\/core\/delegated\/configuration\/([^/]+)\/request$/.exec(path);
    if(match&&method==='POST')return send(201,await delegation.requestConfig(user,match[1],await body(req)));
    match=/^\/api\/v1\/core\/delegated\/([a-z]+)\/([^/]+)\/archive$/.exec(path);
    if(match&&method==='POST')return send(200,await delegation.archive(user,match[1],match[2],await body(req)));
    match=/^\/api\/v1\/core\/delegated\/([a-z]+)(?:\/([^/]+))?$/.exec(path);
    if(match){
      const [,section,id]=match;
      if(id&&!idPattern.test(id))fail('NOT_FOUND',404);
      if(method==='GET'&&id)return send(200,await delegation.detail(user,section,id));
      if(method==='GET'&&!id){const action=url.searchParams.get('action')||'view';if(!['view','export'].includes(action))fail('ACTION_DENIED',403);return send(200,await delegation.listRows(user,section,{action,page:Number(url.searchParams.get('page')||0)}));}
      if(method==='PATCH'&&id)return send(200,await delegation.edit(user,section,id,await body(req)));
      if(method==='POST'&&!id){if(section==='users'){if(passwordOps>=1)fail('TRY_LATER',429);passwordOps++;try{return send(201,await delegation.create(user,section,await body(req)));}finally{passwordOps--;}}return send(201,await delegation.create(user,section,await body(req)));}
    }
    if(user.platformRole!=='superadmin')fail('FORBIDDEN',403);
    const root='/api/v1/core/admin';
    const after=url.searchParams.get('after')||undefined;if(after&&!idPattern.test(after))fail('INVALID_CURSOR');
    // The authenticated actor remains the real Super Admin. The target is context only.
    match=/^\/api\/v1\/core\/admin\/platform-admins\/([^/]+)\/control\/([a-z-]+)(?:\/([^/]+)(?:\/(archive|decide))?)?$/.exec(path);
    if(match&&idPattern.test(match[1])&&(!match[3]||idPattern.test(match[3]))){
      const [,target,section,id,op]=match;
      await delegation.controlTarget(user,target);
      if(section==='access'&&!id&&method==='GET')return send(200,await delegation.controlAccess(user,target));
      if(section==='config-requests'){
        if(!id&&method==='GET')return send(200,await delegation.requests(user,url.searchParams.get('tenantId'),Number(url.searchParams.get('page')||0)));
        if(id&&op==='decide'&&method==='POST')return send(200,await delegation.decideConfig(user,id,await body(req)));
        fail('NOT_FOUND',404);
      }
      if(!id&&method==='GET'){const action=url.searchParams.get('action')||'view';if(!['view','export'].includes(action))fail('ACTION_DENIED',403);return send(200,await delegation.listRows(user,section,{action,page:Number(url.searchParams.get('page')||0),rootControl:true}));}
      if(!id&&method==='POST'){if(section==='users'){if(passwordOps>=1)fail('TRY_LATER',429);passwordOps++;try{return send(201,await delegation.create(user,section,await body(req),{rootControl:true}));}finally{passwordOps--;}}return send(201,await delegation.create(user,section,await body(req),{rootControl:true}));}
      if(id&&op==='archive'&&method==='POST')return send(200,await delegation.archive(user,section,id,await body(req),{rootControl:true}));
      if(id&&!op&&method==='PATCH')return send(200,await delegation.edit(user,section,id,await body(req),{rootControl:true}));
      fail('NOT_FOUND',404);
    }
    if(path===root+'/platform-admin-schema'&&method==='GET')return send(200,delegation.schema(user));
    if(path===root+'/admin-templates'){
      if(method==='GET')return send(200,await delegation.templates(user,after));
      if(method==='POST')return send(201,await delegation.saveTemplate(user,await body(req)));
    }
    match=/^\/api\/v1\/core\/admin\/admin-templates\/([^/]+)$/.exec(path);
    if(match&&method==='PATCH')return send(200,await delegation.saveTemplate(user,await body(req),match[1]));
    if(path===root+'/config-requests'&&method==='GET')return send(200,await delegation.requests(user,url.searchParams.get('tenantId'),Number(url.searchParams.get('page')||0)));
    match=/^\/api\/v1\/core\/admin\/config-requests\/([^/]+)\/decide$/.exec(path);
    if(match&&method==='POST')return send(200,await delegation.decideConfig(user,match[1],await body(req)));
    if(path===root+'/platform-admin-records'&&method==='GET')return send(200,await delegation.choices(user,url.searchParams.get('section'),Number(url.searchParams.get('page')||0)));
    match=/^\/api\/v1\/core\/admin\/platform-admins\/([^/]+)\/(sessions|login-history)(?:\/([^/]+)\/revoke)?$/.exec(path);
    if(match&&idPattern.test(match[1])){
      if(method==='GET'&&!match[3])return send(200,await (match[2]==='sessions'?security.sessions(user,sessionId,match[1]):security.history(user,match[1])));
      if(method==='POST'&&match[2]==='sessions'&&match[3]){require('./validation').object(await body(req),[]);return send(200,await security.revoke(user,match[3],match[1]));}
    }
    if(path===root+'/platform-admins'){
      if(method==='GET')return send(200,await delegation.admins(user,after));
      if(method==='POST'){if(passwordOps>=1)fail('TRY_LATER',429);passwordOps++;try{return send(201,await delegation.createAdmin(user,await body(req)));}finally{passwordOps--;}}
    }
    match=/^\/api\/v1\/core\/admin\/platform-admins\/([^/]+)(?:\/(history|preview))?$/.exec(path);
    if(match&&idPattern.test(match[1])){
      const [,id,op]=match;
      if(!op&&method==='PATCH')return send(200,await delegation.updateAdmin(user,id,await body(req)));
      if(op==='history'&&method==='GET')return send(200,await delegation.history(user,id));
      if(op==='preview'&&method==='GET')return send(200,await delegation.preview(user,id,url.searchParams.get('section'),Number(url.searchParams.get('page')||0)));
    }
    if(path===root+'/products'&&method==='GET')return send(200,service.products(user));
    match=/^\/api\/v1\/core\/admin\/products\/([^/]+)\/modules$/.exec(path);
    if(match&&idPattern.test(match[1])&&method==='POST')return send(201,await service.registerModule(user,match[1],await body(req)));
    if(path===root+'/users'&&method==='GET')return send(200,await service.users(user,after));
    if(path===root+'/users'&&method==='POST'){
      if(passwordOps>=1)fail('TRY_LATER',429);passwordOps++;
      try{return send(201,await service.createUser(user,await body(req)));}finally{passwordOps--;}
    }
    if(path===root+'/plans'){
      if(method==='GET')return send(200,await service.plans(user,after));
      if(method==='POST')return send(201,await service.createPlan(user,await body(req)));
    }
    match=/^\/api\/v1\/core\/admin\/plans\/([^/]+)$/.exec(path);
    if(match&&idPattern.test(match[1])&&method==='PATCH')return send(200,await service.updatePlan(user,match[1],await body(req)));
    if(path===root+'/tenants'){
      if(method==='GET')return send(200,await service.tenants(user,after));
      if(method==='POST')return send(201,await service.createTenant(user,await body(req)));
    }
    match=/^\/api\/v1\/core\/admin\/tenants\/([^/]+)(?:\/(members|domains)(?:\/([^/]+))?)?$/.exec(path);
    if(match&&idPattern.test(match[1])&&(!match[3]||idPattern.test(match[3]))){
      const [,tenantId,sub,memberId]=match;
      if(!sub&&method==='GET')return send(200,await service.tenant(user,tenantId));
      if(!sub&&method==='PATCH')return send(200,await service.updateTenant(user,tenantId,await body(req)));
      if(sub==='members'&&!memberId&&method==='GET')return send(200,await service.members(user,tenantId,after));
      if(sub==='members'&&!memberId&&method==='POST')return send(201,await service.addMember(user,tenantId,await body(req)));
      if(sub==='members'&&memberId&&method==='PATCH')return send(200,await service.updateMember(user,tenantId,memberId,await body(req)));
      if(sub==='domains'&&!memberId&&method==='GET')return send(200,await service.domains(user,tenantId));
      if(sub==='domains'&&!memberId&&method==='POST')return send(201,await service.addDomain(user,tenantId,await body(req)));
    }
    match=/^\/api\/v1\/core\/admin\/tenants\/([^/]+)\/domains\/([^/]+)\/(challenge|verify)$/.exec(path);
    if(match&&idPattern.test(match[1])&&idPattern.test(match[2])&&method==='POST'){
      require('./validation').object(await body(req),[]);
      return send(200,await (match[3]==='challenge'?service.issueDomainChallenge:service.verifyDomain)(user,match[1],match[2]));
    }
    match=/^\/api\/v1\/core\/admin\/tenants\/([^/]+)\/config\/(draft|history|publish|rollback|preview-rules)$/.exec(path);
    if(match&&idPattern.test(match[1])){
      const [,tenantId,op]=match;
      if(op==='draft'&&method==='GET')return send(200,await service.configDraft(user,tenantId));
      if(op==='draft'&&method==='POST')return send(200,await service.saveDraft(user,tenantId,await body(req)));
      if(op==='history'&&method==='GET')return send(200,await service.configHistory(user,tenantId,url.searchParams.get('before')));
      if(op==='publish'&&method==='POST')return send(200,await service.publishDraft(user,tenantId,await body(req)));
      if(op==='rollback'&&method==='POST')return send(200,await service.rollbackConfig(user,tenantId,await body(req)));
      if(op==='preview-rules'&&method==='POST')return send(200,await service.previewRules(user,tenantId,await body(req)));
    }
    match=/^\/api\/v1\/core\/admin\/tenants\/([^/]+)\/demo-runtime\/(definitions|forms|workflows|reports|templates|notifications|attachments)(?:\/([^/]+)\/(decide|retry))?$/.exec(path);
    if(match&&idPattern.test(match[1])&&(!match[3]||idPattern.test(match[3]))){
      const [,id,op,rid,action]=match,q=Object.fromEntries(url.searchParams);
      const envelope=method==='POST'?await body(req,op==='attachments'?ATTACHMENT_BODY:MAX_BODY):null;
      if(envelope)require('./validation').object(envelope,['as','payload']);
      const as=envelope?envelope.as:q.as;if(!idPattern.test(as||''))fail('INVALID_DEMO_MEMBER');
      const actor=await demoActor(store,user,id,as),payload=envelope?.payload;
      if(op==='definitions'&&!rid&&method==='GET')return send(200,await runtime.definitions(actor,id));
      if(op==='forms'&&!rid&&method==='GET')return send(200,await runtime.records(actor,id,q));
      if(op==='forms'&&!rid&&method==='POST')return send(200,await runtime.submit(actor,id,payload));
      if(op==='workflows'&&!rid&&method==='GET')return send(200,await runtime.workflows(actor,id,q));
      if(op==='workflows'&&!rid&&method==='POST')return send(200,await runtime.start(actor,id,payload));
      if(op==='workflows'&&rid&&action==='decide'&&method==='POST')return send(200,await runtime.decide(actor,id,rid,payload));
      if(op==='reports'&&!rid&&method==='POST')return send(200,await runtime.report(actor,id,payload));
      if(op==='templates'&&!rid&&method==='POST')return send(200,await runtime.render(actor,id,payload));
      if(op==='notifications'&&!rid&&method==='GET')return send(200,await runtime.notifications(actor,id,q));
      if(op==='notifications'&&rid&&action==='retry'&&method==='POST')return send(200,await runtime.retryNotification(actor,id,rid,payload));
      if(op==='attachments'&&!rid&&method==='POST')return send(201,await runtime.uploadAttachment(actor,id,payload));
      if(op==='attachments'&&!rid&&method==='GET')return send(200,await runtime.getAttachment(actor,id,q));
    }
    if(path===root+'/audit'&&method==='GET')return send(200,await service.audit(user,after));
    fail('NOT_FOUND',404);
  };
}
function handleCoreError(err,send){
  if(err instanceof CoreError)return send(err.status,{error:err.code});
  if(err?.code===11000)return send(409,{error:'DUPLICATE_RECORD'});
  console.error('Core request failed:',err?.name||'Error');
  return send(503,{error:'CORE_UNAVAILABLE'});
}
module.exports={makeCoreHttp,handleCoreError};
