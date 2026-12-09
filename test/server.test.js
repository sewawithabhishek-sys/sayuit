'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {createApp} = require('../server');
test('health, database readiness, CORS and unknown routes', async t => {
  const server = createApp({origins:['https://www.saryuit.com'],checkDb:async()=>true});
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port;
  const health=await fetch(url+'/health');
  assert.equal(health.status,200); assert.equal((await health.json()).service,'saryuit-backend');
  assert.equal((await fetch(url+'/ready')).status,200);
  assert.equal((await fetch(url+'/missing')).status,404);
  assert.equal((await fetch(url+'/health',{method:'POST'})).status,405);
  const cors=await fetch(url+'/health',{headers:{Origin:'https://www.saryuit.com'}});
  assert.equal(cors.headers.get('access-control-allow-origin'),'https://www.saryuit.com');
  assert.equal((await fetch(url+'/health',{headers:{Origin:'https://example.org'}})).status,403);
});
test('unconfigured database is not ready', async t=>{
  const server=createApp(); server.listen(0,'127.0.0.1'); await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  assert.equal((await fetch('http://127.0.0.1:'+server.address().port+'/ready')).status,503);
});
