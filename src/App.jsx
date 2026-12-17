import React from 'react';
import { browserStore } from './browserStore.js';

const paths = {
  arrow: 'M7 17 17 7M7 7h10v10', right:'M5 12h14m-6-6 6 6-6 6', chevron:'m9 18 6-6-6-6',
  code:'m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18', phone:'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm3 17h2',
  cloud:'M6 18a5 5 0 0 1-.5-10A7 7 0 0 1 19 10a4 4 0 0 1-1 8Z', grid:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  cart:'M3 3h2l2.5 12h12l2-8H6m3 13h.01M18 20h.01', chart:'M3 3v18h18M7 15l4-4 4 2 5-7', layers:'m12 2 10 6-10 6L2 8zm-10 10 10 6 10-6M2 16l10 6 10-6',
  shield:'m12 2 9 4v6c0 5-5 8-9 10-4-2-9-5-9-10V6zM8 12l3 3 5-6', bolt:'m13 2-9 12h7l-1 8 10-12h-7z',
  globe:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20Z',
  menu:'M4 6h16M4 12h16M4 18h16', close:'m6 6 12 12M18 6 6 18', check:'m5 12 4 4L19 6',
  mail:'M3 5h18v14H3zM3 6l9 7 9-7', pin:'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Zm-8-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  plus:'M12 5v14M5 12h14', minus:'M5 12h14', users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m7-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8m13 10v-2a4 4 0 0 0-3-3.9M16 3a4 4 0 0 1 0 8',
  school:'m2 9 10-6 10 6-10 6zM6 12v5c3 3 9 3 12 0v-5M22 9v7', receipt:'M5 3l2 2 2-2 3 2 3-2 2 2 2-2v18l-2-2-2 2-3-2-3 2-2-2-2 2zM9 9h6M9 13h6',
  restaurant:'M4 3v7a3 3 0 0 0 6 0V3M7 3v19m13 0V3c-5 3-6 7-6 10h6', store:'M3 9 5 3h14l2 6v3H3zm2 3v9h14v-9m-9 9v-6h4v6', copy:'M8 8h12v12H8zM16 8V4H4v12h4',
  terminal:'M3 4h18v16H3zM7 8l4 4-4 4m6 0h4', spark:'M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z', clock:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 6v6l4 2', target:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-5a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z'
};
function Icon({name, size=22, ...props}) { return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={paths[name] || paths.spark}/></svg>; }
const nav = [['Home','/'], ['Services','/services'], ['Products','/products'], ['Case Studies','/case-studies'], ['Approach','/approach'], ['About','/about']];
const serviceList = [
  {id:'web', icon:'code', title:'Web applications', desc:'Modern websites, SaaS platforms and custom business applications, engineered around the way you work.', points:['React interfaces & design systems','Custom APIs and integrations','Secure admin dashboards'], color:'mint'},
  {id:'mobile', icon:'phone', title:'Mobile development', desc:'Fast, intuitive Android and iOS experiences with a single, maintainable codebase.', points:['Flutter app development','Push notifications & app flows','App release support'], color:'blue'},
  {id:'software', icon:'grid', title:'Business software', desc:'Turn manual processes into reliable digital workflows that help your team do more.', points:['CRM & ERP systems','Billing and inventory','Role-based access & reports'], color:'violet'},
  {id:'commerce', icon:'cart', title:'E-commerce solutions', desc:'Build online shopping experiences, from catalog and checkout to multi-store operations.', points:['Storefronts & mobile commerce','Orders, catalog & inventory','Payment integrations'], color:'amber'},
  {id:'cloud', icon:'cloud', title:'Cloud & DevOps', desc:'Plan, launch and maintain applications with dependable infrastructure and deployment workflows.', points:['Cloud & VPS deployment','CI/CD and monitoring','Backups & scaling plans'], color:'blue'},
  {id:'design', icon:'layers', title:'Product design', desc:'Create interfaces that feel as good as they look, with an emphasis on clarity and usability.', points:['UX research & wireframes','Interactive prototypes','Responsive design systems'], color:'mint'}
];
const products = [
  {name:'Saryu Billing', category:'Retail', icon:'receipt', desc:'Simplify billing, invoices and everyday sales.', features:['Invoice workflows','Sales reports','Stock visibility'], tone:'mint'},
  {name:'Saryu School ERP', category:'Education', icon:'school', desc:'Connect school administration, staff and student workflows.', features:['Student records','Attendance','Fee management'], tone:'violet'},
  {name:'Saryu Restaurant', category:'Retail', icon:'restaurant', desc:'Bring restaurant ordering and daily operations together.', features:['Menu management','Order workflows','Sales overview'], tone:'amber'},
  {name:'Saryu Retail', category:'Retail', icon:'store', desc:'Manage store operations with a cleaner, connected workspace.', features:['Inventory tracking','Store workflows','Product catalog'], tone:'blue'},
  {name:'Saryu CRM', category:'Business', icon:'users', desc:'Organize customer relationships, leads and follow-ups.', features:['Lead pipeline','Customer records','Activity history'], tone:'mint'},
  {name:'Saryu E-Commerce', category:'Business', icon:'cart', desc:'A flexible digital storefront concept for growing businesses.', features:['Product discovery','Order management','Multi-store workflows'], tone:'violet'}
];
const steps = [
  {n:'01', icon:'target', title:'Discover', text:'Understand your business, customers, requirements and the outcome that matters.', output:'Project brief & scope'},
  {n:'02', icon:'layers', title:'Design', text:'Map journeys, define architecture and turn the solution into a visual prototype.', output:'UX prototype & technical plan'},
  {n:'03', icon:'code', title:'Engineer', text:'Build in focused iterations, integrate systems and review progress together.', output:'Working software'},
  {n:'04', icon:'shield', title:'Validate', text:'Test key workflows, review security and prepare the release with your feedback.', output:'Release-ready build'},
  {n:'05', icon:'bolt', title:'Launch & evolve', text:'Deploy with a handover plan, then prioritize improvements based on real feedback.', output:'Launch & next-step roadmap'}
];
const faqs = [ ['What types of projects can we discuss?', 'Websites, web apps, mobile apps, business systems, e-commerce and cloud deployment. We define the right scope together before starting.'], ['Can you work with an existing application?', 'Yes. We can review an existing codebase and discuss maintenance, integrations, redesigns or migration as part of discovery.'], ['How are timelines and costs decided?', 'We estimate based on your requirements, integrations, project complexity and delivery milestones. A project brief helps us provide a useful estimate.'], ['Can Saryu IT help after launch?', 'Post-launch support and improvements can be included in the agreed project scope. We discuss handover and ongoing maintenance before release.'] ];
const titleMap = {'/':'Build what’s next.','/services':'Services','/products':'Product concepts','/case-studies':'Case Studies','/approach':'Our approach','/about':'About us','/contact':'Start a project'};

function Brand(){return <span className="brand"><svg className="brand-mark" viewBox="0 0 44 44" fill="none" aria-hidden="true"><path d="M3 14 22 3l19 11-19 11Z" fill="#B5FCE1"/><path d="M3 24 22 35l19-11v7L22 42 3 31Z" fill="#52CBFF"/><path d="M3 24 22 35v7L3 31Z" fill="#7871FF"/></svg><span>SARYU<span className="brand-accent">.</span>IT<small>TECHNOLOGY STUDIO</small></span></span>}
function Link({to, go, className='', children, ...rest}) { return <a href={to} className={className} {...rest} onClick={e=>{if(!e.defaultPrevented && e.button===0 && !e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();go(to);}}}>{children}</a> }
function Btn({to='/contact', go, children, secondary=false}) {return <Link to={to} go={go} className={'btn '+(secondary?'btn-secondary':'btn-primary')}>{children}<Icon name={secondary?'right':'arrow'} size={17}/></Link>}
function Eyebrow({children}) {return <div className="eyebrow"><span></span>{children}</div>}
function SectionHead({tag,title,desc,side}) {return <div className="section-heading"><div><Eyebrow>{tag}</Eyebrow><h2>{title}</h2>{desc&&<p>{desc}</p>}</div>{side}</div>}
function HeroArt(){return <div className="hero-art" aria-hidden="true">
  <div className="art-grid"/><div className="art-glow"/><div className="orbit orbit-outer"/><div className="orbit orbit-middle"/><div className="orbit orbit-inner"/><div className="orb orb-one"/><div className="orb orb-two"/>
  <div className="scene"><div className="platform platform-base"><div className="platform-top"/><div className="platform-front"/><div className="platform-side"/></div><div className="platform platform-mid"><div className="platform-top"/><div className="platform-front"/><div className="platform-side"/></div><div className="platform platform-upper"><div className="platform-top"><div className="chip-outline"/><div className="chip-core"><svg viewBox="0 0 44 44"><path d="M3 14 22 3l19 11-19 11Z" fill="#B5FCE1"/><path d="M3 24 22 35l19-11v7L22 42 3 31Z" fill="#52CBFF"/><path d="M3 24 22 35v7L3 31Z" fill="#7871FF"/></svg></div></div><div className="platform-front"/><div className="platform-side"/></div></div>
  <div className="float-card card-web"><span className="float-icon mint"><Icon name="code" size={20}/></span><div><b>Web engineering</b><small>React · Node.js</small></div><span className="online-dot"/></div>
  <div className="float-card card-app"><span className="float-icon violet"><Icon name="phone" size={19}/></span><div><b>Mobile experiences</b><small>Android · iOS</small></div></div>
  <div className="float-card card-cloud"><span className="float-icon blue"><Icon name="cloud" size={20}/></span><div><b>Cloud-ready</b><small>Built to scale</small></div></div>
  <div className="art-caption"><span className="cross">+</span> SARYU / SYSTEMS LAB <span>01 — 03</span></div>
</div>}
function ServiceCard({item,go,details=false}){return <article className={'service-card '+item.color}><div className="card-top"><div className="tile-icon"><Icon name={item.icon}/></div><span className="small-index">/{String(serviceList.indexOf(item)+1).padStart(2,'0')}</span></div><h3>{item.title}</h3><p>{item.desc}</p>{details&&<ul className="feature-list">{item.points.map(p=><li key={p}><Icon name="check" size={15}/>{p}</li>)}</ul>}<Link to={'/contact?service='+encodeURIComponent(item.title)} go={go} className="card-link">{details?'Discuss this service':'Explore solution'} <Icon name="arrow" size={16}/></Link></article>}
function ProductCard({item,go}){return <article className={'product-card '+item.tone}><div className="product-visual"><div className="product-orbit"/><div className="product-icon"><Icon name={item.icon} size={44}/></div><span className="visual-label">SARYU / {item.category.toUpperCase()}</span><span className="visual-dot"/></div><div className="product-body"><span className="pill">{item.category} · concept</span><h3>{item.name}</h3><p>{item.desc}</p><div className="product-features">{item.features.map(f=><span key={f}>{f}</span>)}</div><Link to={'/contact?service='+encodeURIComponent(item.name)} go={go} className="card-link">Register interest <Icon name="arrow" size={16}/></Link></div></article>}
function CTA({go}){return <section className="cta"><div className="cta-art" aria-hidden="true"/><div><Eyebrow>LET'S BUILD SOMETHING</Eyebrow><h2>Good ideas deserve<br/>great execution.</h2><p>Tell us what you are working on. We'll explore the right way to make it happen.</p></div><Btn go={go}>Start a conversation</Btn></section>}
function Home({go}){return <React.Fragment>
  <section className="hero wrap"><div className="hero-copy"><Eyebrow>SOFTWARE. DESIGN. ENGINEERING.</Eyebrow><h1>Build what’s <span className="gradient-text">next.</span></h1><p className="hero-lead">Digital products built with purpose.</p><p className="hero-description">We turn ambitious ideas into powerful web platforms, mobile apps and business software — designed to feel simple and engineered to grow.</p><div className="button-row"><Btn go={go}>Start your project</Btn><Btn go={go} to="/services" secondary>Explore services</Btn></div><div className="hero-note"><span className="online-dot"/> Your idea. Our engineering. A shared vision.</div></div><HeroArt/></section>
  <div className="tech-strip"><div className="wrap tech-inner"><span className="tech-label">BUILT WITH THE<br/>RIGHT TECHNOLOGY</span>{['React','Node.js','Flutter','MongoDB','Cloud'].map((t,i)=><span className="tech" key={t}><Icon name={['code','terminal','phone','layers','cloud'][i]} size={21}/>{t}</span>)}</div></div>
  <section className="wrap section"><SectionHead tag="01 / OUR EXPERTISE" title={<>Technology that <em>moves you forward.</em></>} desc="End-to-end digital engineering, from the first sketch to a product that works in the real world." side={<Btn to="/services" go={go} secondary>All services</Btn>}/><div className="services-grid">{serviceList.map(s=><ServiceCard key={s.id} item={s} go={go}/>)}</div></section>
  <section className="wrap section product-section"><SectionHead tag="02 / PRODUCT STUDIO" title={<>Designed for <em>everyday business.</em></>} desc="Explore our planned suite of industry-focused software products and tell us what your business needs." side={<Btn to="/products" go={go} secondary>All product concepts</Btn>}/><div className="products-grid">{[products[0],products[1],products[4]].map(p=><ProductCard key={p.name} item={p} go={go}/>)}</div></section>
  <section className="wrap section"><div className="approach-home"><div><Eyebrow>03 / OUR WAY OF WORKING</Eyebrow><h2>Complex problems.<br/><em>Clear solutions.</em></h2><p>We believe great software starts with the right questions. We keep communication clear, decisions intentional and delivery focused on your goals.</p><Btn to="/approach" go={go} secondary>See our approach</Btn></div><div className="mini-steps">{steps.map(s=><div key={s.n}><span>{s.n}</span><Icon name={s.icon}/><b>{s.title}</b><Icon name="chevron" size={18}/></div>)}</div></div></section>
  <div className="wrap"><CTA go={go}/></div>
</React.Fragment>}
function PageHero({tag,title,desc,go,button}){return <section className="wrap page-hero"><div><Eyebrow>{tag}</Eyebrow><h1>{title}</h1><p>{desc}</p>{button&&<Btn go={go}>{button}</Btn>}</div><div className="page-art" aria-hidden="true"><div className="page-ring ring-a"/><div className="page-ring ring-b"/><div className="page-ring ring-c"/><div className="page-core"><Icon name="layers" size={67}/></div><div className="page-dot"/></div></section>}
function Services({go}){return <React.Fragment><PageHero tag="SERVICES / 01" title={<>Build better.<br/><span className="gradient-text">Grow smarter.</span></>} desc="From an idea on paper to a full-scale platform, we design and develop technology around your business." go={go} button="Discuss your project"/><section className="wrap section page-section"><SectionHead tag="CAPABILITIES" title="Solutions across the stack" desc="Choose a starting point. We can combine capabilities into a project tailored to your goals."/><div className="services-grid">{serviceList.map(s=><ServiceCard key={s.id} item={s} go={go} details/>)}</div></section><section className="wrap section"><SectionHead tag="ENGINEERING PRINCIPLES" title="Quality is part of the process."/><div className="values-grid">{[['shield','Security-minded','Plan access controls, validation and sensible security practices from the start.'],['bolt','Performance-focused','Design for responsive interactions and practical scalability.'],['layers','Maintainable','Make structure, documentation and handover part of the delivery.']].map(([i,t,d])=><article className="value-card" key={t}><Icon name={i}/><h3>{t}</h3><p>{d}</p></article>)}</div></section><div className="wrap"><CTA go={go}/></div></React.Fragment>}
class Products extends React.Component {state={filter:'All'};render(){const {go}=this.props;const filters=['All','Retail','Education','Business'];return <React.Fragment><PageHero tag="PRODUCTS / 02" title={<>Software for<br/><span className="gradient-text">real businesses.</span></>} desc="Our product studio is exploring focused software concepts for retail, education, restaurants and growing teams."/><section className="wrap section page-section"><SectionHead tag="PRODUCT ROADMAP" title="Explore our product concepts" desc="These are planned concepts, not currently advertised as launched products. Register your interest to discuss requirements."/><div className="filters" role="group" aria-label="Filter products">{filters.map(f=><button type="button" key={f} className={this.state.filter===f?'filter active':'filter'} aria-pressed={this.state.filter===f} onClick={()=>{this.setState({filter:f});browserStore.track('product_filter_changed','/products');}}>{f}</button>)}</div><div className="products-grid">{products.filter(p=>this.state.filter==='All'||p.category===this.state.filter).map(p=><ProductCard key={p.name} item={p} go={go}/>)}</div></section><div className="wrap"><CTA go={go}/></div></React.Fragment>}}
const studyStyles = `
.studies{padding-block:clamp(44px,6vw,86px)}
.study-head,.study-end,.study-bar,.study-days{display:flex;align-items:center;justify-content:space-between}
.study-head{align-items:end;gap:24px;flex-wrap:wrap}
.study-head h1{margin-top:18px;font-size:clamp(42px,7vw,94px);line-height:1.03}
.study-head p{max-width:385px;font-size:17px;margin-bottom:5px}
.study-picker{display:flex;gap:8px;margin:40px 0 22px}
.study-picker button{display:flex;align-items:center;gap:8px;background:var(--panel);color:#c2cfe1;border:1px solid #304057;border-radius:28px;padding:11px 19px;font-size:14px;font-weight:600}
.study-picker button:hover{border-color:var(--mint)}
.study-picker button[aria-pressed=true]{background:var(--mint);color:#092520}
.studies article{border:1px solid #293b54;border-radius:26px;background:linear-gradient(118deg,#14243b,#0c1525);overflow:hidden}
.study-feature{display:grid;grid-template-columns:47% 53%}
.study-copy{padding:clamp(30px,4.1vw,62px);align-self:center}
.study-copy strong,.study-grid small{font:600 12px monospace;color:var(--tint);text-transform:uppercase;letter-spacing:.12em}
.study-copy h2{font-size:clamp(34px,3.7vw,54px);margin:22px 0 18px}
.study-copy p{color:#bcc9da;line-height:1.72}
.study-copy button{background:var(--tint);color:#0e1828;margin-top:30px}
.study-art{display:grid;place-items:center;position:relative;overflow:hidden;padding:48px 20px;background:radial-gradient(ellipse at 86% 0%,#fff9,transparent 60%),linear-gradient(140deg,var(--tint),var(--ink))}
.study-art:before{content:'';position:absolute;inset:-60%;background:repeating-radial-gradient(ellipse at center,transparent 0 23px,#ffffff40 24px,transparent 25px 44px);transform:rotate(-36deg) scaleY(.66)}
.study-screen{position:relative;width:min(90%,385px);border-radius:19px;background:#fff;color:#14223a;box-shadow:0 24px 50px #071c3840,0 4px 0 #dce5ec,0 0 0 7px #ffffff36;transform:rotate(-3deg);transition:transform .35s}
.study-art:hover .study-screen{transform:rotate(0)}
.study-bar{padding:16px 6%;border-bottom:1px solid #ecedf3;font-weight:750;font-size:14px;gap:9px}
.study-bar svg{color:var(--ink)}
.study-bar small{margin-left:auto;letter-spacing:.12em;font-size:9px;color:#52627a}
.study-body{padding:5% 6%;font-size:12px;color:#50607a;font-weight:550}
.study-body b{font-size:38px;letter-spacing:-.04em;color:#122137;line-height:1.35}
.study-body svg{display:block}
.study-days{font-size:10px}
.study-values,.study-grid{display:grid;grid-template-columns:repeat(3,1fr)}
.study-values{margin-top:18px;gap:5px;font-size:10px}
.study-values div{border-radius:8px;background:#f2f6f9;padding:10px 5px;text-align:center}
.study-values strong{display:block;font-size:18px;color:var(--ink)}
#study-details{scroll-margin-top:90px}.study-grid{border-top:1px solid #304057;padding:4%;gap:5%}
.study-grid h3{margin:12px 0}
.study-grid p{line-height:1.7}
.study-end{margin-top:60px;flex-wrap:wrap;gap:24px}
.study-end h2{font-size:clamp(28px,3vw,44px)}
@media(max-width:900px){
.study-feature,.study-grid{grid-template-columns:1fr}
.study-grid{padding:28px;gap:28px}
.study-head p{max-width:540px}
.study-art{padding:36px 10px}
.study-copy{padding:28px}
.study-picker{margin:28px 0 16px;gap:5px}
.study-picker button{padding:10px 0;justify-content:center;flex:1;font-size:12px}
.study-values{font-size:9px}
}
@media(max-width:510px){.study-picker svg{display:none}.study-screen{transform:none;width:94%}.study-bar{font-size:12px}.study-copy{padding:24px}.study-head p{font-size:15px}}
`;

const studies = [
  {
    sector: 'Retail', name: 'Saryu Retail', icon: 'store', accent: '#83f5d1', deep: '#007969',
    title: 'One stock count across every store.',
    intro: 'A customer wants the last pair of headphones. Can the sales team promise a pickup while another store is taking orders?',
    metric: 'Available to sell', value: '124', unit: 'units', chart: 'Stock movement',
    line: 'M0 70 C32 70 34 39 68 48 S115 73 151 41 S193 54 229 29 S269 43 310 13',
    rows: [['On hand','148'],['Reserved','24'],['Available','124']],
    sections: [
      ['The challenge','A shelf count includes items that customers have already reserved. A cashier checking that number alone could promise the same unit twice.'],
      ['The design','Show stock on hand and reservations side by side. Use the remaining quantity for pickup decisions and keep the store location attached to each reservation.'],
      ['At the counter','With 148 units on hand and 24 reserved, staff can offer 124. When a customer cancels a reservation for one unit, availability returns to 125.']
    ]
  },
  {
    sector: 'Education', name: 'Saryu School ERP', icon: 'school', accent: '#c4baff', deep: '#6042ce',
    title: 'From morning roll call to parent follow-up.',
    intro: 'When a student misses class, how can the school office tell an absence from a register that a teacher is still filling in?',
    metric: 'Attendance today', value: '95', unit: '%', chart: 'Daily attendance',
    line: 'M0 57 Q30 22 60 38 T120 32 T180 41 T240 30 T310 17',
    rows: [['Enrolled','320'],['Present','304'],['Absent','16']],
    sections: [
      ['The challenge','A blank attendance entry can mean a late register or an absent child. Starting calls before teachers finish creates confusion for families.'],
      ['The design','Give each class register a draft and a submitted state. Only confirmed absences appear in the office follow-up list, grouped by class.'],
      ['In the office','Once all registers are in, the office can see that 304 of 320 students are present. Staff can open the 16 absence records and log each parent call.']
    ]
  },
  {
    sector: 'Sales CRM', name: 'Saryu CRM', icon: 'users', accent: '#ffca91', deep: '#ab501a',
    title: 'A clear next step for every enquiry.',
    intro: 'A prospect asks for a quote on Friday. When the sales team returns on Monday, who owns the conversation?',
    metric: 'Open opportunities', value: '48', unit: 'leads', chart: 'Open pipeline',
    line: 'M0 72 Q28 72 53 51 T110 51 Q140 70 177 37 T237 26 Q265 52 310 9',
    rows: [['New enquiries','18'],['In discussion','21'],['Proposal sent','9']],
    sections: [
      ['The challenge','A quote can sit in a chat thread while two salespeople each assume the other has called the customer.'],
      ['The design','Keep the proposal, assigned salesperson and next call date on the same lead record. Group open conversations by sales stage.'],
      ['At the Monday review','The manager can go straight to the nine proposals awaiting a response. Each salesperson sees which calls are due and the last note from the customer.']
    ]
  }
];

function CaseStudies({go}) {
  const [index, select] = React.useState(0);
  const [expanded, show] = React.useState(false);
  const study = studies[index];
  return <div className="wrap studies">
    <style>{studyStyles}</style>
    <div className="study-head">
      <div><Eyebrow>SARYU IT / PRODUCT DESIGN</Eyebrow><h1>Case <span className="gradient-text">studies.</span></h1></div>
      <p>Three everyday business problems, explored through interactive product concepts with sample data.</p>
    </div>
    <div className="study-picker" role="group" aria-label="Choose a case study">
      {studies.map((s,i)=><button type="button" key={s.name} aria-pressed={index===i} onClick={()=>{if(index!==i){select(i);show(false)}}}><Icon name={s.icon} size={17}/>{s.sector}</button>)}
    </div>
    <article style={{'--tint':study.accent,'--ink':study.deep}} aria-live="polite">
      <div className="study-feature">
        <div className="study-copy">
          <strong>0{index+1} &nbsp; / &nbsp; {study.name}</strong>
          <h2>{study.title}</h2><p>{study.intro}</p>
          <button type="button" className="btn" aria-expanded={expanded} aria-controls="study-details" onClick={()=>{show(!expanded);if(!expanded)requestAnimationFrame(()=>document.getElementById('study-details')?.scrollIntoView({block:'nearest'}))}}>{expanded?'Close case study':'Read case study'}<Icon name="right" size={18} style={{transform:expanded?'rotate(-90deg)':'rotate(90deg)'}}/></button>
        </div>
        <div className="study-art" key={study.name}>
          <div className="study-screen">
            <div className="study-bar"><Icon name={study.icon} size={19}/>{study.name}<small>PREVIEW</small></div>
            <div className="study-body">
              <span>{study.metric}</span><div><b>{study.value}</b> {study.unit}</div>
              <svg viewBox="0 0 310 92" width="100%" role="img" aria-label={study.chart+' over seven days, illustrative trend'}>
                <defs><linearGradient id="studyFill" x2="0" y2="1"><stop stopColor="var(--ink)" stopOpacity=".26"/><stop offset="1" stopColor="var(--ink)" stopOpacity="0"/></linearGradient></defs>
                <path d="M0 20H310M0 50H310M0 80H310" stroke="#e4e9f0" strokeDasharray="3 4"/>
                <path d={study.line+' V92 H0Z'} fill="url(#studyFill)"/>
                <path d={study.line} stroke="var(--ink)" strokeWidth="3" fill="none"/>
              </svg>
              <div className="study-days">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><span key={d}>{d}</span>)}</div>
              <div className="study-values">{study.rows.map(([label,value])=><div key={label}>{label}<strong>{value}</strong></div>)}</div>
            </div>
          </div>
        </div>
      </div>
      <div id="study-details" hidden={!expanded}>
        <div className="study-grid">{study.sections.map(([title,copy],i)=><section key={title}><small>0{i+1}</small><h3>{title}</h3><p>{copy}</p></section>)}</div>
      </div>
    </article>
    <div className="study-end"><h2>What would you like to <em>build?</em></h2><Btn go={go}>Discuss your project</Btn></div>
  </div>
}

function Approach({go}){return <React.Fragment><PageHero tag="APPROACH / 03" title={<>Ideas into<br/><span className="gradient-text">impact.</span></>} desc="A clear, collaborative path from your first conversation to working software, and the improvements that come after."/><section className="wrap section page-section"><SectionHead tag="OUR DELIVERY MODEL" title="Five intentional steps." desc="Every project is different. This is the framework we use to keep the work organized and transparent."/><div className="timeline">{steps.map(s=><article className="timeline-row" key={s.n}><span className="timeline-number">{s.n}</span><div className="timeline-icon"><Icon name={s.icon}/></div><div><h3>{s.title}</h3><p>{s.text}</p></div><div className="deliverable"><small>KEY OUTPUT</small><b>{s.output}</b></div></article>)}</div></section><div className="wrap"><CTA go={go}/></div></React.Fragment>}
function About({go}){return <React.Fragment><PageHero tag="ABOUT / 04" title={<>Technology with<br/><span className="gradient-text">a purpose.</span></>} desc="Saryu IT is a technology studio being built around practical engineering, thoughtful design and the ambition to help businesses grow with software." go={go} button="Work with us"/><section className="wrap section page-section"><div className="about-story"><div><Eyebrow>WHAT WE BELIEVE</Eyebrow><h2>Better digital experiences<br/>start with <em>better thinking.</em></h2></div><div><p>We bring together web engineering, mobile development and business software to solve practical challenges. Our focus is not just on building features, but on understanding the people and processes behind them.</p><p>From custom client solutions to our own planned product suite, our goal is to build technology that feels useful, reliable and easy to adopt.</p></div></div><div className="values-grid">{[['target','Purpose first','Start with the problem, not the technology.'],['users','People matter','Build with empathy and keep collaboration simple.'],['code','Engineering craft','Prefer clear code, practical architecture and thoughtful details.']].map(([i,t,d])=><article className="value-card" key={t}><Icon name={i}/><h3>{t}</h3><p>{d}</p></article>)}</div></section><section className="wrap section"><div className="approach-home"><div><Eyebrow>OUR DIRECTION</Eyebrow><h2>Local roots.<br/><em>Ambitious ideas.</em></h2><p>Based in India, with the ambition to create software for businesses wherever they are. We are building our product roadmap and client services with a long-term perspective.</p><Btn go={go} to="/products" secondary>Explore our vision</Btn></div><div className="about-visual" aria-hidden="true"><Icon name="globe" size={156}/><span className="about-label"><span className="online-dot"/> BUILDING FROM INDIA</span></div></div></section><div className="wrap"><CTA go={go}/></div></React.Fragment>}
class FAQ extends React.Component{state={active:-1};render(){return <div className="faq-list">{faqs.map(([q,a],i)=><div className="faq-item" key={q}><button type="button" aria-expanded={this.state.active===i} aria-controls={'faq-'+i} onClick={()=>{if(this.state.active!==i) browserStore.track('faq_opened','/contact');this.setState({active:this.state.active===i?-1:i});}}>{q}<Icon name={this.state.active===i?'minus':'plus'} size={19}/></button>{this.state.active===i&&<p id={'faq-'+i}>{a}</p>}</div>)}</div>}}
class Contact extends React.Component {constructor(props){super(props);const stored=browserStore.read();const options=[...serviceList.map(x=>x.title),...products.map(x=>x.name),'Something else'];const query=new URLSearchParams(window.location.search).get('service')||'';const selected=options.includes(query)?query:'';this.state={name:'',email:'',company:'',service:'',budget:'',details:'',...(stored.draft?.fields||{}),...(selected?{service:selected}:{}),rememberDraft:stored.preferences.rememberDraft,status:'',storageMessage:stored.draft?'Your saved draft was restored on this device.':''};}
  fields=()=>{const {name,email,company,service,budget,details}=this.state;return {name,email,company,service,budget,details};};
  change=(key,value)=>this.setState({[key]:value,status:''},()=>{if(this.state.rememberDraft){const ok=browserStore.saveDraft(this.fields());this.setState({storageMessage:ok?'Draft saved on this device.':'Local storage is unavailable. Your current form is still available.'});}});
  toggleDraft=enabled=>{const ok=browserStore.setRememberDraft(enabled);this.setState({rememberDraft:ok&&enabled,storageMessage:ok?(enabled?'Draft saving enabled on this device.':'Draft saving disabled and stored draft cleared.'):'Local storage is unavailable.'},()=>{if(ok&&enabled&&!browserStore.saveDraft(this.fields()))this.setState({storageMessage:'Unable to save the draft on this device.'});});};
  clearDraft=()=>{const ok=browserStore.clearDraft();this.setState({name:'',email:'',company:'',service:'',budget:'',details:'',status:'',storageMessage:ok?'Draft cleared.':'Form cleared; stored draft could not be removed.'});};
  brief=()=>{const {name,email,company,service,budget,details}=this.state;return ['Saryu IT — Project enquiry','Name: '+name,'Email: '+email,'Company: '+(company||'Not specified'),'Project: '+service,'Budget: '+(budget||'Not specified'),'','Project details:',details].join('\n');};
  submit=e=>{e.preventDefault();const result=browserStore.saveEnquiry(this.fields());if(result.ok&&!result.duplicate)browserStore.track('enquiry_prepared','/contact');const email=this.props.contactEmail;const local=result.ok?'Your enquiry is saved on this device only.':'Local saving is unavailable; you can still copy or download the brief.';this.setState({status:local+(email?' Send the prepared email from your email app to contact us.':' It has not been sent to Saryu IT. Copy or download your brief below.')});if(email){window.location.href='mailto:'+encodeURIComponent(email)+'?subject='+encodeURIComponent('Project enquiry: '+this.state.service)+'&body='+encodeURIComponent(this.brief());}};
  copy=async()=>{try{await navigator.clipboard.writeText(this.brief());browserStore.track('brief_copied','/contact');this.setState({status:'Project brief copied to clipboard.'});}catch{this.setState({status:'Clipboard unavailable. Use Save brief instead.'});}};
  save=()=>{const url=URL.createObjectURL(new Blob([this.brief()],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download='saryu-project-brief.txt';a.click();browserStore.track('brief_downloaded','/contact');setTimeout(()=>URL.revokeObjectURL(url),1000);};
  render(){const s=this.state;const options=[...serviceList.map(x=>x.title),...products.map(x=>x.name),'Something else'];const field=(key,label,type='text',required=false,placeholder='')=><label>{label}<input name={key} type={type} required={required} value={s[key]} placeholder={placeholder} maxLength={{name:120,email:254,company:180}[key]} onChange={e=>this.change(key,e.target.value)}/></label>;return <React.Fragment><PageHero tag="CONTACT / 05" title={<>Let’s make<br/><span className="gradient-text">it happen.</span></>} desc="Tell us about your idea, challenge or next big step. Start with a project brief so we can understand what you need."/><section className="wrap section page-section contact-grid"><div className="contact-aside"><Eyebrow>START A CONVERSATION</Eyebrow><h2>What are you<br/>building?</h2><p>Share a little about your business, your goals and the software you have in mind.</p><div className="contact-detail"><span className="tile-icon"><Icon name="pin"/></span><div><b>Based in India</b><small>Digital-first collaboration</small></div></div>{this.props.contactEmail&&<div className="contact-detail"><span className="tile-icon"><Icon name="mail"/></span><div><b>Email</b><a href={'mailto:'+this.props.contactEmail}>{this.props.contactEmail}</a></div></div>}<div className="contact-detail"><span className="tile-icon"><Icon name="clock"/></span><div><b>Next step</b><small>Discuss goals, scope and milestones</small></div></div><div className="contact-note"><Icon name="shield" size={19}/><p>Enquiries prepared below are saved on this device for up to 30 days (expired data is removed on a later visit). Nothing is sent to our server. Draft saving is optional. Avoid passwords, payment details or other sensitive information.</p></div></div><form className="contact-form" onSubmit={this.submit}><div className="form-heading"><span className="pill">PROJECT ENQUIRY</span><h3>Tell us about your project</h3><p>Fields marked * are required.</p></div><div className="form-row">{field('name','Full name *','text',true,'Your name')}{field('email','Email address *','email',true,'you@example.com')}</div>{field('company','Company / organization','text',false,'Your business name')}<div className="form-row"><label>What do you need? *<select name="service" required value={s.service} onChange={e=>this.change('service',e.target.value)}><option value="">Select a service</option>{options.map(o=><option key={o}>{o}</option>)}</select></label><label>Estimated budget<select name="budget" value={s.budget} onChange={e=>this.change('budget',e.target.value)}><option value="">Not decided</option><option>Under ₹50,000</option><option>₹50,000 – ₹2 lakh</option><option>₹2 lakh – ₹5 lakh</option><option>₹5 lakh+</option></select></label></div><label>Project details *<textarea name="details" required rows="5" value={s.details} maxLength={4000} onChange={e=>this.change('details',e.target.value)} placeholder="What problem are you solving? What would success look like?"/></label><div className="local-draft-controls"><label className="local-draft-checkbox"><input type="checkbox" checked={s.rememberDraft} onChange={e=>this.toggleDraft(e.target.checked)}/> Remember my unfinished form on this device</label><div className="local-draft-actions"><button type="button" className="privacy-text-button" onClick={this.clearDraft}>Clear draft</button>{s.storageMessage&&<span role="status">{s.storageMessage}</span>}</div></div><button type="submit" className="btn btn-primary">{this.props.contactEmail?'Save & prepare email':'Prepare & save enquiry locally'}<Icon name="arrow" size={17}/></button>{s.status&&<div className="form-status" role="status">{s.status}</div>}{s.status&&<div className="button-row"><button type="button" className="btn btn-secondary" onClick={this.copy}><Icon name="copy" size={16}/>Copy brief</button><button type="button" className="btn btn-secondary" onClick={this.save}>Save brief<Icon name="right" size={16}/></button></div>}</form></section><section className="wrap section faq-section"><SectionHead tag="GOOD TO KNOW" title="Frequently asked questions"/><FAQ/></section></React.Fragment>}}
function NotFound({go}){return <section className="wrap section not-found"><Eyebrow>404 / PAGE NOT FOUND</Eyebrow><h1>Lost in space?</h1><p>That page does not exist. Let's get you back on track.</p><Btn go={go} to="/">Back to home</Btn></section>}
function Footer({go}){return <footer className="footer"><div className="wrap footer-main"><div className="footer-brand"><Link to="/" go={go} aria-label="Saryu IT home"><Brand/></Link><p>Thoughtful technology for ambitious businesses.<br/>Designed with purpose. Built for what’s next.</p></div><div><h4>Explore</h4>{nav.slice(1).map(([n,p])=><Link key={p} to={p} go={go}>{n}</Link>)}</div><div><h4>Capabilities</h4>{serviceList.slice(0,4).map(s=><Link key={s.id} to={'/contact?service='+encodeURIComponent(s.title)} go={go}>{s.title}</Link>)}</div><div><h4>Work together</h4><p>Have an idea?<br/>Tell us what you're building.</p><Link to="/contact" go={go} className="footer-cta">Start a project <Icon name="arrow" size={16}/></Link></div></div><div className="wrap footer-bottom"><span>© {new Date().getFullYear()} Saryu IT.</span><span><span className="online-dot"/> Designed for the digital future.</span><span>India · Technology studio</span></div></footer>}
function BrowserPrivacy({activity,onChoice,onClear,message}){return <><section className="wrap browser-privacy" aria-label="Browser data preferences"><div><h4>Browser data & privacy</h4><p>Basic page and button activity is saved on this device by default for up to 30 days. You can disable or clear it below. No form contents are included in activity history. Enquiries and optional drafts are stored separately; nothing is sent automatically.</p><p className="privacy-retention">Local data is limited to 20 enquiries and 150 activity events. Expired records are removed on a later visit.</p>{message&&<p role="status">{message}</p>}</div><div className="privacy-actions"><button type="button" className="btn btn-secondary" onClick={()=>onChoice(activity!=='allowed')}>{activity==='allowed'?'Disable & clear activity':'Allow activity history'}</button><button type="button" className="btn btn-secondary" onClick={onClear}>Clear all browser data</button></div></section></>}
export default class App extends React.Component {
  state={location:window.location.pathname+window.location.search,menu:false,activity:browserStore.read().preferences.activity,privacyMessage:'',resetVersion:0};
  pagePath=()=>{const p=window.location.pathname.replace(/\/$/,'')||'/';return Object.hasOwn(titleMap,p)?p:'/404';};
  chooseActivity=allowed=>{const ok=browserStore.setActivityPreference(allowed);this.setState({activity:ok?(allowed?'allowed':'denied'):browserStore.read().preferences.activity,privacyMessage:ok?(allowed?'Activity history enabled on this device.':'Activity history disabled and cleared.'):'Unable to update the activity preference in local storage. Please use your browser site-data settings.'});if(ok&&allowed)browserStore.track('page_view',this.pagePath());};
  clearBrowserData=()=>{const ok=browserStore.clearAll();this.setState(s=>({activity:'denied',privacyMessage:ok?'Saved enquiries, drafts and activity have been cleared on this device.':'Local storage could not be completely cleared. Use your browser site-data settings.',resetVersion:s.resetVersion+1}));};
  componentDidMount(){browserStore.prune();window.addEventListener('popstate',this.onPop);this.setTitle();browserStore.track('page_view',this.pagePath());}
  componentWillUnmount(){window.removeEventListener('popstate',this.onPop);}
  onPop=()=>{this.setState({location:window.location.pathname+window.location.search,menu:false},()=>{this.setTitle();browserStore.track('page_view',this.pagePath());});};
  setTitle=()=>{const p=window.location.pathname.replace(/\/$/,'')||'/';document.title='Saryu IT — '+(titleMap[p]||'Page not found');};
  go=(to)=>{if(this.state.location!==to){window.history.pushState({},'',to);this.setState({location:to,menu:false},()=>{this.setTitle();browserStore.track('page_view',this.pagePath());window.scrollTo(0,0);const main=document.getElementById('main');if(main) main.focus({preventScroll:true});});}else{this.setState({menu:false});window.scrollTo(0,0);}};
  render(){const path=this.state.location.split('?')[0].replace(/\/$/,'')||'/';const {go}=this;const pages={'/':Home,'/services':Services,'/products':Products,'/case-studies':CaseStudies,'/approach':Approach,'/about':About,'/contact':Contact};const Page=pages[path]||NotFound;return <React.Fragment><a className="skip-link" href="#main">Skip to content</a><style>{`@media(min-width:761px) and (max-width:950px){.nav-inner{gap:10px}.nav{gap:12px}.nav-link{font-size:12px;white-space:nowrap}.desktop-cta{padding-inline:12px}.brand{font-size:16px}}`}</style><header className="header"><div className="wrap nav-inner"><Link to="/" go={go} aria-label="Saryu IT home"><Brand/></Link><nav className={'nav '+(this.state.menu?'nav-open':'')} aria-label="Main navigation">{nav.map(([name,to])=><Link to={to} go={go} key={to} className={path===to?'nav-link active':'nav-link'} aria-current={path===to?'page':undefined}>{name}</Link>)}<Link to="/contact" go={go} className="btn btn-primary mobile-cta">Let's talk<Icon name="arrow" size={16}/></Link></nav><Link to="/contact" go={go} className="btn btn-primary desktop-cta">Let's talk<Icon name="arrow" size={16}/></Link><button type="button" className="menu-toggle" aria-label={this.state.menu?'Close navigation':'Open navigation'} aria-expanded={this.state.menu} onClick={()=>this.setState({menu:!this.state.menu})}><Icon name={this.state.menu?'close':'menu'}/></button></div></header><main id="main" tabIndex="-1"><Page key={this.state.location+'|'+this.state.resetVersion} go={go} contactEmail={this.props.contactEmail}/></main><Footer go={go}/><BrowserPrivacy activity={this.state.activity} onChoice={this.chooseActivity} onClear={this.clearBrowserData} message={this.state.privacyMessage}/></React.Fragment>}
}
