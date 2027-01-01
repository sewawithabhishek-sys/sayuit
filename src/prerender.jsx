import React from 'react';
import { renderToString } from 'react-dom/server';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import App from './App.jsx';
import { PUBLIC_PATHS, seoHead, sitemapXml, SITE_URL } from './seo.js';

const dist = join(process.cwd(), 'dist');
const template = readFileSync(join(dist, 'index.html'), 'utf8');
const headMarker = /<!-- seo:start -->[\s\S]*?<!-- seo:end -->/;
const rootMarker = '<div id="root"></div>';
if (!headMarker.test(template) || !template.includes(rootMarker)) throw new Error('SEO HTML template markers not found');
for (const path of [...PUBLIC_PATHS, '/404']) {
  const markup = renderToString(<App initialPath={path} contactEmail={import.meta.env.VITE_CONTACT_EMAIL || ''}/>);
  const html = template.replace(headMarker, () => seoHead(path)).replace(rootMarker, () => '<div id="root">'+markup+'</div>');
  writeFileSync(join(dist, path==='/'?'index.html':path.slice(1)+'.html'), html);
}
writeFileSync(join(dist,'robots.txt'), 'User-agent: *\nAllow: /\nSitemap: '+SITE_URL+'/sitemap.xml\n');
writeFileSync(join(dist,'sitemap.xml'),sitemapXml());
console.log('Pre-rendered '+PUBLIC_PATHS.length+' public pages and a noindex 404 page.');
