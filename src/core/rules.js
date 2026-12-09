'use strict';
const v=require('./validation');
const {product}=require('./catalog');
// Bounded declarative rule evaluation. No executable source, property traversal or coercion.
function validateCondition(node,depth=0){
 if(depth>4)v.fail('RULE_DEPTH');
 if(!v.plain(node))v.fail('INVALID_RULE');
 if(Object.hasOwn(node,'all')||Object.hasOwn(node,'any')){
 const key=Object.hasOwn(node,'all')?'all':'any';v.object(node,[key]);
 if(!Array.isArray(node[key])||node[key].length<1||node[key].length>10)v.fail('INVALID_RULE');
 return {[key]:node[key].map(n=>validateCondition(n,depth+1))};
 }
 v.object(node,['field','op','value']);
 const field=v.slug(node.field),op=v.choice(node.op,['eq','ne','gt','gte','lt','lte']);
 const value=node.value;
 if(!(typeof value==='boolean'||typeof value==='string'&&value.length<=500||typeof value==='number'&&Number.isFinite(value)))v.fail('INVALID_RULE_VALUE');
 if(!['eq','ne'].includes(op)&&typeof value!=='number')v.fail('INVALID_RULE_VALUE');
 return {field,op,value};
}
function matches(node,input){
 if(node.all)return node.all.every(n=>matches(n,input));
 if(node.any)return node.any.some(n=>matches(n,input));
 if(!Object.hasOwn(input,node.field))return false;
 const a=input[node.field],b=node.value;
 if(typeof a!==typeof b)return false;
 switch(node.op){case 'eq':return a===b;case 'ne':return a!==b;case 'gt':return a>b;case 'gte':return a>=b;case 'lt':return a<b;case 'lte':return a<=b;default:return false;}
}
function validateRules(p,rules){
 if(!Array.isArray(rules)||rules.length>30)v.fail('INVALID_RULES');
 const seen=new Set();
 return rules.map(r=>{v.object(r,['key','module','label','enabled','condition','action']);
 const key=v.slug(r.key);
 if(seen.has(key)||!Object.hasOwn(product(p).features,r.module)||typeof r.enabled!=='boolean')v.fail('INVALID_RULE');
 seen.add(key);v.object(r.action,['type','value']);
 const type=v.choice(r.action.type,['restrict','require_approval','discount_bps','tax_bps']);
 const value=type==='restrict'?v.str(r.action.value,1,120):type==='require_approval'?v.slug(r.action.value):v.integer(r.action.value,0,10000);
 return {key,module:r.module,label:v.str(r.label,1,80),enabled:r.enabled,condition:validateCondition(r.condition),action:{type,value}};
 });
}
function evaluateRules(rules,module,input){
 if(!v.plain(input))v.fail('INVALID_RULE_INPUT');
 return rules.filter(r=>r.enabled&&r.module===module&&matches(r.condition,input)).map(r=>({key:r.key,...r.action}));
}
module.exports={validateCondition,matches,validateRules,evaluateRules};
