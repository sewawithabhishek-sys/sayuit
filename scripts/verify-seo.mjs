import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { COMPANY, PAGES, PUBLIC_PATHS, SITE_URL, pageSeo, organizationSchema, localServiceSchema, seoTags, applySeo } from '../src/seo.js';
const read = name => readFileSync('dist/'+name, 'utf8');
const decode = s => s.replaceAll('&amp;','&').replaceAll('&#39;',"'").replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>');
const matches = (s, pattern) => [...s.matchAll(pattern)];
for (const path of PUBLIC_PATHS) {
  test('static page and SEO: '+path, () => {
    const html = read(path==='/'?'index.html':path.slice(1)+'.html');
    const head = html.split('</head>')[0];
    const expected=pageSeo(path);
    assert.equal(matches(head,/<title>(.*?)<\/title>/g).length,1);
    assert.equal(decode(head.match(/<title>(.*?)<\/title>/)[1]),expected.title);
    assert.equal(matches(head,/<meta name="description" content="([^"]+)"\s*\/>/g).length,1);
    assert.equal(decode(head.match(/<meta name="description" content="([^"]+)"/)[1]),expected.description);
    assert.equal(matches(head,/<link rel="canonical" href="([^"]+)"/g).length,1);
    assert.equal(head.match(/<link rel="canonical" href="([^"]+)"/)[1], SITE_URL+path);
    assert.match(head,/<meta name="robots" content="index, follow, max-image-preview:large"/);
    assert.equal(matches(html,/<h1(?:\s[^>]*)?>/g).length,1);
    assert.match(html,/<main id="main"/);
    assert.match(html,/<address class="company-address">/);
    assert.ok(html.includes(COMPANY.address));
    assert.ok(html.includes(COMPANY.cin));
    const js=head.match(/src="([^"]+\.js)"/)?.[1];
    assert.ok(js && existsSync('dist'+js),'JS bundle referenced and present');
    assert.ok(html.includes('href="/contact"'));
    assert.equal(matches(head,/<script id="organization-schema"/g).length,path==='/'?1:0);
  });
}
test('home structured data and sitemap',()=>{
  const html=read('index.html');
  const graph=JSON.parse(html.match(/<script id="organization-schema" type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(graph,organizationSchema());
  assert.equal(graph['@graph'][0].legalName,COMPANY.legalName);
  assert.ok(graph['@graph'][0]['@type'].includes('LocalBusiness'));
  assert.equal(graph['@graph'][0].openingHoursSpecification.opens,'10:00');
  assert.equal(graph['@graph'][0].openingHoursSpecification.closes,'18:00');
  assert.ok(html.includes(COMPANY.hours));
  assert.equal(graph['@graph'][0].telephone,undefined);
  const links=matches(read('sitemap.xml'),/<loc>(.*?)<\/loc>/g).map(m=>m[1]);
  assert.deepEqual(links,PUBLIC_PATHS.map(p=>SITE_URL+p));
  assert.equal(new Set(Object.values(PAGES).map(x=>x.title)).size,PUBLIC_PATHS.length);
  assert.equal(new Set(Object.values(PAGES).map(x=>x.description)).size,PUBLIC_PATHS.length);
  assert.equal(read('robots.txt'),'User-agent: *\nAllow: /\nSitemap: '+SITE_URL+'/sitemap.xml\n');
});
test('unknown routes are noindex and are not in sitemap',()=>{
  const html=read('404.html');
  assert.match(html,/<meta name="robots" content="noindex, follow"/);
  assert.doesNotMatch(html,/<link rel="canonical"/);
  assert.doesNotMatch(read('sitemap.xml'),/\/404/);
  assert.equal(pageSeo('/contact?service=Web%20applications').canonical,SITE_URL+'/contact');
  assert.equal(pageSeo('/services/').canonical,SITE_URL+'/services');
  assert.equal(pageSeo('/unknown').canonical,null);
});
test('existing public flow is present in rendered pages',()=>{
  assert.match(read('contact.html'),/<form class="contact-form"/);
  assert.match(read('contact.html'),/name="details"/);
  assert.match(read('products.html'),/aria-label="Filter products"/);
  assert.match(read('case-studies.html'),/Choose a case study/);
  assert.match(read('index.html'),/Browser data &amp; privacy/);
});
test('metadata updates across client-side navigation without duplicate tags',()=>{
  const nodes=[];
  const make = tag => ({tag,attrs:{},setAttribute(k,v){this.attrs[k]=v;},remove(){nodes.splice(nodes.indexOf(this),1);},set rel(v){this.attrs.rel=v;},get rel(){return this.attrs.rel;},set href(v){this.attrs.href=v;},get href(){return this.attrs.href;}});
  const doc={title:'',createElement:make,getElementById:id=>nodes.find(n=>n.id===id),head:{append:n=>nodes.push(n),querySelector(selector){const m=selector.match(/^(\w+)\[(\w+)="([^"]+)"\]$/);return nodes.find(n=>n.tag===m[1]&&n.attrs[m[2]]===m[3]);}}};
  for(const path of ['/','/software-development-bokaro','/services','/contact?service=CRM','/404','/']){
    applySeo(path,doc);
    const expected=pageSeo(path);
    assert.equal(doc.title,expected.title);
    assert.equal(nodes.filter(n=>n.tag==='meta').length,seoTags(path).length);
    assert.equal(nodes.filter(n=>n.rel==='canonical').length,expected.canonical?1:0);
    assert.equal(nodes.filter(n=>n.id==='organization-schema').length,expected.path==='/'?1:0);
    assert.equal(nodes.filter(n=>n.id==='local-service-schema').length,expected.path==='/software-development-bokaro'?1:0);
    if(expected.canonical) assert.equal(nodes.find(n=>n.rel==='canonical').href,expected.canonical);
  }
});

test('local page is discoverable, substantive and has accurate service data',()=>{
  const path='/software-development-bokaro';
  const html=read(path.slice(1)+'.html');
  assert.match(read('index.html'),/href="\/software-development-bokaro"/);
  assert.match(read('index.html'),/IT company in Bokaro/);
  for(const phrase of ['Bokaro Steel City','Retail shops and distributors','Restaurants and cafes','Schools and institutes',COMPANY.email]) assert.ok(html.includes(phrase));
  const graph=JSON.parse(html.match(/<script id="local-service-schema" type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(graph,localServiceSchema());
  assert.equal(graph['@graph'][1].provider.name,COMPANY.legalName);
  assert.ok(graph['@graph'][1].areaServed.some(x=>x.name==='Chas'));
  assert.doesNotMatch(html,/"@type":"LocalBusiness"/);
});
