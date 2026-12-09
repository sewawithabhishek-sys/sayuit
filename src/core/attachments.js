'use strict';
const {createHash}=require('node:crypto');
const v=require('./validation');
const MAX_FILE=256*1024,TENANT_LIMIT=2*1024*1024,ATTACHMENT_BODY=384*1024;
const allowed={'image/png':{extension:'.png',magic:Buffer.from([137,80,78,71,13,10,26,10])},'image/jpeg':{extension:'.jpg',magic:Buffer.from([255,216,255])},'application/pdf':{extension:'.pdf',magic:Buffer.from('%PDF-')}};
function decodeAttachment({name,mime,data}){
 const filename=v.str(name,1,120);
 if(/[\\/\u0000-\u001f\u007f]/.test(filename)||filename==='.'||filename==='..')v.fail('INVALID_ATTACHMENT_NAME');
 if(typeof mime!=='string'||!Object.hasOwn(allowed,mime))v.fail('UNSUPPORTED_ATTACHMENT_TYPE',415);
 const spec=allowed[mime],lower=filename.toLowerCase();
 if(!lower.endsWith(spec.extension)&&!(mime==='image/jpeg'&&lower.endsWith('.jpeg')))v.fail('INVALID_ATTACHMENT_EXTENSION');
 if(typeof data!=='string'||data.length>Math.ceil(MAX_FILE/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))v.fail('INVALID_ATTACHMENT_DATA',400);
 const bytes=Buffer.from(data,'base64');
 if(bytes.length<spec.magic.length||bytes.length>MAX_FILE||bytes.toString('base64')!==data||!bytes.subarray(0,spec.magic.length).equals(spec.magic))v.fail('INVALID_ATTACHMENT_CONTENT',400);
 return {name:filename,mime,size:bytes.length,data,contentHash:createHash('sha256').update(bytes).digest('hex')};
}
function attachmentId(x){if(typeof x!=='string'||!/^[a-f0-9]{64}$/.test(x))v.fail('INVALID_ATTACHMENT_ID');return x;}
function metadata(a){return {id:a._id,name:a.name,mime:a.mime,size:a.size,linkedRecordId:a.linkedRecordId,createdAt:a.createdAt};}
module.exports={MAX_FILE,TENANT_LIMIT,ATTACHMENT_BODY,decodeAttachment,attachmentId,metadata};
