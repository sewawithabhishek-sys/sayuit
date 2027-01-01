// Versioned browser-only storage; no network requests or third-party identifiers.
export function createBrowserStore(getStorage, now = () => Date.now(), makeId = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`) {
  const KEY = 'saryu:local:v1';
  const TTL = 30 * 24 * 60 * 60 * 1000;
  const routes = new Set(['/','/services','/software-development-bokaro','/products','/approach','/about','/contact','/404']);
  const types = new Set(['page_view','enquiry_prepared','brief_copied','brief_downloaded','product_filter_changed','faq_opened']);
  const lengths = {name:120,email:254,company:180,service:100,budget:100,details:4000};
  const clean = fields => Object.fromEntries(Object.entries(lengths).map(([k,n]) => [k, typeof fields?.[k] === 'string' ? fields[k].slice(0,n) : '']));
  const fresh = () => ({schemaVersion:1, preferences:{rememberDraft:false,activity:'allowed'}, draft:null, enquiries:[], activity:[]});
  const recent = timestamp => Number.isFinite(timestamp) && timestamp >= now()-TTL && timestamp <= now()+60000;
  function read() {
    const out = fresh();
    try {
      const raw = JSON.parse(getStorage().getItem(KEY) || 'null');
      if (!raw || raw.schemaVersion !== 1) return out;
      out.preferences.rememberDraft = raw.preferences?.rememberDraft === true;
      out.preferences.activity = ['allowed','denied'].includes(raw.preferences?.activity) ? raw.preferences.activity : 'allowed';
      if (out.preferences.rememberDraft && recent(raw.draft?.updatedAt)) out.draft = {updatedAt:raw.draft.updatedAt,fields:clean(raw.draft.fields)};
      if (Array.isArray(raw.enquiries)) out.enquiries = raw.enquiries.filter(e=>e && typeof e.id==='string' && recent(e.createdAt)).slice(-20).map(e=>({id:e.id.slice(0,100),createdAt:e.createdAt,source:'website',deliveryStatus:'local_only',fields:clean(e.fields)}));
      if (out.preferences.activity === 'allowed' && Array.isArray(raw.activity)) out.activity = raw.activity.filter(e=>e && typeof e.id==='string' && recent(e.createdAt) && routes.has(e.page) && types.has(e.type)).slice(-150).map(e=>({id:e.id.slice(0,100),createdAt:e.createdAt,type:e.type,page:e.page}));
    } catch {}
    return out;
  }
  function write(data) { try { getStorage().setItem(KEY,JSON.stringify(data)); return true; } catch { return false; } }
  function prune() { try { return getStorage().getItem(KEY) === null || write(read()); } catch { return false; } }
  function setRememberDraft(enabled) { const data=read(); data.preferences.rememberDraft=enabled===true; if(!enabled) data.draft=null; return write(data); }
  function saveDraft(fields) { const data=read(); if(!data.preferences.rememberDraft) return false; const f=clean(fields); data.draft=Object.values(f).some(Boolean)?{updatedAt:now(),fields:f}:null; return write(data); }
  function clearDraft() { const data=read(); data.draft=null; return write(data); }
  function saveEnquiry(fields) {
    const data=read(), f=clean(fields);
    if (!f.name.trim() || !f.email.trim() || !f.service.trim() || !f.details.trim()) return {ok:false};
    const existing=data.enquiries.find(e=>JSON.stringify(e.fields)===JSON.stringify(f));
    if(existing) return {ok:true,id:existing.id,duplicate:true};
    const item={id:makeId(),createdAt:now(),source:'website',deliveryStatus:'local_only',fields:f};
    data.enquiries=[...data.enquiries,item].slice(-20);
    return write(data)?{ok:true,id:item.id,duplicate:false}:{ok:false};
  }
  function setActivityPreference(allowed) { const data=read(); data.preferences.activity=allowed===true?'allowed':'denied'; if(!allowed) data.activity=[]; return write(data); }
  function track(type,page) {
    const data=read();
    if(data.preferences.activity!=='allowed'||!types.has(type)||!routes.has(page)) return false;
    const last=data.activity.at(-1);
    if(type==='page_view' && last?.type===type && last.page===page && now()-last.createdAt<1500) return true;
    data.activity=[...data.activity,{id:makeId(),createdAt:now(),type,page}].slice(-150);
    return write(data);
  }
  function clearAll() { try { const storage=getStorage(); storage.removeItem(KEY); const data=fresh(); data.preferences.activity='denied'; return write(data); } catch { return false; } }
  return {read,prune,setRememberDraft,saveDraft,clearDraft,saveEnquiry,setActivityPreference,track,clearAll};
}

export const browserStore = createBrowserStore(() => window.localStorage);
