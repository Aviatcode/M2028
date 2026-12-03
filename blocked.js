'use strict';

const params = new URLSearchParams(location.search);
const reason = params.get('reason') === 'limit' ? 'limit' : 'block';
const domain = params.get('domain') || 'this site';

// Where a blocked site / used-up limit sends you when you have not chosen your own redirect pages. These are UPSC
// CSE syllabi, official pages and study resources; they rotate one after another so the destination stays useful.
const UPSC_POOL = [
  'https://www.insightsonindia.com/upsc-syllabus-and-exam-pattern-prelims-and-mains-ias/',
  'https://upsc.gov.in/',
  'https://www.drishtiias.com/upsc-exam',
  'https://vajiramandravi.com/upsc-syllabus/',
  'https://www.sanskritiias.com/upsc-syllabus',
  'https://byjus.com/free-ias-prep/upsc-syllabus/',
  'https://unacademy.com/content/upsc/upsc-prelims-syllabus/',
  'https://ncert.nic.in/textbook.php',
  'https://www.clearias.com/upsc-syllabus/',
  'https://www.insightsonindia.com/',
  'https://www.visionias.in/',
  'https://www.iasbaba.com/',
  'https://www.civilsdaily.com/',
  'https://www.shankariasacademy.com/',
  'https://www.studyiq.com/articles/upsc-syllabus/',
  'https://www.pw.live/upsc',
  'https://www.testbook.com/upsc-cse',
  'https://www.vajiramandravi.com/upsc-exam/'
];
const DEFAULTS = { block: UPSC_POOL[0], limit: UPSC_POOL[0] };
// Old releases saved these as if they were a user choice. Locks freeze redirects, so they can still be in storage.
// They are deliberately never used as a custom destination now.
const BUILTIN_REDIRECTS = new Set([
  UPSC_POOL[0],
  'https://upsc.gov.in/',
  'https://en.wikipedia.org/wiki/Special:Random',
  'https://theuselessweb.com'
]);

const emojiEl = document.getElementById('emoji');
const headEl = document.getElementById('headline');
const subEl = document.getElementById('subline');
const goBtn = document.getElementById('goNowBtn');

if (reason === 'limit') {
  emojiEl.textContent = '⏳';
  headEl.textContent = `Today's time on ${domain} is up`;
  subEl.textContent = 'Taking you to UPSC study material…';
} else {
  emojiEl.textContent = '🚫';
  headEl.textContent = `${domain} is blocked`;
  subEl.textContent = 'Taking you to UPSC study material…';
}

// Only http(s) destinations, and never one that is itself the blocked site (that would loop forever)
function safeTarget(raw, fallback) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return fallback;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const blocked = String(domain || '').toLowerCase().replace(/^www\./, '');
    if (blocked && (host === blocked || host.endsWith('.' + blocked))) return fallback;
    return u.href;
  } catch (e) {
    return fallback;
  }
}

function hostOf(raw) {
  try { return new URL(String(raw || '').trim()).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return ''; }
}
function domainMatches(a, b) { return !!a && !!b && (a === b || a.slice(-(b.length + 1)) === '.' + b); }
function isBuiltinRedirect(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (BUILTIN_REDIRECTS.has(u.href)) return true;
    const h = u.hostname.toLowerCase().replace(/^www\./, '');
    if (h === 'theuselessweb.com') return true;
    if (h === 'en.wikipedia.org' && /^\/wiki\/Special:Random(\/|$)/i.test(u.pathname)) return true;
  } catch (e) {}
  return false;
}

let went = false;
function go() {
  if (went) return;
  went = true;
  chrome.storage.local.get(['m2028_redirect_settings', 'm2028_blocklist', 'm2028_redirect_rr'], (res) => {
    const settings = (res && res.m2028_redirect_settings) || {};
    const blocklist = (res && res.m2028_blocklist) || [];
    const fallback = reason === 'limit' ? DEFAULTS.limit : DEFAULTS.block;
    let candidates = reason === 'limit'
      ? (settings.limitRedirectUrls && settings.limitRedirectUrls.length ? settings.limitRedirectUrls : (settings.limitRedirectUrl ? [settings.limitRedirectUrl] : []))
      : (settings.blockRedirectUrls && settings.blockRedirectUrls.length ? settings.blockRedirectUrls : (settings.blockRedirectUrl ? [settings.blockRedirectUrl] : []));
    // Built-in destinations are a pool, not a user choice. Older locks saved the old defaults verbatim; ignore those
    // too so existing installs start rotating instead of landing on the same page forever.
    candidates = candidates.filter((u) => !isBuiltinRedirect(u));
    // Last line of defense: never land on something that's currently blocked, however it got saved.
    candidates = candidates.filter((u) => {
      const h = hostOf(u);
      if (!h) return false;
      return !blocklist.some((b) => b.target && b.target.indexOf('category:') !== 0 && (domainMatches(h, b.target) || domainMatches(b.target, h)));
    });
    let usingPool = false;
    if (!candidates.length) {
      usingPool = true;
      // no custom destination: rotate through the UPSC CSE pool, skipping anything you have blocked
      candidates = UPSC_POOL.filter((u) => {
        const h = hostOf(u);
        return h && !blocklist.some((b) => b.target && b.target.indexOf('category:') !== 0 && (domainMatches(h, b.target) || domainMatches(b.target, h)));
      });
    }
    if (!candidates.length) { location.replace(safeTarget(null, fallback)); return; }
    const rrKey = usingPool ? 'pool' : (reason === 'limit' ? 'limit' : 'block');   // the pool rotates as one list, whatever the reason
    const rr = (res && res.m2028_redirect_rr) || {};
    const idx = (Number(rr[rrKey]) || 0) % candidates.length;
    chrome.storage.local.set({ m2028_redirect_rr: Object.assign({}, rr, { [rrKey]: idx + 1 }) });
    location.replace(safeTarget(candidates[idx], fallback));
  });
}

goBtn.addEventListener('click', (e) => {
  e.preventDefault();
  go();
});

// Auto-redirect as soon as the short progress bar finishes — just enough time to
// register what happened so it doesn't feel like a broken page, but effectively instant.
setTimeout(go, 1150);
