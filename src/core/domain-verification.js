'use strict';
// DNS ownership verification is deliberately separate from routing, SSL and CORS provisioning.
const {randomBytes}=require('node:crypto');
const {Resolver}=require('node:dns').promises;
const v=require('./validation');
function challenge(hostname){return {type:'txt',name:'_saryu-verify.'+hostname,value:'saryu-verification='+randomBytes(24).toString('hex')};}
async function defaultResolve(name){const resolver=new Resolver({timeout:2500,tries:2});return resolver.resolveTxt(name);}
async function checkOwnership(verification,resolveTxt=defaultResolve){
 if(!verification||verification.type!=='txt'||typeof verification.name!=='string'||typeof verification.value!=='string')v.fail('DOMAIN_CHALLENGE_REQUIRED',409);
 let rows;try{rows=await resolveTxt(verification.name);}catch(e){if(['ENODATA','ENOTFOUND','ETIMEOUT','ESERVFAIL','EREFUSED','EAI_AGAIN'].includes(e.code))v.fail('DNS_VERIFICATION_PENDING',409);v.fail('DNS_VERIFICATION_UNAVAILABLE',503);}
 if(!Array.isArray(rows)||!rows.some(x=>Array.isArray(x)&&x.join('')===verification.value))v.fail('DNS_VERIFICATION_PENDING',409);
 return true;
}
module.exports={challenge,checkOwnership};
