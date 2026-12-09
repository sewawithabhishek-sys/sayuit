'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {validateRules,evaluateRules}=require('../src/core/rules');
const rule={key:'discount',module:'billing',label:'Discount',enabled:true,condition:{all:[{field:'amount',op:'gte',value:1000},{any:[{field:'vip',op:'eq',value:true},{field:'coupon',op:'eq',value:'DEMO'}]}]},action:{type:'discount_bps',value:1000}};
test('nested rules are deterministic and do not coerce values',()=>{const rules=validateRules('restaurant',[rule]);assert.deepEqual(evaluateRules(rules,'billing',{amount:1000,vip:true}),[{key:'discount',type:'discount_bps',value:1000}]);assert.deepEqual(evaluateRules(rules,'billing',{amount:'1000',vip:true}),[]);assert.deepEqual(evaluateRules(rules,'tables',{amount:1000,vip:true}),[]);});
test('invalid rules fail closed',()=>{assert.throws(()=>validateRules('restaurant',[{...rule,condition:{field:'constructor',op:'eq',value:true}}]));assert.throws(()=>validateRules('restaurant',[{...rule,action:{type:'script',value:'eval()'}}]));assert.throws(()=>validateRules('restaurant',[rule,rule]));});
