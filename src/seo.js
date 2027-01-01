export const SITE_URL = 'https://www.saryuit.com';
export const COMPANY = Object.freeze({
  name: 'Saryu IT',
  legalName: 'Saryu IT Private Limited',
  email: 'info@saryuit.com',
  hours: 'Monday–Saturday, 10 AM–6 PM (IST); Sunday closed',
  cin: 'U62091JH2026PTC029974',
  founded: '2026-12-29',
  incorporated: '29 December 2026',
  street: 'MS Gokul Dham Enclave, Shambhu Nath Gupta',
  locality: 'Chas (Bokaro), Chas',
  district: 'Bokaro',
  region: 'Jharkhand',
  postalCode: '827013',
  country: 'India',
  address: 'MS Gokul Dham Enclave, Shambhu Nath Gupta, Chas (Bokaro), Chas, Bokaro - 827013, Jharkhand, India',
});
export const PAGES = Object.freeze({
  '/': { title: 'Saryu IT | Software & IT Company in Bokaro, Jharkhand', description: 'Saryu IT Private Limited is a software and IT company in Bokaro, Jharkhand. We build websites, mobile apps, ERP, CRM and custom software for businesses in Bokaro and Chas.' },
  '/software-development-bokaro': { title: 'Software Development Services in Bokaro & Chas | Saryu IT', description: 'Plan your website, app, billing system, ERP, CRM or custom software with Saryu IT. Explore practical software solutions for businesses in Bokaro Steel City and Chas.' },
  '/services': { title: 'Website, App & Software Development | Saryu IT Bokaro', description: 'Explore web development, Android and iOS apps, ERP and CRM, e-commerce, cloud deployment and custom software services from Saryu IT in Bokaro.' },
  '/products': { title: 'Billing, Restaurant, Retail & School ERP | Saryu IT', description: 'Explore Saryu IT’s planned software products for restaurant billing, retail POS, school ERP, inventory, CRM and e-commerce. Register your interest.' },
  '/case-studies': { title: 'Software Design Case Study Concepts | Saryu IT', description: 'Explore illustrative software design and engineering case studies from Saryu IT, covering real business workflows in retail, restaurants and education.' },
  '/approach': { title: 'Our Software Development Process | Saryu IT', description: 'Discover how Saryu IT plans, designs, develops, tests and deploys custom websites, apps and business systems with clear project milestones.' },
  '/about': { title: 'About Saryu IT Private Limited | Bokaro, Jharkhand', description: 'Learn about Saryu IT Private Limited, a registered software development company incorporated in Chas, Bokaro, Jharkhand on 29 December 2026.' },
  '/contact': { title: 'Contact Saryu IT Private Limited | Chas, Bokaro', description: 'Contact Saryu IT Private Limited in Chas, Bokaro, Jharkhand to discuss website development, mobile apps, billing, ERP, CRM and custom software projects.' },
});
export const PUBLIC_PATHS = Object.freeze(Object.keys(PAGES));
const DEFAULT_IMAGE = SITE_URL + '/social-preview-v1.png';
const FALLBACK = { title:'Page Not Found | Saryu IT', description:'This page could not be found. Explore the official Saryu IT website.' };
export function normalizedPath(path = '/') {
  return path.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
}
export function pageSeo(path) {
  const key = normalizedPath(path);
  const exists = Object.hasOwn(PAGES, key);
  return { ...(exists ? PAGES[key] : FALLBACK), path: key, canonical: exists ? SITE_URL + key : null, robots: exists ? 'index, follow, max-image-preview:large' : 'noindex, follow' };
}
export function organizationSchema() {
  return {
    '@context':'https://schema.org',
    '@graph': [
      { '@type':['Organization','LocalBusiness'], '@id':SITE_URL+'/#organization', name:COMPANY.legalName, alternateName:COMPANY.name, legalName:COMPANY.legalName, url:SITE_URL+'/', logo:{'@type':'ImageObject',url:SITE_URL+'/favicon.svg'}, foundingDate:COMPANY.founded, identifier:{'@type':'PropertyValue',propertyID:'CIN',value:COMPANY.cin}, description:PAGES['/'].description, email:COMPANY.email, openingHoursSpecification:{'@type':'OpeningHoursSpecification',dayOfWeek:['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],opens:'10:00',closes:'18:00'}, areaServed:[{'@type':'City',name:'Bokaro Steel City'},{'@type':'City',name:'Chas'}], contactPoint:{'@type':'ContactPoint',contactType:'sales',email:COMPANY.email,url:SITE_URL+'/contact'}, address:{'@type':'PostalAddress',streetAddress:COMPANY.street,addressLocality:'Chas, Bokaro',addressRegion:COMPANY.region,postalCode:COMPANY.postalCode,addressCountry:'IN'} },
      { '@type':'WebSite', '@id':SITE_URL+'/#website',url:SITE_URL+'/',name:COMPANY.name,alternateName:COMPANY.legalName,publisher:{'@id':SITE_URL+'/#organization'} }
    ]
  };
}
export function localServiceSchema() {
  const path='/software-development-bokaro', url=SITE_URL+path;
  return {'@context':'https://schema.org','@graph':[
    {'@type':'WebPage','@id':url+'#webpage',url,name:PAGES[path].title,description:PAGES[path].description,isPartOf:{'@id':SITE_URL+'/#website'},mainEntity:{'@id':url+'#service'},breadcrumb:{'@id':url+'#breadcrumb'}},
    {'@type':'Service','@id':url+'#service',name:'Software development services in Bokaro and Chas',serviceType:'Custom software development',provider:{'@type':'Organization','@id':SITE_URL+'/#organization',name:COMPANY.legalName,url:SITE_URL+'/'},areaServed:[{'@type':'City',name:'Bokaro Steel City'},{'@type':'City',name:'Chas'}],url},
    {'@type':'BreadcrumbList','@id':url+'#breadcrumb',itemListElement:[{'@type':'ListItem',position:1,name:'Home',item:SITE_URL+'/'},{'@type':'ListItem',position:2,name:'Software development in Bokaro',item:url}]}
  ]};
}
export function seoTags(path) {
  const page=pageSeo(path);
  const entries=[
    ['name','description',page.description], ['name','robots',page.robots],
    ['property','og:title',page.title], ['property','og:description',page.description],
    ['property','og:type','website'], ['property','og:site_name',COMPANY.name], ['property','og:locale','en_IN'],
    ['property','og:image',DEFAULT_IMAGE], ['property','og:image:secure_url',DEFAULT_IMAGE],
    ['property','og:image:type','image/png'], ['property','og:image:width','1200'], ['property','og:image:height','630'],
    ['property','og:image:alt','Saryu IT logo and brand wordmark'],
    ['name','twitter:card','summary_large_image'], ['name','twitter:title',page.title],
    ['name','twitter:description',page.description], ['name','twitter:image',DEFAULT_IMAGE],
    ['name','twitter:image:alt','Saryu IT logo and brand wordmark']
  ];
  if(page.canonical) entries.push(['property','og:url',page.canonical]);
  return entries;
}
const escapeHtml = value => String(value).replace(/[&<>"']/g, ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
export function seoHead(path) {
  const page=pageSeo(path);
  const parts=['<title>'+escapeHtml(page.title)+'</title>', ...seoTags(path).map(([attr,key,value])=>'<meta '+attr+'="'+key+'" content="'+escapeHtml(value)+'" />')];
  if(page.canonical) parts.push('<link rel="canonical" href="'+escapeHtml(page.canonical)+'" />');
  if(page.path==='/') parts.push('<script id="organization-schema" type="application/ld+json">'+JSON.stringify(organizationSchema()).replace(/</g,'\\u003c')+'</script>');
  if(page.path==='/software-development-bokaro') parts.push('<script id="local-service-schema" type="application/ld+json">'+JSON.stringify(localServiceSchema()).replace(/</g,'\\u003c')+'</script>');
  return parts.join('\n    ');
}
export function applySeo(path, doc=globalThis.document) {
  if(!doc)return;
  const page=pageSeo(path);
  doc.title=page.title;
  for(const [attr,key,value] of seoTags(path)) {
    let node=doc.head.querySelector('meta['+attr+'="'+key+'"]');
    if(!node){node=doc.createElement('meta');node.setAttribute(attr,key);doc.head.append(node);}
    node.setAttribute('content',value);
  }
  let canonical=doc.head.querySelector('link[rel="canonical"]');
  if(page.canonical){if(!canonical){canonical=doc.createElement('link');canonical.rel='canonical';doc.head.append(canonical);}canonical.href=page.canonical;}
  else{canonical?.remove();doc.head.querySelector('meta[property="og:url"]')?.remove();}
  let schema=doc.getElementById('organization-schema');
  if(page.path==='/'){if(!schema){schema=doc.createElement('script');schema.id='organization-schema';schema.type='application/ld+json';doc.head.append(schema);}schema.textContent=JSON.stringify(organizationSchema());}
  else schema?.remove();
  let local=doc.getElementById('local-service-schema');
  if(page.path==='/software-development-bokaro'){if(!local){local=doc.createElement('script');local.id='local-service-schema';local.type='application/ld+json';doc.head.append(local);}local.textContent=JSON.stringify(localServiceSchema());}
  else local?.remove();
}
export function sitemapXml() {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+PUBLIC_PATHS.map(p=>'  <url><loc>'+SITE_URL+p+'</loc></url>').join('\n')+'\n</urlset>\n';
}
