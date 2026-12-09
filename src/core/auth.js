'use strict';
const {randomBytes,randomUUID,createHash,scrypt,timingSafeEqual}=require('node:crypto');
const {promisify}=require('node:util');
const v=require('./validation');
const derive=promisify(scrypt);
const opts={N:32768,r:8,p:1,maxmem:64*1024*1024};
const ACCESS_MS=15*60*1000, REFRESH_MS=7*86400000, MAX_SESSION_MS=30*86400000;
const hashToken=t=>createHash('sha256').update(t).digest('hex');
const token=()=>randomBytes(32).toString('hex');
const validToken=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t);
async function hashPassword(p){v.password(p);const salt=randomBytes(16);const key=await derive(p,salt,32,opts);return 'scrypt1:'+salt.toString('hex')+':'+key.toString('hex');}
async function verifyPassword(p,encoded){
  if(typeof p!=='string'||Buffer.byteLength(p)>256||typeof encoded!=='string'||!/^scrypt1:[a-f0-9]{32}:[a-f0-9]{64}$/.test(encoded))return false;
  const [,salt,key]=encoded.split(':');const actual=await derive(p,Buffer.from(salt,'hex'),32,opts);return timingSafeEqual(actual,Buffer.from(key,'hex'));
}
const dummy='scrypt1:'+'0'.repeat(32)+':'+'0'.repeat(64);
function userView(u){return {id:u._id,email:u.email,name:u.name,status:u.status,platformRole:u.platformRole,revision:u.revision??1,...(u.demo===true?{demo:true}:{})};}
function newUser({email,name,passwordHash,platformRole='user'}){return {_id:randomUUID(),email:v.email(email),name:v.str(name,1,100),passwordHash,platformRole,status:'active',revision:1,createdAt:new Date()};}
function makeLimiter({limit=6,windowMs=60000,maxKeys=10000}={}){
  const map=new Map();return (key,now=Date.now())=>{
    let state=map.get(key);if(!state||state.until<=now){
      if(map.size>=maxKeys){for(const [k,s] of map){if(s.until<=now)map.delete(k);}if(map.size>=maxKeys)v.fail('TRY_LATER',429);}
      state={n:0,until:now+windowMs};map.set(key,state);
    }
    if(++state.n>limit)v.fail('TRY_LATER',429);
  };
}
function makeAuth(store,{clock=Date.now,mfaKey}={}){
  const security=require('./admin-security').makeSecurity(store,{clock,key:mfaKey});
  const limit=makeLimiter(), sourceLimit=makeLimiter({limit:60});
  let inFlight=0;
  async function login(input,source='local',device='Unknown device'){
    v.object(input,['email','password','code']);const email=v.email(input.email);
    if(typeof input.password!=='string'||Buffer.byteLength(input.password)>256)v.fail('INVALID_CREDENTIALS',401);
    const now=clock();sourceLimit(source,now);limit(email,now);
    if(inFlight>=2)v.fail('TRY_LATER',429);inFlight++;
    try{
      const user=await store.findUserByEmail(email);
      const ok=await verifyPassword(input.password,user?.passwordHash||dummy);
      if(!ok||!user||user.status!=='active')v.fail('INVALID_CREDENTIALS',401);
      if(user.platformRole==='platform_admin')require('./delegation').activePolicy(user,now);
      const accessToken=token(),refreshToken=token();
      const session={_id:randomUUID(),userId:user._id,userRevision:user.revision,accessHash:hashToken(accessToken),refreshHash:hashToken(refreshToken),accessExpiresAt:new Date(now+ACCESS_MS),refreshExpiresAt:new Date(now+REFRESH_MS),absoluteExpiresAt:new Date(now+MAX_SESSION_MS),createdAt:new Date(now),lastSeenAt:new Date(now),source:String(source).slice(0,100),device:String(device).slice(0,300)};
      if(['superadmin','platform_admin'].includes(user.platformRole)){
        await store.atomic(async tx=>{
          const fresh=await tx.findUser(user._id);if(!fresh||fresh.status!=='active'||fresh.revision!==user.revision)v.fail('AUTH_REQUIRED',401);
          if(fresh.platformRole==='platform_admin')require('./delegation').activePolicy(fresh,clock());
          await tx.lockAccount(fresh._id,fresh.revision);
          await security.consume(tx,fresh,input.code);
          await tx.createSession(session);
          await tx.addAudit({_id:randomUUID(),actorId:user._id,action:'admin.login',targetId:user._id,tenantId:null,productId:null,createdAt:new Date(now),source:session.source,device:session.device});
        });
      }else await store.createSession(session);
      return {accessToken,refreshToken,expiresIn:ACCESS_MS/1000,user:userView(user)};
    }finally{inFlight--;}
  }
  async function authenticate(accessToken){
    if(!validToken(accessToken))v.fail('AUTH_REQUIRED',401);
    const session=await store.findSession(hashToken(accessToken),new Date(clock()));
    if(!session)v.fail('AUTH_REQUIRED',401);
    const user=await store.findUser(session.userId);
    if(!user||user.status!=='active'||user.revision!==session.userRevision)v.fail('AUTH_REQUIRED',401);
    if(user.platformRole==='platform_admin'){try{require('./delegation').activePolicy(user,clock());}catch(e){if(!(e instanceof v.CoreError))throw e;await store.revokeSession(session._id);v.fail('AUTH_REQUIRED',401);}}
    return {user,sessionId:session._id};
  }
  async function refresh(input){
    v.object(input,['refreshToken']);if(!validToken(input.refreshToken))v.fail('INVALID_SESSION',401);
    const now=clock(), accessToken=token(),refreshToken=token();
    const session=await store.rotateSession(hashToken(input.refreshToken),new Date(now),{accessHash:hashToken(accessToken),refreshHash:hashToken(refreshToken),accessExpiresAt:new Date(now+ACCESS_MS),refreshExpiresAt:new Date(now+REFRESH_MS),lastSeenAt:new Date(now)});
    if(!session)v.fail('INVALID_SESSION',401);
    const user=await store.findUser(session.userId);
    if(!user||user.status!=='active'||user.revision!==session.userRevision){await store.revokeSession(session._id);v.fail('INVALID_SESSION',401);}
    if(user.platformRole==='platform_admin'){try{require('./delegation').activePolicy(user,now);}catch(e){if(!(e instanceof v.CoreError))throw e;await store.revokeSession(session._id);v.fail('INVALID_SESSION',401);}}
    return {accessToken,refreshToken,expiresIn:ACCESS_MS/1000,user:userView(user)};
  }
  async function logout(accessToken){const {sessionId}=await authenticate(accessToken);await store.revokeSession(sessionId);}
  return {login,authenticate,refresh,logout};
}
module.exports={hashPassword,verifyPassword,newUser,userView,makeAuth,hashToken,makeLimiter};
