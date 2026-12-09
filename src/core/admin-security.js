'use strict';
const crypto=require('node:crypto'),v=require('./validation');
const ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(bytes){
 let acc=0,bits=0,out='';
 for(const byte of bytes){acc=(acc<<8)|byte;bits+=8;while(bits>=5){bits-=5;out+=ALPHABET[(acc>>>bits)&31];}}
 if(bits)out+=ALPHABET[(acc<<(5-bits))&31];return out;
}
function decode32(text){
 let acc=0,bits=0,out=[];for(const char of text){const n=ALPHABET.indexOf(char);if(n<0)throw Error('Invalid Base32');acc=(acc<<5)|n;bits+=5;if(bits>=8){bits-=8;out.push((acc>>>bits)&255)}}return Buffer.from(out);
}
function totp(secret,step){
 const msg=Buffer.alloc(8);msg.writeBigUInt64BE(BigInt(step));const mac=crypto.createHmac('sha1',decode32(secret)).update(msg).digest(),i=mac.at(-1)&15;
 return String((mac.readUInt32BE(i)&0x7fffffff)%1000000).padStart(6,'0');
}
const eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
const recoveryHash=x=>crypto.createHash('sha256').update(x).digest('hex');
const recovery=x=>typeof x==='string'?x.toUpperCase().replace(/-/g,''):'';
function admin(user){if(user?.status!=='active'||!['superadmin','platform_admin'].includes(user.platformRole))v.fail('FORBIDDEN',403);}
function makeSecurity(store,{clock=Date.now,key=process.env.SARYU_MFA_KEY}={}){
 const encryptionKey=typeof key==='string'&&/^[a-fA-F0-9]{64}$/.test(key)?Buffer.from(key,'hex'):null;
 const requireKey=()=>{if(!encryptionKey)v.fail('MFA_NOT_CONFIGURED',503);return encryptionKey;};
 function seal(id,secret){
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',requireKey(),iv);cipher.setAAD(Buffer.from(id));
  const body=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()]);
  return {iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),ciphertext:body.toString('hex')};
 }
 function open(id,sealed){
  const decipher=crypto.createDecipheriv('aes-256-gcm',requireKey(),Buffer.from(sealed.iv,'hex'));decipher.setAAD(Buffer.from(id));decipher.setAuthTag(Buffer.from(sealed.tag,'hex'));
  return Buffer.concat([decipher.update(Buffer.from(sealed.ciphertext,'hex')),decipher.final()]).toString('utf8');
 }
 function verifyStep(secret,code,now,lastStep=-1){
  if(typeof code!=='string'||!/^\d{6}$/.test(code))return null;
  const current=Math.floor(now/30000);for(const n of [current,current-1,current+1])if(n>=0&&n>lastStep&&eq(code,totp(secret,n)))return n;
  return null;
 }
 async function lock(tx,user){const current=await tx.findUser(user._id);if(!current||current.revision!==user.revision)v.fail('AUTH_REQUIRED',401);admin(current);await tx.lockAccount(current._id,current.revision);return current;}
 async function audit(tx,user,action,target=user._id,details={}){
  await tx.addAudit({_id:crypto.randomUUID(),actorId:user._id,action,targetId:target,tenantId:null,productId:null,createdAt:new Date(clock()),...details});
 }
 async function checkPassword(user,password){
  if(typeof password!=='string'||!await require('./auth').verifyPassword(password,user.passwordHash))v.fail('INVALID_CREDENTIALS',401);
 }
 async function status(user){admin(user);const row=await store.findAdminSecurity(user._id);return {configured:!!encryptionKey,enabled:row?.enabled===true,pending:!!row?.pending&&row.pending.expiresAt>clock()};}
 async function begin(user,body){
  admin(user);v.object(body,['currentPassword']);requireKey();await checkPassword(user,body.currentPassword);
  const secret=base32(crypto.randomBytes(20));
  return store.atomic(async tx=>{
   const current=await lock(tx,user),row=await tx.findAdminSecurity(current._id);if(row?.enabled)v.fail('MFA_ALREADY_ENABLED',409);
   const pending={sealed:seal(current._id,secret),expiresAt:clock()+600000};
   if(row)await tx.updateAdminSecurity(current._id,row.revision,{pending});else await tx.createAdminSecurity({_id:current._id,revision:1,enabled:false,pending});
   await audit(tx,current,'admin.mfa_enrollment_started');
   return {secret,issuer:'Saryu IT',account:current.email,expiresAt:pending.expiresAt};
  });
 }
 async function confirm(user,body){
  admin(user);v.object(body,['code']);
  return store.atomic(async tx=>{
   const current=await lock(tx,user),row=await tx.findAdminSecurity(current._id);
   if(!row?.pending||row.enabled||row.pending.expiresAt<=clock())v.fail('MFA_SETUP_EXPIRED',409);
   const secret=open(current._id,row.pending.sealed),step=verifyStep(secret,body.code,clock());
   if(step===null)v.fail('INVALID_MFA_CODE',401);
   const codes=Array.from({length:8},()=>crypto.randomBytes(12).toString('hex').toUpperCase().match(/.{1,6}/g).join('-'));
   await tx.updateAdminSecurity(current._id,row.revision,{enabled:true,sealed:row.pending.sealed,pending:null,lastStep:step,recoveryHashes:codes.map(x=>recoveryHash(recovery(x)))});
   await tx.updateUser(current._id,current.revision,{updatedAt:new Date(clock())});await tx.revokeUserSessions(current._id);
   await audit(tx,current,'admin.mfa_enabled');
   return {enabled:true,recoveryCodes:codes,loginRequired:true};
  });
 }
 async function consume(tx,user,code){
  const row=await tx.findAdminSecurity(user._id);
  if(!row?.enabled)return;
  if(!code)v.fail('MFA_REQUIRED',401);
  if(typeof code!=='string'||code.length>40)v.fail('INVALID_MFA_CODE',401);
  const now=clock(),secret=open(user._id,row.sealed),step=verifyStep(secret,code,now,row.lastStep);
  if(step!==null){await tx.updateAdminSecurity(user._id,row.revision,{lastStep:step});return;}
  const value=recovery(code);
  if(/^[A-F0-9]{24}$/.test(value)){
   const h=recoveryHash(value),hashes=row.recoveryHashes||[];
   if(hashes.some(x=>eq(h,x))){await tx.updateAdminSecurity(user._id,row.revision,{recoveryHashes:hashes.filter(x=>!eq(h,x))});return;}
  }
  v.fail('INVALID_MFA_CODE',401);
 }
 async function disable(user,body){
  admin(user);v.object(body,['currentPassword','code']);await checkPassword(user,body.currentPassword);
  return store.atomic(async tx=>{
   const current=await lock(tx,user);let row=await tx.findAdminSecurity(current._id);if(!row?.enabled)v.fail('MFA_NOT_ENABLED',409);
   await consume(tx,current,body.code);row=await tx.findAdminSecurity(current._id);
   await tx.updateAdminSecurity(current._id,row.revision,{enabled:false,sealed:null,pending:null,lastStep:-1,recoveryHashes:[]});
   await tx.updateUser(current._id,current.revision,{updatedAt:new Date(clock())});await tx.revokeUserSessions(current._id);await audit(tx,current,'admin.mfa_disabled');
   return {enabled:false,loginRequired:true};
  });
 }
 async function target(user,targetId){admin(user);if(!targetId||targetId===user._id)return user;if(user.platformRole!=='superadmin')v.fail('FORBIDDEN',403);const t=await store.findUser(targetId);if(t?.platformRole!=='platform_admin')v.fail('NOT_FOUND',404);return t;}
 async function sessions(user,currentSession,targetId){
  const t=await target(user,targetId),rows=await store.listUserSessions(t._id,new Date(clock()));
  return rows.map(x=>({id:x._id,current:x._id===currentSession,device:x.device||'Unknown device',source:x.source||'Unknown',createdAt:x.createdAt,lastSeenAt:x.lastSeenAt||x.createdAt,expiresAt:x.refreshExpiresAt}));
 }
 async function revoke(user,sessionId,targetId){
  const t=await target(user,targetId);if(typeof sessionId!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(sessionId))v.fail('NOT_FOUND',404);
  return store.atomic(async tx=>{const ok=await tx.revokeOwnedSession(t._id,sessionId);if(!ok)v.fail('NOT_FOUND',404);await audit(tx,user,'admin.session_revoked',t._id);return {status:'ok'};});
 }
 async function history(user,targetId){const t=await target(user,targetId);return (await store.listAdminLoginHistory(t._id)).map(x=>({id:x._id,source:x.source,device:x.device,createdAt:x.createdAt}));}
 return {status,begin,confirm,consume,disable,sessions,revoke,history};
}
module.exports={makeSecurity,base32,totp};
