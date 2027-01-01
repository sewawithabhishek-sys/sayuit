import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAnalytics, MEASUREMENT_ID } from '../src/analytics.js';

function setup({hostname='www.saryuit.com', choice, referrer='https://example.org/private?email=private@example.org'}={}) {
  const entries=new Map(choice ? [['saryu:analytics-consent:v1',choice]] : []);
  const scripts=[], cookies=[];
  const w={location:{protocol:'https:',hostname},
    localStorage:{getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,value)},
    document:{referrer,createElement:()=>({}),head:{appendChild:node=>scripts.push(node)},set cookie(value){cookies.push(value);}}
  };
  const analytics=createAnalytics(()=>w);
  const commands=()=>Array.from(w.dataLayer||[],item=>Array.from(item));
  return {w,analytics,commands,scripts,cookies,entries};
}
test('GA4 never loads without explicit consent',()=>{
  const {analytics,scripts,commands}=setup();
  assert.equal(analytics.preference(),'unset');
  assert.equal(analytics.pageView('/'),false);
  assert.equal(scripts.length,0);
  assert.deepEqual(commands(),[]);
});
test('acceptance initializes exactly one Google tag and pageview',()=>{
  const {analytics,scripts,commands}=setup();
  assert.equal(analytics.choose(true,'/'), 'allowed');
  assert.equal(scripts.length,1);
  assert.equal(scripts[0].src,'https://www.googletagmanager.com/gtag/js?id='+MEASUREMENT_ID);
  const config=commands().find(x=>x[0]==='config');
  assert.equal(config[1],MEASUREMENT_ID);
  assert.equal(config[2].send_page_view,false);
  assert.equal(config[2].allow_google_signals,false);
  const views=commands().filter(x=>x[0]==='event'&&x[1]==='page_view');
  assert.equal(views.length,1);
  assert.equal(views[0][2].page_referrer,'https://example.org/');
  assert.equal(views[0][2].page_location,'https://www.saryuit.com/');
});
test('SPA pageviews are deduplicated and URLs are sanitized',()=>{
  const {analytics,scripts,commands}=setup({choice:'allowed'});
  for(const path of ['/','/','/services','/contact?email=private@example.org','/contact?different=1','/products','/unknown/path?secret=yes','/']) analytics.pageView(path);
  const views=commands().filter(x=>x[0]==='event').map(x=>x[2]);
  assert.deepEqual(views.map(x=>x.page_location),['https://www.saryuit.com/','https://www.saryuit.com/services','https://www.saryuit.com/contact','https://www.saryuit.com/products','https://www.saryuit.com/404','https://www.saryuit.com/']);
  assert.ok(!JSON.stringify(commands()).includes('private@example.org'));
  assert.equal(scripts.length,1);
});
test('decline and withdrawal persist, disable measurement and delete cookies',()=>{
  const {analytics,w,cookies,scripts,commands}=setup();
  analytics.choose(false,'/');
  assert.equal(analytics.preference(),'denied');
  assert.equal(scripts.length,0);
  analytics.choose(true,'/');
  analytics.choose(false,'/contact');
  assert.equal(w['ga-disable-'+MEASUREMENT_ID],true);
  assert.equal(analytics.pageView('/products'),false);
  assert.ok(cookies.some(x=>x.startsWith('_ga_'+MEASUREMENT_ID.slice(2)+'=;')));
  assert.equal(commands().filter(x=>x[0]==='event').length,1);
  analytics.choose(true,'/products');
  assert.equal(w['ga-disable-'+MEASUREMENT_ID],false);
  assert.equal(scripts.length,1);
  assert.equal(commands().filter(x=>x[0]==='event').length,2);
});
test('previews, SSR and other hosts do not send analytics',()=>{
  const {analytics,scripts,commands}=setup({hostname:'preview.vercel.app',choice:'allowed'});
  assert.equal(analytics.pageView('/'),false);
  assert.equal(scripts.length,0);
  assert.deepEqual(commands(),[]);
  const server=createAnalytics(()=>null);
  assert.equal(server.pageView('/'),false);
});
