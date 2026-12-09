'use strict';
const {product,resolveFeatures}=require('./catalog');
class CoreError extends Error {constructor(status,code){super(code);this.status=status;this.code=code;}}
function fail(code='INVALID_INPUT',status=400){throw new CoreError(status,code);}
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const reserved=new Set(['__proto__','constructor','prototype']);
function object(x,keys){if(!plain(x)||Object.keys(x).some(k=>reserved.has(k)||!keys.includes(k)))fail();return x;}
function str(x,min=1,max=128){if(typeof x!=='string'||x.trim().length<min||x.length>max)fail();return x.trim();}
function slug(x){if(typeof x!=='string'||!/^[a-z][a-z0-9_-]{0,62}$/.test(x)||reserved.has(x))fail('INVALID_SLUG');return x;}
function email(x){const e=str(x,3,254).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))fail('INVALID_EMAIL');return e;}
function password(x){if(typeof x!=='string'||x.length<12||x.length>128||Buffer.byteLength(x)>256)fail('PASSWORD_LENGTH');return x;}
function integer(x,min,max){if(!Number.isSafeInteger(x)||x<min||x>max)fail();return x;}
function choice(x,values){if(!values.includes(x))fail();return x;}
function productId(x){try{return product(x).id;}catch{fail('UNKNOWN_PRODUCT');}}
function flags(p,x){try{resolveFeatures(p,x,{});return structuredClone(x);}catch{fail('INVALID_FEATURE_FLAGS');}}
const currencies=/^[A-Z]{3}$/;
function currency(x){if(typeof x!=='string'||!currencies.test(x))fail('INVALID_CURRENCY');return x;}
function url(x){if(x===null||x==='')return null;try{const u=new URL(str(x,1,500));if(u.protocol!=='https:'||u.username||u.password)fail();return u.toString();}catch{fail('INVALID_URL');}}
function hostname(x){const h=str(x,3,253).toLowerCase();if(!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(h))fail('INVALID_DOMAIN');return h;}
function safeJson(x,depth=0){
  if(depth>5)fail('CONFIG_TOO_DEEP');
  if(x===null||typeof x==='boolean')return x;
  if(typeof x==='number'&&Number.isFinite(x))return x;
  if(typeof x==='string'&&x.length<=2000)return x;
  if(Array.isArray(x)&&x.length<=50)return x.map(v=>safeJson(v,depth+1));
  if(plain(x)&&Object.keys(x).length<=50){
    const out={};
    for(const [k,v] of Object.entries(x)){if(reserved.has(k)||!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(k))fail('INVALID_CONFIG_KEY');out[k]=safeJson(v,depth+1);}
    return out;
  }
  fail('INVALID_CONFIG');
}
const baseRoles=['owner','admin','manager','staff','viewer'];
const permissionNames=['tenant.read','settings.manage','members.manage','feature.read','feature.write'];
function roles(p,value){
  if(!plain(value)||Object.keys(value).length>30)fail('INVALID_ROLES');
  const result={};const catalog=product(p).features;
  for(const [key,role] of Object.entries(value)){
    slug(key);if(baseRoles.includes(key)||key==='superadmin')fail('RESERVED_ROLE');
    object(role,['label','permissions','features']);
    if(!Array.isArray(role.permissions)||role.permissions.length>permissionNames.length||role.permissions.some(x=>!permissionNames.includes(x)))fail('INVALID_PERMISSIONS');
    if(!plain(role.features)||Object.keys(role.features).length>Object.keys(catalog).length)fail('INVALID_ROLE_FEATURES');
    const featureGrants={};
    for(const [feature,grants] of Object.entries(role.features)){
      if(!Object.hasOwn(catalog,feature)||!Array.isArray(grants)||grants.length>2||grants.some(g=>!['read','write'].includes(g)))fail('INVALID_ROLE_FEATURES');
      featureGrants[feature]=[...new Set(grants)];
    }
    result[key]={label:str(role.label,1,80),permissions:[...new Set(role.permissions)],features:featureGrants};
  }return result;
}
function settings(p,value){
  object(value,['branding','locale','currency','timezone','modules','customFields','workflows','navigation','businessRules','engine']);
  const out={};
  if(Object.hasOwn(value,'branding')){
    const b=object(value.branding,['displayName','logoUrl','primaryColor','accentColor','invoiceFooter','theme','whiteLabel']);
    const brand={};
    if(Object.hasOwn(b,'displayName'))brand.displayName=str(b.displayName,1,120);
    if(Object.hasOwn(b,'logoUrl'))brand.logoUrl=url(b.logoUrl);
    for(const k of ['primaryColor','accentColor'])if(Object.hasOwn(b,k)){if(typeof b[k]!=='string'||!/^#[0-9a-fA-F]{6}$/.test(b[k]))fail('INVALID_COLOR');brand[k]=b[k];}
    if(Object.hasOwn(b,'invoiceFooter'))brand.invoiceFooter=str(b.invoiceFooter,0,500);
    if(Object.hasOwn(b,'theme'))brand.theme=choice(b.theme,['light','dark','system']);
    if(Object.hasOwn(b,'whiteLabel')){if(typeof b.whiteLabel!=='boolean')fail();brand.whiteLabel=b.whiteLabel;}
    out.branding=brand;
  }
  if(Object.hasOwn(value,'locale')){try{out.locale=Intl.getCanonicalLocales(str(value.locale,2,35))[0];}catch{fail('INVALID_LOCALE');}}
  if(Object.hasOwn(value,'currency'))out.currency=currency(value.currency);
  if(Object.hasOwn(value,'timezone')){try{out.timezone=new Intl.DateTimeFormat('en',{timeZone:str(value.timezone,1,64)}).resolvedOptions().timeZone;}catch{fail('INVALID_TIMEZONE');}}
  if(Object.hasOwn(value,'modules')){
    if(!plain(value.modules))fail();
    out.modules={};for(const [key,v] of Object.entries(value.modules)){if(!Object.hasOwn(product(p).features,key)||!plain(v))fail('UNKNOWN_MODULE');out.modules[key]=safeJson(v);}
  }
  if(Object.hasOwn(value,'customFields')){
    if(!Array.isArray(value.customFields)||value.customFields.length>50)fail('INVALID_CUSTOM_FIELDS');
    const seen=new Set();out.customFields=value.customFields.map(f=>{
      object(f,['module','key','label','type','required','options']);if(!Object.hasOwn(product(p).features,f.module))fail('UNKNOWN_MODULE');
      const key=slug(f.key), id=f.module+':'+key;if(seen.has(id))fail('DUPLICATE_FIELD');seen.add(id);
      const type=choice(f.type,['text','number','boolean','date','select']);if(typeof f.required!=='boolean')fail();
      const field={module:f.module,key,label:str(f.label,1,80),type,required:f.required};
      if(type==='select'){if(!Array.isArray(f.options)||f.options.length<1||f.options.length>30)fail();field.options=[...new Set(f.options.map(v=>str(v,1,80)))];}else if(Object.hasOwn(f,'options'))fail();
      return field;
    });
  }
  if(Object.hasOwn(value,'workflows')){
    if(!Array.isArray(value.workflows)||value.workflows.length>30)fail('INVALID_WORKFLOWS');
    const seen=new Set();out.workflows=value.workflows.map(w=>{
      object(w,['module','key','label','enabled','steps']);if(!Object.hasOwn(product(p).features,w.module))fail('UNKNOWN_MODULE');
      const key=slug(w.key),id=w.module+':'+key;if(seen.has(id))fail('DUPLICATE_WORKFLOW');seen.add(id);
      if(typeof w.enabled!=='boolean'||!Array.isArray(w.steps)||w.steps.length<1||w.steps.length>10)fail();
      return {module:w.module,key,label:str(w.label,1,80),enabled:w.enabled,steps:w.steps.map(s=>{object(s,['label','approvalRole']);return {label:str(s.label,1,80),approvalRole:slug(s.approvalRole)};})};
    });
  }
  if(Object.hasOwn(value,'navigation')){
    if(!Array.isArray(value.navigation)||value.navigation.length>50)fail();
    const seen=new Set();out.navigation=value.navigation.map(n=>{object(n,['feature','label','order','hidden','parent','roles']);if(!Object.hasOwn(product(p).features,n.feature)||seen.has(n.feature))fail();seen.add(n.feature);const out={feature:n.feature,label:str(n.label,1,80),order:integer(n.order,0,1000)};if(Object.hasOwn(n,'hidden')){if(typeof n.hidden!=='boolean')fail();out.hidden=n.hidden;}if(n.parent){if(!Object.hasOwn(product(p).features,n.parent)||n.parent===n.feature)fail('INVALID_MENU_PARENT');out.parent=n.parent;}if(Object.hasOwn(n,'roles')){if(!Array.isArray(n.roles)||n.roles.length>30)fail();out.roles=[...new Set(n.roles.map(slug))];}return out;});
  }
  if(Object.hasOwn(value,'engine'))out.engine=require('./v2-definitions').validateExtensions(p,value.engine);
  if(Object.hasOwn(value,'businessRules'))out.businessRules=require('./rules').validateRules(p,value.businessRules);
  if(Buffer.byteLength(JSON.stringify(out))>24000)fail('CONFIG_TOO_LARGE');
  return out;
}
function subscription(x){
  object(x,['status','validUntil','graceUntil','priceMinor','currency','interval']);
  const out={status:choice(x.status,['trialing','active','expired','suspended','cancelled']),validUntil:integer(x.validUntil,0,8640000000000000)};
  if(Object.hasOwn(x,'graceUntil'))out.graceUntil=integer(x.graceUntil,out.validUntil,Math.min(8640000000000000,out.validUntil+30*86400000));
  if(Object.hasOwn(x,'priceMinor'))out.priceMinor=integer(x.priceMinor,0,1000000000);
  if(Object.hasOwn(x,'currency'))out.currency=currency(x.currency);
  if(Object.hasOwn(x,'interval'))out.interval=choice(x.interval,['month','year','custom']);
  return out;
}
module.exports={CoreError,fail,plain,object,str,slug,email,password,integer,choice,productId,flags,currency,hostname,roles,settings,subscription,baseRoles,permissionNames};
