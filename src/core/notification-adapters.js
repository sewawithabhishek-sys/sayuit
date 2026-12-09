'use strict';
// Adapters here are pure sandbox outcomes. Real network providers must use an
// explicitly configured post-commit outbox worker, never this transaction path.
const adapters=Object.freeze({
 in_app:Object.freeze({name:'local_in_app',attempt:()=>({status:'available'})}),
 email:Object.freeze({name:'sandbox_email',attempt:ctx=>sandbox(ctx)}),
 sms:Object.freeze({name:'sandbox_sms',attempt:ctx=>sandbox(ctx)}),
 whatsapp:Object.freeze({name:'sandbox_whatsapp',attempt:ctx=>sandbox(ctx)})
});
function sandbox({demo,failOnce,attempt}){return demo&&failOnce&&attempt===1?{status:'failed',error:'SANDBOX_SIMULATED_FAILURE'}:{status:'sandbox'};}
function attemptDelivery(channel,ctx){
 const adapter=adapters[channel];if(!adapter)throw Error('UNKNOWN_NOTIFICATION_ADAPTER');
 const result=adapter.attempt(ctx);
 return {adapter:adapter.name,attempt:ctx.attempt,...result,at:new Date()};
}
module.exports={attemptDelivery};
