// Optional, consent-based GA4 for the public Saryu IT website.
import { PAGES, SITE_URL, normalizedPath } from './seo.js';
export const MEASUREMENT_ID = 'G-9BY75X4TTD';
const KEY = 'saryu:analytics-consent:v1';
const HOST = new URL(SITE_URL).hostname;
const TAG_URL = 'https://www.googletagmanager.com/gtag/js?id=' + MEASUREMENT_ID;
export function createAnalytics(getWindow) {
  let initialized = false;
  let lastPath = null;
  let sessionChoice = null;
  const win = () => { try { return getWindow(); } catch { return null; } };
  const production = w => w?.location?.protocol === 'https:' && w.location.hostname === HOST;
  function preference() {
    if (sessionChoice) return sessionChoice;
    try {
      const value = win()?.localStorage?.getItem(KEY);
      return ['allowed','denied'].includes(value) ? value : 'unset';
    } catch { return 'unset'; }
  }
  function safePath(path) {
    const key = normalizedPath(path);
    return Object.hasOwn(PAGES, key) ? key : '/404';
  }
  function safeReferrer(value) {
    try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.origin + '/' : ''; }
    catch { return ''; }
  }
  function pageView(path) {
    const w = win();
    if (!production(w) || preference() !== 'allowed') return false;
    const key = safePath(path);
    const previous = lastPath ? SITE_URL + lastPath : safeReferrer(w.document.referrer);
    if (lastPath === key) return false;
    const page = { page_location: SITE_URL + key, page_title: PAGES[key]?.title || 'Page Not Found | Saryu IT', page_referrer: previous };
    try {
      w['ga-disable-' + MEASUREMENT_ID] = false;
      if (!initialized) {
        w.dataLayer = w.dataLayer || [];
        w.gtag = w.gtag || function(){ w.dataLayer.push(arguments); };
        w.gtag('js', new Date());
        w.gtag('config', MEASUREMENT_ID, {
          send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
          cookie_domain: 'none', cookie_expires: 15552000, ...page,
        });
        const script = w.document.createElement('script');
        script.id = 'saryu-ga4';
        script.async = true;
        script.src = TAG_URL;
        w.document.head.appendChild(script);
        initialized = true;
      }
      // Supply only canonical paths and fixed titles; never form contents or URL query parameters.
      w.gtag('set', page);
      w.gtag('event', 'page_view', { ...page, send_to: MEASUREMENT_ID });
      lastPath = key;
      return true;
    } catch { return false; }
  }
  function choose(allowed, path) {
    const w = win();
    sessionChoice = allowed ? 'allowed' : 'denied';
    try { w.localStorage.setItem(KEY, sessionChoice); } catch {}
    if (allowed) {
      if (production(w)) w['ga-disable-' + MEASUREMENT_ID] = false;
      pageView(path);
    } else {
      lastPath = null;
      if (w) {
        w['ga-disable-' + MEASUREMENT_ID] = true;
        // The tag uses host-only cookies. Remove this site's GA identifiers.
        try {
          for (const name of ['_ga', '_ga_' + MEASUREMENT_ID.slice(2)]) {
            w.document.cookie = name + '=; Max-Age=0; Path=/; Secure; SameSite=Lax';
          }
        } catch {}
      }
    }
    return sessionChoice;
  }
  return {preference, choose, pageView};
}
export const analytics = createAnalytics(() => typeof window === 'undefined' ? null : window);
