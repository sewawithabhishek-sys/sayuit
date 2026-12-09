'use strict';
const http = require('node:http');
const { MongoClient } = require('mongodb');

function createApp({ checkDb = async () => false, origins = [] } = {}) {
  const allowed = new Set(origins);
  return http.createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Origin');
    const send = (status, body) => { res.writeHead(status); res.end(JSON.stringify(body)); };
    const origin = req.headers.origin;
    if (origin && !allowed.has(origin)) return send(403, {error:'Origin not allowed'});
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.writeHead(204); return res.end();
    }
    const path = (req.url || '/').split('?')[0];
    if (req.method !== 'GET') return send(405, {error:'Method not allowed'});
    if (['/', '/health', '/api/health'].includes(path))
      return send(200, {status:'ok',service:'saryuit-backend'});
    if (['/ready','/api/ready'].includes(path)) {
      let ready = false;
      try { ready = await checkDb(); } catch {}
      return send(ready ? 200 : 503, {status:ready?'ready':'not_ready',database:ready?'connected':'unavailable'});
    }
    return send(404, {error:'Not found'});
  });
}

async function start() {
  const port = Number(process.env.PORT || 5000);
  const host = process.env.HOST || '127.0.0.1';
  const dbName = process.env.MONGO_DB || 'saryuit';
  const origins = (process.env.CORS_ORIGINS || 'https://saryuit.com,https://www.saryuit.com,https://sayuit.vercel.app').split(',').map(s=>s.trim()).filter(Boolean);
  const client = process.env.MONGO_URI ? new MongoClient(process.env.MONGO_URI, {maxPoolSize:5,minPoolSize:0,serverSelectionTimeoutMS:5000,connectTimeoutMS:5000}) : null;
  let lastCheck = 0, cached = false, pending;
  const checkDb = async () => {
    if (!client) return false;
    if (Date.now()-lastCheck < 5000) return cached;
    if (!pending) pending = client.db(dbName).command({ping:1}).then(()=>true,()=>false).then(result=>{cached=result;lastCheck=Date.now();return result;}).finally(()=>{pending=null;});
    return pending;
  };
  const server = createApp({origins,checkDb});
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.listen(port, host, () => console.log('Saryu IT API listening on '+host+':'+port));
  const stop = () => { server.close(async()=>{if(client) await client.close();process.exit(0);}); setTimeout(()=>process.exit(1),10000).unref(); };
  process.once('SIGTERM',stop); process.once('SIGINT',stop);
  if (client) console.log('MongoDB configured; readiness endpoint checks connectivity.');
  else console.log('MongoDB configuration missing; readiness will return 503.');
}
if (require.main === module) start().catch(()=>{console.error('Startup failed');process.exit(1);});
module.exports = { createApp };
