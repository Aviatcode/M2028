'use strict';

const params = new URLSearchParams(location.search);
const reason = params.get('reason') === 'limit' ? 'limit' : 'block';
const domain = params.get('domain') || 'this site';

// Where a blocked site / used-up limit sends you when you have not chosen your own redirect pages: UPSC syllabus and study
// pages alternating with Wikipedia articles on India (history, polity, geography, economy). They rotate one after another.
const UPSC_POOL = [
  'https://www.insightsonindia.com/upsc-syllabus-and-exam-pattern-prelims-and-mains-ias/',
  'https://en.wikipedia.org/wiki/History_of_India',
  'https://vajiramandravi.com/upsc-syllabus/',
  'https://en.wikipedia.org/wiki/Constitution_of_India',
  'https://www.sanskritiias.com/upsc-syllabus',
  'https://en.wikipedia.org/wiki/Geography_of_India',
  'https://byjus.com/ias/upsc-syllabus',
  'https://en.wikipedia.org/wiki/Indian_independence_movement',
  'https://unacademy.com/content/upsc/upsc-prelims-syllabus/',
  'https://en.wikipedia.org/wiki/Economy_of_India',
  'https://upsc.gov.in/',
  'https://en.wikipedia.org/wiki/Politics_of_India',
  'https://competition.careers360.com/articles/ias-syllabus-2024',
  'https://en.wikipedia.org/wiki/Parliament_of_India',
  'https://ncert.nic.in/textbook.php',
  'https://en.wikipedia.org/wiki/Fundamental_rights_in_India',
  'https://www.collegedekho.com/exam/upsc-civil-services/syllabus',
  'https://en.wikipedia.org/wiki/Indus_Valley_Civilisation',
  'https://www.insightsonindia.com/',
  'https://en.wikipedia.org/wiki/Maurya_Empire',
  'https://en.wikipedia.org/wiki/Mughal_Empire',
  'https://en.wikipedia.org/wiki/Climate_of_India',
  'https://en.wikipedia.org/wiki/Supreme_Court_of_India',
  'https://en.wikipedia.org/wiki/Reserve_Bank_of_India',
  'https://en.wikipedia.org/wiki/Partition_of_India',
  'https://en.wikipedia.org/wiki/Union_Public_Service_Commission',
  'https://en.wikipedia.org/wiki/Quit_India_Movement',
  'https://en.wikipedia.org/wiki/List_of_rivers_of_India',
  'https://en.wikipedia.org/wiki/Government_of_India',
  'https://en.wikipedia.org/wiki/Outline_of_India'
];
const DEFAULTS = { block: UPSC_POOL[0], limit: UPSC_POOL[0] };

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
    // Last line of defense: never land on something that's currently blocked, however it got saved.
    candidates = candidates.filter((u) => {
      const h = hostOf(u);
      if (!h) return false;
      return !blocklist.some((b) => b.target && b.target.indexOf('category:') !== 0 && (domainMatches(h, b.target) || domainMatches(b.target, h)));
    });
    let usingPool = false;
    if (!candidates.length) {
      usingPool = true;
      // nothing saved by you: rotate through the UPSC / Wikipedia-India pool (skipping anything you have blocked)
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
