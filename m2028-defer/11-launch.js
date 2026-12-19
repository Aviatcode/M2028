
/* =====================================================================
   M2028 · Launch & Celebration module
   - rocket-style countdown widget (T-10 … T-2, then a live clock on the last day)
   - full-screen rocket launch at 00:00
   - full-screen milestone parties (dancers, fireworks, music) that scale 20s → 5min
   Everything lives inside this one IIFE; globals exposed: m2028CdHTML, m2028Show
   ===================================================================== */
(function () {
  'use strict';
  var DAY = 864e5, PI = Math.PI, TAU = PI * 2, rnd = Math.random;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function sstep(a, b, v) { var t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function pick(a) { return a[(rnd() * a.length) | 0]; }
  function hex2rgb(h) { h = String(h).replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); var n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function rgba(h, a) { var c = hex2rgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } return null; }

  /* ===================================================================
     CONFIG  —  edit these two tables to change songs / show lengths
     =================================================================== */
  /* Songs, smallest → biggest milestone. `q` is what we search for; `t`/`a` are used to
     verify the search hit really is that track. `bpm` is the dance tempo (approximate).
     To use your own audio instead, drop a file at  songs/<id>.mp3  next to index.html
     (it is tried first, e.g. songs/tiger.mp3). */
  var SONGS = [
    { id: 'uptown', q: 'Uptown Funk Mark Ronson Bruno Mars', t: 'uptown funk', a: 'ronson', bpm: 115 },
    { id: 'kuduro', q: 'Danza Kuduro Don Omar Lucenzo', t: 'danza kuduro', a: 'don omar', bpm: 130 },
    { id: 'dragostea', q: 'Dragostea Din Tei O-Zone', t: 'dragostea din tei', a: 'zone', bpm: 128 },
    { id: 'jerusalema', q: 'Jerusalema Master KG Nomcebo Zikode', t: 'jerusalema', a: 'master kg', bpm: 124 },
    { id: 'aiseeu', q: 'Ai Se Eu Te Pego Michel Telo', t: 'ai se eu te pego', a: 'michel', bpm: 130 },
    { id: 'happy', q: 'Happy Pharrell Williams', t: 'happy', a: 'pharrell', bpm: 80 },
    { id: 'getlucky', q: 'Get Lucky Daft Punk Pharrell', t: 'get lucky', a: 'daft', bpm: 116 },
    { id: 'despacito', q: 'Despacito Luis Fonsi Daddy Yankee', t: 'despacito', a: 'fonsi', bpm: 89 },
    { id: 'alorsondanse', q: 'Alors on danse Stromae', t: 'alors on danse', a: 'stromae', bpm: 119 },
    { id: 'gangnam', q: 'Gangnam Style PSY', t: 'gangnam style', a: 'psy', bpm: 132 },
    { id: 'nwantiti', q: 'Love Nwantiti CKay', t: 'love nwantiti', a: 'ckay', bpm: 105 },
    { id: 'zorba', q: 'Zorbas Dance Mikis Theodorakis', t: 'zorba', a: 'theodorakis', bpm: 120 },
    { id: 'badtameez', q: 'Badtameez Dil Yeh Jawaani Hai Deewani Benny Dayal', t: 'badtameez dil', a: 'benny', bpm: 100 },
    { id: 'fantastic', q: 'Fantastic Baby BIGBANG', t: 'fantastic baby', a: 'bang', bpm: 128 },
    { id: 'jagga', q: 'Jagga Jiteya Daler Mehndi', t: 'jagga', a: 'daler', bpm: 108 }
  ];
  /* One row per streak milestone (by day count).
     dur = seconds, dancers = people on the floor, fw = fireworks per second,
     big = firework size multiplier, song = index into SONGS */
  var SHOW = {
    1:    { dur: 20,  dancers: 2,  fw: 0.9, big: 0.62, song: 0 },
    7:    { dur: 30,  dancers: 3,  fw: 1.4, big: 0.78, song: 1 },
    15:   { dur: 40,  dancers: 4,  fw: 1.8, big: 0.88, song: 2 },
    30:   { dur: 50,  dancers: 5,  fw: 2.2, big: 0.98, song: 3 },
    50:   { dur: 65,  dancers: 6,  fw: 2.6, big: 1.06, song: 4 },
    100:  { dur: 80,  dancers: 6,  fw: 3.0, big: 1.14, song: 5 },
    150:  { dur: 100, dancers: 7,  fw: 3.4, big: 1.22, song: 6 },
    200:  { dur: 120, dancers: 8,  fw: 3.8, big: 1.30, song: 7 },
    250:  { dur: 140, dancers: 8,  fw: 4.2, big: 1.38, song: 8 },
    365:  { dur: 165, dancers: 9,  fw: 4.6, big: 1.46, song: 9 },
    730:  { dur: 195, dancers: 9,  fw: 5.0, big: 1.54, song: 10 },
    913:  { dur: 225, dancers: 10, fw: 5.4, big: 1.62, song: 11 },
    1095: { dur: 255, dancers: 10, fw: 5.8, big: 1.70, song: 12 },
    1460: { dur: 280, dancers: 11, fw: 6.2, big: 1.78, song: 13 },
    1825: { dur: 300, dancers: 12, fw: 7.0, big: 1.90, song: 14 }
  };
  var PALETTE_FALLBACK = ['#ffd166', '#ff5e78'];

  /* ===================================================================
     AUDIO
     =================================================================== */
  var AC = null, noiseBuffer = null, mediaEl = null, mediaPrimed = false, audioBusy = false;
  var SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=';
  function actx() {
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } }
    return AC;
  }
  function ready() { var c = actx(); return c && c.state === 'running' ? c : null; }
  function getNoise(c) {
    if (noiseBuffer && noiseBuffer.sampleRate === c.sampleRate) return noiseBuffer;
    var len = c.sampleRate * 2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0), last = 0;
    for (var i = 0; i < len; i++) { var w = rnd() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; } /* brown-ish noise */
    return (noiseBuffer = b);
  }
  function getWhite(c) {
    var len = c.sampleRate, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = rnd() * 2 - 1;
    return b;
  }
  var whiteBuf = null;
  var _unlockScheduled = false, _unlockDone = false;
  function unlockAudio() {
    if (_unlockDone || _unlockScheduled) return;
    _unlockScheduled = true;
    setTimeout(function () {
      _unlockScheduled = false;
      if (!mediaPrimed && !audioBusy) { /* teach the browser this <audio> element may play, so later calls need no tap */
        mediaPrimed = true;
        try {
          mediaEl = mediaEl || new Audio(); mediaEl.setAttribute('playsinline', ''); mediaEl.src = SILENT; mediaEl.volume = 0;
          var p = mediaEl.play(); if (p && p.then) p.then(function () { if (mediaEl.getAttribute('src') === SILENT) { mediaEl.pause(); try { mediaEl.removeAttribute('src'); mediaEl.load(); } catch (e) { } } }).catch(function () { mediaPrimed = false; });
        } catch (e) { mediaPrimed = false; }
      }
      if (mediaPrimed) {
        _unlockDone = true;
        ['pointerdown', 'touchend', 'keydown', 'click'].forEach(function (ev) { document.removeEventListener(ev, unlockAudio, true); });
      }
    }, 260);
  }
  ['pointerdown', 'touchend', 'keydown', 'click'].forEach(function (ev) { document.addEventListener(ev, unlockAudio, { capture: true, passive: true }); });

  /* ---- sound effects: REMOVED (celebrations play only the iTunes preview song) ---- */
  var Sfx = {
    rocket: function () { return { fade: function () { }, stop: function () { } }; },
    lastBoom: 0,
    boom: function () { }
  };

  /* ---- built-in backing track: REMOVED (silence if no song can be loaded) ---- */
  var Synth = { start: function () { return null; } };

  /* ---- song lookup: your own file → iTunes 30-second preview (the catchy part) → built-in beat ---- */
  function normTxt(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function jsonp(url, ms) {
    return new Promise(function (res, rej) {
      var cb = '__m2028jp' + (Math.random() * 1e9 | 0), s = document.createElement('script'), to = setTimeout(function () { done(); rej(new Error('timeout')); }, ms || 5000);
      function done() { clearTimeout(to); delete window[cb]; if (s.parentNode) s.parentNode.removeChild(s); }
      window[cb] = function (d) { done(); res(d); }; s.onerror = function () { done(); rej(new Error('jsonp')); };
      s.src = url + '&callback=' + cb; document.head.appendChild(s);
    });
  }
  var lastNote = '';
  function itunesSearch(song, country, q) {
    var url = 'https://itunes.apple.com/search?media=music&entity=song&limit=12&country=' + country + '&term=' + encodeURIComponent(q);
    var viaFetch = function () {
      var ctl = window.AbortController ? new AbortController() : null, to = setTimeout(function () { ctl && ctl.abort(); }, 6000);
      return fetch(url, ctl ? { signal: ctl.signal } : undefined).then(function (r) { clearTimeout(to); if (!r.ok) throw new Error('http'); return r.json(); });
    };
    return viaFetch().catch(function () { return jsonp(url, 6000); }).then(function (j) { return { ok: true, url: pickTrack(j && j.results || [], song) }; }, function () { return { ok: false, url: null }; });
  }
  function pickTrack(list, song) {
    var best = null, bs = 0;
    list.forEach(function (r) {
      if (!r.previewUrl) return;
      var name = normTxt(r.trackName), art = normTxt(r.artistName + ' ' + (r.collectionArtistName || '')), sc = 0, tm = name.indexOf(song.t) > -1;
      if (!tm) return;                                   /* the title must match, so we never play a different song by the same artist */
      sc += 3; if (art.indexOf(song.a) > -1) sc += 3;
      if (/karaoke|tribute|made famous|originally performed|cover|instrumental version|workout|lullaby|8.?bit|ringtone/.test(name + ' ' + normTxt(r.collectionName))) sc -= 4;
      if (/remix|live|acoustic|radio edit/.test(name) && !/remix|live|acoustic/.test(normTxt(song.q))) sc -= 1;
      if (sc > bs) { bs = sc; best = r; }
    });
    return bs >= 3 && best ? best.previewUrl : null;
  }
  function resolveSong(song) {
    var cache = store('m2028_songs') || {}, hit = cache[song.id];
    if (hit && hit.url && Date.now() - hit.ts < 10 * DAY) return Promise.resolve(hit.url);
    var tries = [['US', song.q], ['IN', song.q], ['GB', song.q], ['US', song.t + ' ' + song.a]], reached = false;
    return Promise.all(tries.map(function (t) { return itunesSearch(song, t[0], t[1]); })).then(function (rs) {
      var u = null; rs.forEach(function (r) { if (r.ok) reached = true; if (!u && r.url) u = r.url; }); return u;
    }).then(function (u) {
      if (u) { cache = store('m2028_songs') || {}; cache[song.id] = { url: u, ts: Date.now() }; store('m2028_songs', cache); lastNote = ''; }
      else lastNote = reached ? 'iTunes had no usable preview for this title' : 'could not reach iTunes (offline or blocked)';
      return u;
    });
  }
  function tryUrl(url) {
    return new Promise(function (res, rej) {
      var el = mediaEl = mediaEl || new Audio(), fin = false, to;
      function ok() { if (fin) return; fin = true; clean(); res(); }
      function bad() { if (fin) return; fin = true; clean(); rej(new Error('audio')); }
      function clean() { clearTimeout(to); el.removeEventListener('playing', ok); el.removeEventListener('error', bad); }
      el.addEventListener('playing', ok); el.addEventListener('error', bad); to = setTimeout(bad, 7000);
      el.loop = true; el.volume = 0; el.src = url;
      var p; try { p = el.play(); } catch (e) { bad(); return; } if (p && p.catch) p.catch(bad);
    });
  }
  function localExists(u) {
    return new Promise(function (res) {
      var done = false, to = setTimeout(function () { if (!done) { done = true; res(false); } }, 1500);
      try { fetch(u, { method: 'HEAD' }).then(function (r) { if (done) return; done = true; clearTimeout(to); res(!!r.ok); }, function () { if (done) return; done = true; clearTimeout(to); res(false); }); }
      catch (e) { done = true; clearTimeout(to); res(false); }
    });
  }
  var Music = {
    cur: null,
    /* Milestone song: your own songs/<id>.mp3 first, else the iTunes preview. Uses its own <audio>
       element, so it never touches the Susurrus player. */
    play: function (song, tier) {
      try { if (Music.cur) Music.cur.stop(); } catch (e) { }
      var h = { vol: 0, alive: true, mode: 'none', synth: null, src: '', why: 'looking for the song' };
      Music.cur = h;
      var peak = clamp(0.55 + 0.03 * (tier || 1), 0.55, 0.95);
      h.setVol = function (v) {
        h.vol = v;
        if (h.alive && h.mode === 'media' && mediaEl) { try { mediaEl.volume = clamp(v * peak, 0, 1); } catch (e) { } }
      };
      h.stop = function () {
        h.alive = false; audioBusy = false;
        if (Music.cur === h) Music.cur = null;
        try { if (mediaEl) { mediaEl.pause(); mediaEl.volume = 0; } } catch (e) { }
      };
      audioBusy = true;
      var local = 'songs/' + song.id + '.mp3';
      function attempt(url, label) {
        if (!url || !h.alive) return Promise.reject(new Error('stopped'));
        return tryUrl(url).then(function () {
          if (!h.alive) { try { mediaEl.pause(); } catch (e) { } return; }
          h.mode = 'media'; h.src = url; h.why = label; h.setVol(h.vol);
        });
      }
      localExists(local).then(function (ok) {
        return ok ? attempt(local, 'your own file').catch(function () { return resolveSong(song).then(function (u) { return attempt(u, 'iTunes preview'); }); })
                  : resolveSong(song).then(function (u) { return attempt(u, 'iTunes preview'); });
      }).catch(function () { if (h.alive) h.why = lastNote || 'no song could be loaded'; });
      return h;
    }
  };

  /* ===================================================================
     MOVIE DANCE CLIPS  — Hollywood dance scenes via the GIPHY search API.
     Paste a free key from developers.giphy.com into GIPHY_KEY (or run
     localStorage.m2028_giphy_key = 'KEY' once). Without a key / network the
     animated canvas dancers simply carry on alone.
     GIPHY terms: show "Powered by GIPHY", call the API from the client, don't reorder results.
     =================================================================== */
  var GIPHY_KEY = 'nX4FAe0nEoCesZZQpvSWdxiae1qjH9d2';
  var CLIP_QUERIES = {
    1:    ['Pulp Fiction dance', 'Dirty Dancing dance scene'],
    7:    ['Footloose dance scene', 'Grease dance scene'],
    15:   ['Saturday Night Fever dance', 'Napoleon Dynamite dance'],
    30:   ['The Mask dance scene', 'Step Up dance scene'],
    50:   ['Zoolander dance', 'Happy Feet dance movie'],
    100:  ['La La Land dance scene', 'Singin in the Rain dance'],
    150:  ['Mamma Mia dance scene', 'Hairspray movie dance'],
    200:  ['Coming to America dance', 'Blues Brothers dance'],
    250:  ['Flashdance dance scene', 'Billy Elliot dance'],
    365:  ['Black Panther celebration dance', 'Hitch dance scene'],
    730:  ['Pitch Perfect dance', 'Magic Mike dance scene'],
    913:  ['Moulin Rouge dance scene', 'West Side Story dance'],
    1095: ['The Greatest Showman dance', 'Chicago movie dance'],
    1460: ['Footloose dance', 'Dirty Dancing finale lift'],
    1825: ['Uri: The Surgical Strike::Uri The Surgical Strike scene', "Uri \u00B7 How's the Josh?::Uri The Surgical Strike How's the Josh", 'Uri \u00B7 Vicky Kaushal::Uri The Surgical Strike Vicky Kaushal', 'Uri \u00B7 The Surgical Strike::Uri The Surgical Strike action']
  };

  /* Every milestone gets Leonardo DiCaprio (the Gatsby toast + his dance scenes), then a rotating mix of Bollywood
     dance scenes, famous dances from around the world and famous celebration scenes. Entries are 'Caption::search terms'. */
  var CLIP_LEO = [
    'Leonardo DiCaprio \u00B7 Gatsby toast::Leonardo DiCaprio Great Gatsby cheers toast',
    'Leonardo DiCaprio \u00B7 Wolf of Wall Street dance::Leonardo DiCaprio Wolf of Wall Street dance',
    'Leonardo DiCaprio \u00B7 dancing::Leonardo DiCaprio dancing'
  ];
  var CLIP_BOLLY = [
    'Chaiyya Chaiyya \u00B7 Shah Rukh Khan::Chaiyya Chaiyya Shah Rukh Khan dance',
    'Kala Chashma \u00B7 Katrina Kaif::Kala Chashma dance Katrina Kaif',
    'Jai Ho \u00B7 Slumdog Millionaire::Slumdog Millionaire Jai Ho dance',
    'Naatu Naatu \u00B7 RRR::Naatu Naatu RRR dance',
    'Badtameez Dil \u00B7 Ranbir Kapoor::Badtameez Dil Ranbir Kapoor dance',
    'Lungi Dance \u00B7 Chennai Express::Lungi Dance Shah Rukh Khan',
    'Balam Pichkari \u00B7 Holi::Balam Pichkari Yeh Jawaani Hai Deewani',
    'Dola Re Dola \u00B7 Devdas::Dola Re Dola Devdas Madhuri Dixit',
    'Ghoomar \u00B7 Padmaavat::Ghoomar Padmaavat Deepika Padukone',
    'Malhari \u00B7 Bajirao Mastani::Malhari Ranveer Singh dance',
    'Dhoom Machale \u00B7 Dhoom::Dhoom Machale Bollywood dance',
    'Senorita \u00B7 Zindagi Na Milegi Dobara::Zindagi Na Milegi Dobara Senorita dance',
    'Om Shanti Om \u00B7 Shah Rukh Khan::Om Shanti Om dance Shah Rukh Khan',
    'Tujhe Dekha Toh \u00B7 DDLJ::DDLJ Shah Rukh Khan Kajol dance',
    'Chammak Challo \u00B7 Ra.One::Chammak Challo Bollywood dance'
  ];
  var CLIP_WORLD = [
    'Gangnam Style \u00B7 South Korea::Gangnam Style Psy dance',
    'Macarena \u00B7 Spain::Macarena dance',
    'Zorba the Greek \u00B7 Greece::Zorba the Greek dance',
    'Scent of a Woman \u00B7 Argentine tango::Scent of a Woman tango scene',
    'Samba \u00B7 Rio Carnival::Rio carnival samba dance',
    'Flamenco \u00B7 Spain::Flamenco dance',
    'Haka \u00B7 New Zealand::Haka dance',
    'Riverdance \u00B7 Ireland::Riverdance',
    'Coco \u00B7 Mexico::Coco Mexican celebration',
    'Encanto \u00B7 Colombia::Encanto celebration dance',
    'Moana \u00B7 Polynesia::Moana celebration dance',
    'Hakuna Matata \u00B7 The Lion King::Lion King Hakuna Matata dance',
    'Thriller \u00B7 Michael Jackson::Michael Jackson Thriller dance',
    'Carlton Dance \u00B7 Fresh Prince::Carlton dance Fresh Prince',
    'Afrobeats \u00B7 Nigeria::Afrobeats dance'
  ];
  var CLIP_CELEB = [
    'Wolf of Wall Street \u00B7 office celebration::The Wolf of Wall Street office celebration',
    'Rocky \u00B7 victory::Rocky Balboa victory celebration',
    'Titanic \u00B7 King of the world::Titanic king of the world Leonardo DiCaprio',
    'Lagaan \u00B7 victory::Lagaan celebration',
    'Chak De India \u00B7 celebration::Chak De India celebration',
    '3 Idiots \u00B7 All Is Well::3 Idiots All Is Well celebration',
    'Dangal \u00B7 victory::Dangal celebration',
    'Rudy \u00B7 carried off::Rudy carried off celebration',
    'Dead Poets Society \u00B7 O Captain::Dead Poets Society O Captain',
    'The Breakfast Club \u00B7 fist pump::Breakfast Club fist pump',
    'Ferris Bueller \u00B7 parade::Ferris Bueller Twist and Shout parade',
    'Cool Runnings \u00B7 celebration::Cool Runnings celebration',
    'Avengers \u00B7 assemble::Avengers celebration',
    'Home Alone \u00B7 celebration::Home Alone celebration',
    'The Hangover \u00B7 celebration::The Hangover celebration'
  ];
  /* order matters: clips rotate in this order, so even the shortest milestone gets DiCaprio, Bollywood and more */
  function clipPlan(days) {
    var keys = Object.keys(CLIP_QUERIES).map(Number).sort(function (a, b) { return a - b; }), i = Math.max(0, keys.indexOf(days));
    if (days === 1825) return CLIP_QUERIES[1825];                      /* 5-year show: Uri: The Surgical Strike scenes only */
    var base = CLIP_QUERIES[days] || CLIP_QUERIES[1];
    return [CLIP_LEO[0], CLIP_BOLLY[i % CLIP_BOLLY.length], CLIP_LEO[1], CLIP_CELEB[i % CLIP_CELEB.length], CLIP_WORLD[i % CLIP_WORLD.length], CLIP_LEO[2]].concat(base);
  }
  var Clips = {
    note: '',
    key: function () { var k = ''; try { k = localStorage.getItem('m2028_giphy_key') || ''; } catch (e) { } return (k || GIPHY_KEY || '').trim(); },
    fetchOne: function (q, key) {
      var ck = 'm2028_clip_' + q.toLowerCase().replace(/[^a-z0-9]+/g, '_'), hit = store(ck);
      if (hit && hit.items && hit.items.length && Date.now() - hit.ts < 7 * DAY) return Promise.resolve(hit.items);
      var url = 'https://api.giphy.com/v1/gifs/search?api_key=' + encodeURIComponent(key) + '&q=' + encodeURIComponent(q) + '&limit=12&offset=' + ((rnd() * 12) | 0) + '&rating=pg-13&lang=en';
      var ctl = window.AbortController ? new AbortController() : null, to = setTimeout(function () { ctl && ctl.abort(); }, 7000);
      return fetch(url, ctl ? { signal: ctl.signal } : undefined).then(function (r) { clearTimeout(to); if (!r.ok) throw new Error('http ' + r.status); return r.json(); }).then(function (j) {
        var items = (j && j.data || []).map(function (g) {
          var im = g.images || {}, r = im.fixed_width || im.downsized || im.original;
          return r && r.url ? { u: r.url, t: g.title || '' } : null;
        }).filter(Boolean);
        if (items.length) store(ck, { ts: Date.now(), items: items });
        return items;
      }).catch(function (e) { clearTimeout(to); throw e; });
    },
    play: function (days, host) {
      var key = Clips.key(), h = { alive: true, el: null, tm: 0 };
      h.stop = function () { h.alive = false; clearInterval(h.tm); if (h.el && h.el.parentNode) h.el.parentNode.removeChild(h.el); };
      if (!key) { Clips.note = 'no GIPHY key – movie clips off'; return h; }
      var qs = clipPlan(days);
      Clips.note = 'loading movie clips…';
      Promise.all(qs.map(function (q) { var pr = String(q).split('::'), label = pr[0], term = pr[pr.length - 1]; return Clips.fetchOne(term, key).then(function (it) { return it.map(function (x) { x.q = label; return x; }); }, function () { return []; }); })).then(function (lists) {
        if (!h.alive) return;
        var items = []; for (var i = 0; i < 12; i++) lists.forEach(function (l) { if (l[i]) items.push(l[i]); });
        if (!items.length) { Clips.note = 'no movie clips available'; return; }
        var el = h.el = document.createElement('div'); el.className = 'm2028-clip';
        el.innerHTML = '<div class="f"><img alt="" decoding="async"><div class="cap"></div></div><div class="pw">Powered by GIPHY</div>';
        host.appendChild(el);
        var img = el.querySelector('img'), cap = el.querySelector('.cap'), idx = 0, fails = 0;
        function show() {
          if (!h.alive) return; var it = items[idx % items.length]; idx++;
          var pre = new Image(); pre.onload = function () { if (!h.alive) return; img.src = it.u; cap.textContent = '🎬 ' + it.q.replace(/ (dance|scene|dance scene)$/i, ''); el.classList.add('on'); Clips.note = '🎬 movie clip: ' + it.q; };
          pre.onerror = function () { if (++fails > 6 && h.alive) { Clips.note = 'movie clips failed to load'; el.classList.remove('on'); } };
          pre.src = it.u;
        }
        show(); h.tm = setInterval(show, 6500);
      }).catch(function () { Clips.note = 'movie clips unavailable'; });
      return h;
    }
  };

  /* ===================================================================
     STAGE  — one full-screen canvas that sits over (and hides) the whole app
     =================================================================== */
  var stage = null, queue = [], wakeLock = null;
  function runStage(scene, opts) {
    if (stage) { queue.push([scene, opts]); return; }
    opts = opts || {};
    var root = document.createElement('div'); root.id = 'm2028Stage'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', opts.aria || 'Celebration');
    var cv = document.createElement('canvas'); root.appendChild(cv);
    if (scene.banner) { var b = scene.banner(); if (b) root.appendChild(b); }
    if (opts.shock) { var fl = document.createElement('div'); fl.className = 'm2028-flash'; root.appendChild(fl); root.classList.add('m2028-shock'); }
    document.documentElement.appendChild(root); document.documentElement.classList.add('m2028-staged');
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; }).catch(function () { }); } catch (e) { }
    var c = cv.getContext('2d'), W = 0, H = 0, dpr = 1, raf = 0, last = 0, t = 0, started = false, ended = false;
    var st = stage = { root: root };
    /* the show cannot be closed: swallow every key, tap, context-menu and back-swipe until it ends on its own */
    function eat(e) { e.preventDefault(); e.stopPropagation(); }
    var keyEat = function (e) { eat(e); };
    document.addEventListener('keydown', keyEat, true); document.addEventListener('keyup', keyEat, true); document.addEventListener('keypress', keyEat, true);
    root.addEventListener('contextmenu', eat); root.addEventListener('dblclick', eat);
    root.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
    /* safety net so a broken frame loop can never trap the screen: counts only time the tab is actually visible */
    var seen = 0, wd = setInterval(function () { if (document.visibilityState === 'visible') seen++; if (seen > (scene.dur || 20) / (window.__m2028Speed || 1) + 25) end(false); }, 1000);
    function size() {
      var vv = window.visualViewport; W = Math.max(1, Math.round(window.innerWidth || (vv && vv.width) || 360)); H = Math.max(1, Math.round(window.innerHeight || (vv && vv.height) || 640));
      dpr = Math.min(window.devicePixelRatio || 1, 2); while (W * H * dpr * dpr > 2.6e6 && dpr > 0.75) dpr -= 0.25;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      scene.resize(W, H);
    }
    size(); window.addEventListener('resize', size); window.addEventListener('orientationchange', size);
    function frame(now) {
      if (ended) return;
      raf = requestAnimationFrame(frame);
      var dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016; last = now;
      if (!started) { started = true; try { scene.start(); } catch (e) { console.warn(e); } }
      dt *= (window.__m2028Speed || 1); t += dt;
      try { scene.update(dt); scene.draw(c); } catch (e) { console.warn('m2028 scene error', e); }
      var a = scene.overlayAlpha(); if (a > 0.003) { c.fillStyle = 'rgba(0,0,0,' + a + ')'; c.fillRect(0, 0, W, H); }
      if (scene.finished()) end(false);
    }
    function end(skipped) {
      if (ended) return; ended = true; cancelAnimationFrame(raf);
      window.removeEventListener('resize', size); window.removeEventListener('orientationchange', size);
      clearInterval(wd); document.removeEventListener('keydown', keyEat, true); document.removeEventListener('keyup', keyEat, true); document.removeEventListener('keypress', keyEat, true);
      try { scene.stop(); } catch (e) { }
      try { if (wakeLock) wakeLock.release(); } catch (e) { } wakeLock = null;
      if (root.parentNode) root.parentNode.removeChild(root);
      document.documentElement.classList.remove('m2028-staged');
      stage = null;
      try { opts.onEnd && opts.onEnd(skipped); } catch (e) { console.warn(e); }
      if (queue.length) { var q = queue.shift(); setTimeout(function () { runStage(q[0], q[1]); }, 250); }
    }
    raf = requestAnimationFrame(frame);
    return st;
  }

  /* ===================================================================
     ROCKET LAUNCH SCENE  (ignition → hold-down → liftoff → exits through the top)
     =================================================================== */
  function makeSprite(size, stops) {
    var cv = document.createElement('canvas'); cv.width = cv.height = size; var g = cv.getContext('2d');
    var gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(function (s) { gr.addColorStop(s[0], s[1]); });
    g.fillStyle = gr; g.fillRect(0, 0, size, size); return cv;
  }
  function RocketScene(info) {
    var titles = (info && info.titles) || [], T_MSG = 10.6;
    var W = 0, H = 0, u = 1, gY = 0, pX = 0, Rh = 200, bg = null, stars = [], parts = [], t = 0, snd = null, started = false;
    var T_IGN = 1.0, T_REL = 4.4, END = 15.4 + (titles.length ? 1.6 : 0), endAt = END, prevNozzleY = null, nozzleY = 0, alt = 0, thr = 0, shake = 0;
    var smokeSpr = makeSprite(64, [[0, 'rgba(255,255,255,0.95)'], [0.45, 'rgba(235,238,245,0.55)'], [1, 'rgba(220,224,235,0)']]);
    var fireSpr = makeSprite(64, [[0, 'rgba(255,245,200,1)'], [0.3, 'rgba(255,170,50,0.85)'], [0.7, 'rgba(255,80,10,0.25)'], [1, 'rgba(255,60,0,0)']]);
    var glowSpr = makeSprite(128, [[0, 'rgba(255,200,120,0.9)'], [0.35, 'rgba(255,120,40,0.35)'], [1, 'rgba(255,80,20,0)']]);

    function buildBg() {
      bg = document.createElement('canvas'); bg.width = W; bg.height = H; var g = bg.getContext('2d');
      var sky = g.createLinearGradient(0, 0, 0, gY); sky.addColorStop(0, '#02030a'); sky.addColorStop(0.55, '#0a1230'); sky.addColorStop(0.9, '#1f2a55'); sky.addColorStop(1, '#3a3f6b');
      g.fillStyle = sky; g.fillRect(0, 0, W, H);
      /* distant hills */
      function hills(base, amp, col, seed) {
        g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
        for (var x = 0; x <= W + 8; x += 8) g.lineTo(x, base - amp * (0.5 + 0.5 * Math.sin(x * 0.006 + seed) * Math.cos(x * 0.013 + seed * 2.1)) - amp * 0.3 * Math.sin(x * 0.031 + seed * 3));
        g.lineTo(W, H); g.closePath(); g.fill();
      }
      hills(gY - 4 * u, 70 * u, '#101733', 1.3); hills(gY + 2 * u, 40 * u, '#080c1c', 4.1);
      /* ground */
      var gr = g.createLinearGradient(0, gY, 0, H); gr.addColorStop(0, '#0c0f1a'); gr.addColorStop(1, '#030409');
      g.fillStyle = gr; g.fillRect(0, gY, W, H - gY);
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(0, gY, W, 1.5);
      /* launch pad */
      var padW = Rh * 1.05, padH = Rh * 0.075;
      g.fillStyle = '#2a2f3d'; g.fillRect(pX - padW / 2, gY - padH, padW, padH + 4 * u);
      g.fillStyle = '#3a4152'; g.fillRect(pX - padW / 2, gY - padH, padW, 3 * u);
      g.fillStyle = '#05060b'; g.fillRect(pX - padW * 0.16, gY - padH, padW * 0.32, padH); /* flame trench */
      g.fillStyle = '#1c2030'; g.fillRect(pX - Rh * 0.2, gY - padH - Rh * 0.05, Rh * 0.4, Rh * 0.05); /* hold-down stand */
      /* service tower (lattice) on the left */
      var tx = pX - Rh * 0.46, th = Rh * 1.08, tw = Rh * 0.1;
      g.strokeStyle = '#3d4560'; g.lineWidth = Math.max(1.5, 2 * u);
      g.beginPath(); g.moveTo(tx, gY - padH); g.lineTo(tx, gY - th); g.moveTo(tx + tw, gY - padH); g.lineTo(tx + tw, gY - th); g.stroke();
      g.lineWidth = Math.max(1, 1.2 * u); g.beginPath();
      var seg = th / 16; for (var i = 0; i < 16; i++) { var y0 = gY - padH - i * seg, y1 = y0 - seg; g.moveTo(tx, y0); g.lineTo(tx + tw, y1); g.moveTo(tx + tw, y0); g.lineTo(tx, y1); g.moveTo(tx, y1); g.lineTo(tx + tw, y1); }
      g.stroke();
      /* flood lights */
      var fl = g.createLinearGradient(0, gY, 0, gY - Rh * 1.3);
      [[-1, 0.9], [1, 0.9]].forEach(function (d) {
        var fx = pX + d[0] * Rh * 0.95; fl.addColorStop(0, 'rgba(255,245,210,0.16)'); fl.addColorStop(1, 'rgba(255,245,210,0)');
        g.fillStyle = fl; g.beginPath(); g.moveTo(fx - 3 * u, gY); g.lineTo(fx + 3 * u, gY); g.lineTo(pX + d[0] * Rh * 0.08, gY - Rh * 1.25); g.lineTo(pX - d[0] * Rh * 0.02, gY - Rh * 1.25); g.closePath(); g.fill();
        g.fillStyle = '#fff6d6'; g.fillRect(fx - 3 * u, gY - 8 * u, 6 * u, 4 * u); g.fillStyle = '#20263a'; g.fillRect(fx - 1 * u, gY - 4 * u, 2 * u, 4 * u);
      });
    }
    function spawn(p) { parts.push(p); if (parts.length > 1500) parts.splice(0, parts.length - 1500); }
    function puff(x, y, o) {
      spawn({ x: x, y: y, vx: o.vx, vy: o.vy, life: o.life, max: o.life, s0: o.s0, s1: o.s1, a: o.a, heat: o.heat || 0, fg: !!o.fg, drag: o.drag == null ? 0.55 : o.drag, rise: o.rise || 0, kind: 'smoke' });
    }

    var scene = {
      dur: END,
      resize: function (w, h) {
        W = w; H = h; u = clamp(Math.min(W, H * 0.62) / 360, 0.55, 2.2); gY = Math.round(H * 0.86); pX = Math.round(W / 2); Rh = clamp(H * 0.34, 140, 380);
        buildBg(); stars = []; var n = Math.round(W * H / 4200);
        for (var i = 0; i < n; i++) stars.push({ x: rnd() * W, y: rnd() * gY * 0.92, r: rnd() * 1.3 + 0.3, p: rnd() * TAU, sp: 1 + rnd() * 2.5 });
        parts.length = 0; if (started && t > 0) { /* keep particles consistent after rotation: just clear */ }
      },
      start: function () { snd = Sfx.rocket(); },
      stop: function () { if (snd) { snd.fade(0.3); snd.stop(); } },
      finished: function () { return t >= endAt; },
      overlayAlpha: function () { var a = 1 - sstep(0, 0.7, t), b = sstep(endAt - 0.9, endAt, t); return Math.max(a, b); },
      update: function (dt) {
        t += dt;
        thr = t < T_IGN ? 0 : Math.pow(sstep(T_IGN, T_IGN + 2.8, t), 0.8);
        var tp = t - T_REL; alt = tp > 0 ? H * 0.0125 * Math.pow(tp, 2.6) : 0;
        var padTop = gY - Rh * 0.125; nozzleY = padTop - alt;
        shake = (sstep(T_IGN + 0.2, T_IGN + 2.4, t) * (1 - sstep(T_REL + 1.5, T_REL + 4.5, t))) * (0.35 + 0.65 * (t < T_REL ? 1 : 1));
        var onGround = alt < Rh * 0.8;
        /* pre-ignition steam venting */
        if (t < T_IGN + 0.2 && rnd() < dt * 14) puff(pX + (rnd() < 0.5 ? -1 : 1) * Rh * 0.12, padTop - rnd() * Rh * 0.3, { vx: (rnd() - 0.5) * 30 * u, vy: -(10 + rnd() * 30) * u, life: 2.4, s0: 6 * u, s1: 34 * u, a: 0.55, rise: 12 * u });
        if (thr > 0) {
          /* ground blast: big billows rolling outward along the pad */
          if (onGround) {
            var n = Math.round(thr * (130 + 80 * (1 - alt / (Rh * 0.8))) * dt * 1.0 + rnd());
            for (var i = 0; i < n; i++) {
              var dir = rnd() < 0.5 ? -1 : 1, sp = (0.12 + rnd() * 0.5) * W * (0.6 + 0.6 * thr);
              puff(pX + dir * rnd() * Rh * 0.1, gY - rnd() * 8 * u, { vx: dir * sp, vy: -(8 + rnd() * 50) * u, life: 3.6 + rnd() * 2.4, s0: (20 + rnd() * 20) * u, s1: (80 + rnd() * 80) * u, a: 0.5, heat: 1, fg: rnd() < 0.3, drag: 0.9, rise: 14 * u });
            }
            /* upward steam column hugging the rocket */
            if (rnd() < thr * dt * 40) puff(pX + (rnd() - 0.5) * Rh * 0.45, gY - rnd() * Rh * 0.2, { vx: (rnd() - 0.5) * 60 * u, vy: -(30 + rnd() * 90) * u, life: 2.4, s0: 14 * u, s1: 60 * u, a: 0.45, heat: 0.6, rise: 18 * u });
          }
          /* embers */
          var ne = Math.round(60 * thr * dt + rnd());
          for (var j = 0; j < ne; j++) spawn({ x: pX + (rnd() - 0.5) * Rh * 0.2, y: nozzleY + Rh * 0.02, vx: (rnd() - 0.5) * 140 * u, vy: (250 + rnd() * 380) * u, life: 0.45 + rnd() * 0.5, max: 0.9, s0: 3 * u, s1: 1 * u, a: 1, kind: 'ember', drag: 0.8 });
          /* trail once airborne */
          if (alt > 0) {
            var moved = prevNozzleY == null ? 0 : Math.abs(prevNozzleY - nozzleY), cnt = clamp(Math.round(Math.max(70 * dt, moved / (7 * u))), 0, 60);
            for (var k = 0; k < cnt; k++) {
              var f = cnt > 1 ? k / (cnt - 1) : 1, yy = lerp(prevNozzleY == null ? nozzleY : prevNozzleY, nozzleY, f);
              var alpha = 0.5 * (1 - sstep(H * 0.2, H * 1.0, alt) * 0.5);
              puff(pX + (rnd() - 0.5) * Rh * 0.12, yy + Rh * 0.03, { vx: (rnd() - 0.5) * 36 * u, vy: (10 + rnd() * 20) * u, life: 4.5 + rnd() * 2.5, s0: (10 + rnd() * 8) * u, s1: (60 + rnd() * 45) * u, a: alpha, heat: 0.7, drag: 0.5, rise: 6 * u });
            }
            if (rnd() < dt * 30) puff(pX + (rnd() - 0.5) * Rh * 0.3, nozzleY + Rh * 0.12, { vx: (rnd() - 0.5) * 120 * u, vy: (80 + rnd() * 120) * u, life: 1.2, s0: 10 * u, s1: 34 * u, a: 0.3, heat: 1, drag: 1.4 });
          }
        }
        prevNozzleY = nozzleY;
        for (var q = parts.length - 1; q >= 0; q--) {
          var p = parts[q]; p.life -= dt; if (p.life <= 0) { parts.splice(q, 1); continue; }
          var dg = Math.exp(-p.drag * dt); p.vx *= dg; p.vy *= (p.kind === 'ember' ? dg : Math.exp(-0.35 * dt)); p.x += p.vx * dt; p.y += p.vy * dt - (p.rise || 0) * dt;
        }
      },
      draw: function (c) {
        c.save();
        c.drawImage(bg, 0, 0);
        /* twinkling stars (faded near the bright horizon) */
        for (var i = 0; i < stars.length; i++) { var s = stars[i], a = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.sp + s.p))) * (1 - 0.7 * (s.y / gY)); c.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')'; c.fillRect(s.x, s.y, s.r, s.r); }
        /* camera shake */
        if (shake > 0.01) c.translate((rnd() - 0.5) * 6 * u * shake, (rnd() - 0.5) * 6 * u * shake);
        /* engine light on sky + ground */
        if (thr > 0) {
          c.globalCompositeOperation = 'lighter';
          var gl = Math.min(Rh * 3.2, W * 0.9), ga = 0.55 * thr * (1 - sstep(0, H * 1.2, alt) * 0.7);
          c.globalAlpha = ga; c.drawImage(glowSpr, pX - gl, Math.min(nozzleY, gY) - gl * 0.8, gl * 2, gl * 1.6);
          c.globalAlpha = 0.5 * thr * (1 - sstep(0, Rh * 2.2, alt)); c.drawImage(glowSpr, pX - W * 0.55, gY - Rh * 0.35, W * 1.1, Rh * 0.7);
          c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
        }
        /* tower arm (swings away at ignition) */
        var armOpen = sstep(T_IGN - 0.2, T_IGN + 0.6, t), tx = pX - Rh * 0.46 + Rh * 0.1, ay = gY - Rh * 0.8;
        c.strokeStyle = '#4a5372'; c.lineWidth = Math.max(2, 3 * u); c.beginPath(); c.moveTo(tx, ay); c.lineTo(tx + (Rh * 0.3) * (1 - armOpen) + 4 * u, ay - 4 * u * armOpen); c.stroke();
        if (Math.floor(t * 1.6) % 2 === 0) { c.fillStyle = '#ff3b30'; c.beginPath(); c.arc(pX - Rh * 0.46 + Rh * 0.05, gY - Rh * 1.08 - 5 * u, 3 * u, 0, TAU); c.fill(); }
        /* smoke behind the rocket */
        drawParts(c, false);
        /* the rocket */
        if (nozzleY > -Rh * 3) {
          var jx = shake > 0.01 ? (rnd() - 0.5) * 2.2 * u * shake : 0, jy = shake > 0.01 ? (rnd() - 0.5) * 1.6 * u * shake : 0;
          c.save();
          if (alt < Rh * 0.2) { c.beginPath(); c.rect(0, -H * 3, W, gY + H * 3 - 0 + 0); c.clip(); }
          c.translate(pX + jx, nozzleY + jy); c.scale(Rh, Rh);
          drawRocketBody(c); drawFlames(c, thr, t, Rh);
          c.restore();
        }
        /* embers */
        c.globalCompositeOperation = 'lighter';
        for (var e = 0; e < parts.length; e++) { var p = parts[e]; if (p.kind !== 'ember') continue; var k = p.life / p.max; c.globalAlpha = clamp(k, 0, 1); var sz = lerp(p.s1, p.s0, k) * 4; c.drawImage(fireSpr, p.x - sz / 2, p.y - sz / 2, sz, sz); }
        c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
        /* foreground billows */
        drawParts(c, true);
        c.restore();
        if (titles.length && t > T_MSG) drawDeleteMsg(c);
      }
    };
    /* finale: once the rocket has left the sky, the countdown's name is struck through, dissolves, and "deleted" appears */
    function drawDeleteMsg(c) {
      var k = t - T_MSG, fam = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
      var a = sstep(0, 0.8, k), fs = clamp(Math.min(W, H * 0.7) * 0.075, 20, 46), maxW = W * 0.86, cy = H * 0.36;
      var txt = titles.length > 1 ? titles.length + ' countdowns' : String(titles[0] || 'Countdown');
      function fit(weight, size) { var f = size; c.font = weight + ' ' + f + 'px ' + fam; while (f > 12 && c.measureText(txt).width > maxW) { f -= 2; c.font = weight + ' ' + f + 'px ' + fam; } return f; }
      c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = 'rgba(0,0,0,.85)'; c.shadowBlur = 14 * u;
      var dis = sstep(1.8, 2.8, k);
      /* heading + the countdown's name, struck through, then dissolving upward */
      c.globalAlpha = a * (1 - sstep(2.0, 2.8, k));
      c.fillStyle = '#ffd166'; c.font = '700 ' + Math.round(fs * 0.42) + 'px ' + fam; c.fillText('COUNTDOWN COMPLETE', W / 2, cy - fs * 1.15);
      c.globalAlpha = a * (1 - dis);
      var f = fit('800', fs), tw = c.measureText(txt).width, yy = cy - dis * fs * 0.6;
      c.fillStyle = '#fff'; c.fillText(txt, W / 2, yy);
      var sk = sstep(0.9, 1.6, k);
      if (sk > 0) { c.strokeStyle = '#ff5a5a'; c.lineWidth = Math.max(2, f * 0.09); c.lineCap = 'round'; c.beginPath(); c.moveTo(W / 2 - tw / 2 - 6 * u, yy); c.lineTo(W / 2 - tw / 2 - 6 * u + (tw + 12 * u) * sk, yy); c.stroke(); }
      /* deleted confirmation */
      var dl = sstep(2.2, 2.9, k);
      if (dl > 0) {
        c.globalAlpha = dl; c.fillStyle = '#ff8a8a'; c.font = '700 ' + Math.round(fs * 0.62) + 'px ' + fam; c.fillText('\u2713 Countdown deleted', W / 2, cy);
        c.globalAlpha = dl * 0.8; c.fillStyle = 'rgba(255,255,255,.8)'; fit('500', Math.round(fs * 0.4)); c.fillText(txt, W / 2, cy + fs * 0.85);
      }
      c.restore();
    }
    function drawParts(c, fg) {
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i]; if (p.kind !== 'smoke' || p.fg !== fg) continue;
        var k = 1 - p.life / p.max, sz = lerp(p.s0, p.s1, Math.sqrt(k)), al = p.a * Math.min(1, k * 8) * (1 - k * k);
        if (al <= 0.004) continue;
        if (p.heat > 0) { var h = p.heat * Math.max(0, 1 - k * 2.2); if (h > 0.02) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = h * 0.55 * Math.min(1, al * 2); c.drawImage(fireSpr, p.x - sz * 0.6, p.y - sz * 0.6, sz * 1.2, sz * 1.2); c.globalCompositeOperation = 'source-over'; } }
        c.globalAlpha = al; c.drawImage(smokeSpr, p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
      c.globalAlpha = 1;
    }
    return scene;
  }

  function drawRocketBody(c) {
    function nozzle(cx, w, h) { c.fillStyle = '#2b2f3b'; c.beginPath(); c.moveTo(cx - w / 2, -0.04); c.lineTo(cx + w / 2, -0.04); c.lineTo(cx + w * 0.62, 0); c.lineTo(cx - w * 0.62, 0); c.closePath(); c.fill(); c.fillStyle = '#515769'; c.fillRect(cx - w / 2, -0.04, w, 0.006); }
    function tube(cx, hw, y0, y1, noseY, noseCol) {
      var gr = c.createLinearGradient(cx - hw, 0, cx + hw, 0); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.55, '#e6ebf4'); gr.addColorStop(1, '#9aa5bb');
      c.fillStyle = gr; c.fillRect(cx - hw, y1, hw * 2, y0 - y1);
      var ng = c.createLinearGradient(cx - hw, 0, cx + hw, 0); ng.addColorStop(0, lighten(noseCol)); ng.addColorStop(0.5, noseCol); ng.addColorStop(1, darken(noseCol));
      c.fillStyle = ng; c.beginPath(); c.moveTo(cx - hw, y1); c.quadraticCurveTo(cx - hw * 0.92, y1 + (noseY - y1) * 0.55, cx, noseY); c.quadraticCurveTo(cx + hw * 0.92, y1 + (noseY - y1) * 0.55, cx + hw, y1); c.closePath(); c.fill();
    }
    function lighten(h) { var r = hex2rgb(h); return 'rgb(' + Math.min(255, r[0] + 50) + ',' + Math.min(255, r[1] + 50) + ',' + Math.min(255, r[2] + 50) + ')'; }
    function darken(h) { var r = hex2rgb(h); return 'rgb(' + Math.round(r[0] * 0.55) + ',' + Math.round(r[1] * 0.55) + ',' + Math.round(r[2] * 0.55) + ')'; }
    /* side boosters */
    [-1, 1].forEach(function (d) {
      var cx = d * 0.105;
      c.fillStyle = '#3a3f4e'; c.fillRect(d * 0.055 - 0.012, -0.30, 0.024, 0.02); c.fillRect(d * 0.055 - 0.012, -0.12, 0.024, 0.02);
      nozzle(cx, 0.045, 0.04); tube(cx, 0.032, -0.04, -0.50, -0.64, '#e0392d');
      c.fillStyle = '#1c2030'; c.fillRect(cx - 0.032, -0.40, 0.064, 0.025);
    });
    nozzle(0, 0.092, 0.04); tube(0, 0.064, -0.04, -0.74, -1.0, '#e0392d');
    c.fillStyle = '#161a27'; c.fillRect(-0.064, -0.36, 0.128, 0.035);        /* interstage */
    c.fillStyle = '#2f6cf0'; c.fillRect(-0.064, -0.58, 0.128, 0.018);        /* stripe */
    c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(0.02, -0.74, 0.044, 0.7);   /* shade */
    var wg = c.createRadialGradient(-0.004, -0.835, 0.002, 0, -0.83, 0.02); wg.addColorStop(0, '#bfe7ff'); wg.addColorStop(1, '#2b6cb0');
    c.fillStyle = '#20263a'; c.beginPath(); c.arc(0, -0.83, 0.022, 0, TAU); c.fill(); c.fillStyle = wg; c.beginPath(); c.arc(0, -0.83, 0.016, 0, TAU); c.fill();
  }
  function drawFlames(c, thr, t, Rh) {
    if (thr <= 0.01) return;
    c.save(); c.globalCompositeOperation = 'lighter';
    function flame(cx, w, len) {
      var fl = 0.88 + 0.24 * rnd(), L = len * fl;
      function shape(ww, LL, col) { c.fillStyle = col; c.beginPath(); c.moveTo(cx - ww / 2, 0); c.bezierCurveTo(cx - ww * 0.75, LL * 0.42, cx - ww * 0.18, LL * 0.86, cx, LL); c.bezierCurveTo(cx + ww * 0.18, LL * 0.86, cx + ww * 0.75, LL * 0.42, cx + ww / 2, 0); c.closePath(); c.fill(); }
      shape(w * 1.7, L, 'rgba(255,90,10,0.38)');
      shape(w * 1.25, L * 0.82, 'rgba(255,150,30,0.55)');
      shape(w * 0.92, L * 0.62, 'rgba(255,210,90,0.75)');
      var cg = c.createLinearGradient(0, 0, 0, L * 0.45); cg.addColorStop(0, 'rgba(255,255,255,0.95)'); cg.addColorStop(1, 'rgba(120,180,255,0.25)');
      c.fillStyle = cg; c.beginPath(); c.moveTo(cx - w * 0.28, 0); c.quadraticCurveTo(cx - w * 0.3, L * 0.2, cx, L * 0.45); c.quadraticCurveTo(cx + w * 0.3, L * 0.2, cx + w * 0.28, 0); c.closePath(); c.fill();
      for (var i = 1; i <= 3; i++) { var yy = L * 0.12 * i, ww = w * (0.34 - i * 0.07); c.fillStyle = 'rgba(255,240,200,' + (0.5 - i * 0.12) + ')'; c.beginPath(); c.ellipse(cx, yy, Math.max(ww, 0.004), 0.014, 0, 0, TAU); c.fill(); }
    }
    var core = (0.34 + 0.95 * thr), boost = (0.2 + 0.62 * thr);
    flame(0, 0.095, core); flame(-0.105, 0.05, boost); flame(0.105, 0.05, boost);
    c.restore();
  }

  /* ===================================================================
     MILESTONE PARTY SCENE  (dancers + fireworks + confetti + music)
     =================================================================== */
  var SKIN = ['#f6d3b5', '#e8b88f', '#d19a6c', '#b57a4c', '#8d5a3a', '#6b4129'];
  var HAIR = ['#14100d', '#2b1a10', '#4a2c17', '#7a4a24', '#b5772f', '#d9b45a', '#8a1f2c', '#2d3a8c', '#9b3d9b'];
  var TOPS = ['#ff4d6d', '#4cc9f0', '#ffd166', '#06d6a0', '#b388ff', '#ff9f1c', '#f72585', '#3a86ff', '#80ed99', '#ff6b35', '#f1f5f9', '#2ec4b6'];
  var BOTTOMS = ['#22223b', '#1b3a5c', '#3d2c5e', '#16423c', '#4a1c2b', '#2b2d42', '#0f3057', '#5c4033', '#3a3a3a'];
  var MOVES = ['pump', 'wave', 'disco', 'jump', 'clap', 'shimmy'];

  function shade(h, k) { var r = hex2rgb(h); return 'rgb(' + clamp(Math.round(r[0] * k), 0, 255) + ',' + clamp(Math.round(r[1] * k), 0, 255) + ',' + clamp(Math.round(r[2] * k), 0, 255) + ')'; }
  function legEnd(x, y, a, l) { return [x + Math.sin(a) * l, y + Math.cos(a) * l]; }              /* a: from straight DOWN, + = screen-right */
  function armEnd(x, y, f, l) { return [x + Math.sin(f) * l, y - Math.cos(f) * l]; }              /* f: from straight UP,   + = screen-right */
  /* a tapered, round-ended limb */
  function limb(c, x0, y0, x1, y1, w0, w1, col) {
    var dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / L, ny = dx / L;
    c.fillStyle = col; c.beginPath();
    c.moveTo(x0 + nx * w0 / 2, y0 + ny * w0 / 2); c.lineTo(x1 + nx * w1 / 2, y1 + ny * w1 / 2); c.lineTo(x1 - nx * w1 / 2, y1 - ny * w1 / 2); c.lineTo(x0 - nx * w0 / 2, y0 - ny * w0 / 2); c.closePath(); c.fill();
    c.beginPath(); c.arc(x0, y0, w0 / 2, 0, TAU); c.arc(x1, y1, w1 / 2, 0, TAU); c.fill();
  }
  function lerp3(a, b, k) { return a + (b - a) * k; }

  function Dancer(i, n) {
    this.skin = pick(SKIN); this.top = TOPS[(i * 5 + ((rnd() * 5) | 0)) % TOPS.length]; this.bottom = pick(BOTTOMS); this.hair = pick(HAIR);
    this.hairStyle = (rnd() * 6) | 0; this.outfit = (rnd() * 4) | 0; this.accent = pick(TOPS); this.shoe = pick(['#ffffff', '#ff4d6d', '#ffd166', '#1f2430']);
    this.move = pick(MOVES); this.off = rnd() * 2; this.nextSwap = 6 + rnd() * 6; this.scale = 0.94 + rnd() * 0.12; this.dir = rnd() < 0.5 ? -1 : 1;
    this.blink = rnd() * 4; this.x = 0; this.y = 0; this.size = 100;
  }
  /* arm angles are measured from "straight up" (0), + = toward screen-right; legs by knee bend k (0 straight, ~0.9 deep) */
  function poseOf(d, bt) {
    var A = Math.sin(PI * bt), dip = 0.5 + 0.5 * Math.cos(PI * 2 * bt), hop = Math.abs(Math.sin(PI * bt)), P = { kl: 0.2, kr: 0.2, lu: -2.2, lf: -2.7, ru: 2.2, rf: 2.7, lean: 0, tilt: 0, hop: 0, shift: 0, dip: dip, sway: A };
    switch (d.move) {
      case 'pump': {
        var k = 0.22 + 0.3 * dip, ul = sstep(-0.15, 0.6, A), ur = sstep(-0.15, 0.6, -A);
        P.kl = P.kr = k; P.lu = lerp3(-2.15, -0.5, ul); P.lf = lerp3(-2.7, -0.05, ul); P.ru = lerp3(2.15, 0.5, ur); P.rf = lerp3(2.7, 0.05, ur); P.lean = 0.07 * A; P.tilt = 0.08 * A; break;
      }
      case 'wave':
        P.kl = 0.18 + 0.2 * dip + 0.16 * Math.max(0, A); P.kr = 0.18 + 0.2 * dip + 0.16 * Math.max(0, -A); P.shift = 0.05 * A; P.lean = 0.12 * A; P.tilt = 0.1 * A;
        P.lu = -0.7 + 0.4 * A; P.lf = P.lu + 0.45 * Math.sin(PI * 2 * bt + 0.6); P.ru = 0.7 + 0.4 * A; P.rf = P.ru + 0.45 * Math.sin(PI * 2 * bt); break;
      case 'disco': {
        var m = Math.sin(PI * 0.5 * bt), pr = sstep(-0.25, 0.25, m), pl = 1 - pr, pt = 0.62 + 0.1 * dip;
        P.kl = 0.15 + 0.22 * dip + 0.2 * pr; P.kr = 0.15 + 0.22 * dip + 0.2 * pl; P.shift = -0.04 * (pr - pl); P.lean = -0.08 * (pr - pl); P.tilt = 0.1 * (pr - pl);
        P.ru = lerp3(2.1, pt, pr); P.rf = lerp3(3.6, pt, pr); P.lu = lerp3(-2.1, -pt, pl); P.lf = lerp3(-3.6, -pt, pl); break;
      }
      case 'jump':
        P.hop = hop * 0.13; P.kl = P.kr = 0.34 * (1 - hop) + 0.06; P.lu = lerp3(-1.5, -0.38, hop); P.lf = lerp3(-2.4, -0.18, hop); P.ru = lerp3(1.5, 0.38, hop); P.rf = lerp3(2.4, 0.18, hop); P.tilt = 0.05 * Math.sin(PI * 0.5 * bt); break;
      case 'clap': {
        var cl = Math.pow(dip, 2.5);
        P.kl = P.kr = 0.18 + 0.3 * dip; P.lu = -0.5; P.lf = lerp3(0.75, 1.25, cl); P.ru = 0.5; P.rf = lerp3(-0.75, -1.25, cl); P.lean = 0.05 * A; P.shift = 0.03 * A; break;
      }
      default: { /* shimmy */
        var s2 = Math.sin(PI * 4 * bt);
        P.kl = P.kr = 0.2 + 0.28 * dip; P.lu = -2.0 + 0.25 * s2; P.lf = P.lu + 1.5; P.ru = 2.0 + 0.25 * s2; P.rf = P.ru - 1.5; P.lean = 0.05 * s2; P.tilt = 0.06 * s2; P.shift = 0.02 * s2;
      }
    }
    return P;
  }

  function drawHairBack(c, d, hx, hy, hr, P, s) {
    c.fillStyle = d.hair;
    if (d.hairStyle === 1) { c.beginPath(); c.ellipse(hx, hy + hr * 0.15, hr * 1.12, hr * 1.18, 0, 0, TAU); c.fill(); c.fillRect(hx - hr * 1.12, hy + hr * 0.1, hr * 2.24, hr * 1.5); c.beginPath(); c.ellipse(hx, hy + hr * 1.6, hr * 1.12, hr * 0.32, 0, 0, TAU); c.fill(); }
    else if (d.hairStyle === 3) { var sx = d.dir * hr * 0.95, ex = d.dir * (hr * 1.7 + P.sway * hr * 0.6); limb(c, hx + sx, hy - hr * 0.35, hx + ex, hy + hr * 1.25, hr * 0.5, hr * 0.28, d.hair); }
    else if (d.hairStyle === 4) { c.beginPath(); c.arc(hx, hy - hr * 0.2, hr * 1.42, 0, TAU); c.fill(); }
  }
  function drawHead(c, d, hx, hy, hr, P, bt) {
    c.save(); c.translate(hx, hy); c.rotate(P.tilt * 0.9 + P.lean * 0.4);
    var skin = d.skin;
    c.fillStyle = shade(skin, 0.92); c.beginPath(); c.arc(-hr * 0.97, hr * 0.1, hr * 0.2, 0, TAU); c.arc(hr * 0.97, hr * 0.1, hr * 0.2, 0, TAU); c.fill();   /* ears */
    var g = c.createRadialGradient(-hr * 0.3, -hr * 0.35, hr * 0.1, 0, 0, hr * 1.1); g.addColorStop(0, shade(skin, 1.08)); g.addColorStop(1, shade(skin, 0.93));
    c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, hr * 0.97, hr * 1.03, 0, 0, TAU); c.fill();
    /* front hair */
    c.fillStyle = d.hair;
    if (d.hairStyle !== 5) {
      c.beginPath(); c.moveTo(-hr * 1.04, -hr * 0.05); c.arc(0, -hr * 0.05, hr * 1.04, PI, TAU); c.quadraticCurveTo(hr * 0.15 * d.dir, -hr * 0.72, -hr * 1.04, -hr * 0.05); c.fill();
      if (d.hairStyle === 1) { c.beginPath(); c.ellipse(-hr * 0.98, hr * 0.55, hr * 0.17, hr * 0.8, 0, 0, TAU); c.ellipse(hr * 0.98, hr * 0.55, hr * 0.17, hr * 0.8, 0, 0, TAU); c.fill(); }
      if (d.hairStyle === 2) { c.beginPath(); c.arc(0, -hr * 1.18, hr * 0.4, 0, TAU); c.fill(); }
    }
    /* face */
    var open = P.dip > 0.55, blink = ((bt * 0.5 + d.blink) % 4) < 0.1, ex = hr * 0.38, ey = hr * 0.02;
    c.fillStyle = 'rgba(255,105,135,0.3)'; c.beginPath(); c.ellipse(-hr * 0.58, hr * 0.42, hr * 0.2, hr * 0.13, 0, 0, TAU); c.ellipse(hr * 0.58, hr * 0.42, hr * 0.2, hr * 0.13, 0, 0, TAU); c.fill();
    for (var sg = -1; sg <= 1; sg += 2) {
      if (blink) { c.strokeStyle = '#2a1a18'; c.lineWidth = hr * 0.07; c.lineCap = 'round'; c.beginPath(); c.arc(sg * ex, ey, hr * 0.14, 0.15 * PI, 0.85 * PI); c.stroke(); }
      else {
        c.fillStyle = '#fff'; c.beginPath(); c.ellipse(sg * ex, ey, hr * 0.2, hr * 0.25, 0, 0, TAU); c.fill();
        c.fillStyle = '#1b1220'; c.beginPath(); c.arc(sg * ex + d.dir * hr * 0.03, ey + hr * 0.03, hr * 0.13, 0, TAU); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(sg * ex + d.dir * hr * 0.03 + hr * 0.04, ey - hr * 0.02, hr * 0.045, 0, TAU); c.fill();
      }
      c.strokeStyle = d.hair; c.lineWidth = hr * 0.075; c.lineCap = 'round'; c.beginPath(); c.arc(sg * ex, ey - hr * (open ? 0.5 : 0.42) + hr * 0.2, hr * 0.22, 1.15 * PI, 1.85 * PI); c.stroke();
    }
    c.fillStyle = shade(skin, 0.85); c.beginPath(); c.ellipse(0, hr * 0.22, hr * 0.07, hr * 0.05, 0, 0, TAU); c.fill();
    if (open) {
      c.fillStyle = '#5e1a28'; c.beginPath(); c.moveTo(-hr * 0.3, hr * 0.42); c.quadraticCurveTo(0, hr * 0.98, hr * 0.3, hr * 0.42); c.closePath(); c.fill();
      c.fillStyle = '#ff7f95'; c.beginPath(); c.ellipse(0, hr * 0.66, hr * 0.14, hr * 0.08, 0, 0, TAU); c.fill();
    } else { c.strokeStyle = '#7a2a35'; c.lineWidth = hr * 0.08; c.lineCap = 'round'; c.beginPath(); c.arc(0, hr * 0.36, hr * 0.26, 0.15 * PI, 0.85 * PI); c.stroke(); }
    if (d.hairStyle === 5) {   /* cap */
      c.fillStyle = d.accent; c.beginPath(); c.arc(0, -hr * 0.1, hr * 1.06, PI, TAU); c.closePath(); c.fill();
      c.fillStyle = shade(d.accent, 0.8); c.beginPath(); c.ellipse(d.dir * hr * 0.55, -hr * 0.08, hr * 0.85, hr * 0.2, 0, 0, TAU); c.fill();
      c.fillStyle = d.hair; c.fillRect(-hr * 1.02, -hr * 0.12, hr * 0.14, hr * 0.5); c.fillRect(hr * 0.88, -hr * 0.12, hr * 0.14, hr * 0.5);
    }
    c.restore();
  }

  function drawDancer(c, d, x, floorY, s, bt) {
    var P = poseOf(d, bt), uL = 0.205 * s, uA = 0.15 * s, fA = 0.14 * s, Lt = 0.27 * s, sw = 0.105 * s, hw = 0.058 * s, hr = 0.1 * s;
    var al = -(0.1 + 0.62 * P.kl), sl = 0.5 * P.kl, ar = 0.1 + 0.62 * P.kr, sr = -0.5 * P.kr;
    var extL = uL * (Math.cos(al) + Math.cos(sl)), extR = uL * (Math.cos(ar) + Math.cos(sr));
    var hipY = floorY - Math.max(extL, extR) - P.hop * s, hipX = x + P.shift * s;
    var cs = Math.cos(P.lean), sn = Math.sin(P.lean), shX = hipX + sn * Lt, shY = hipY - cs * Lt;
    var sLx = shX - cs * sw, sLy = shY - sn * sw, sRx = shX + cs * sw, sRy = shY + sn * sw;
    var hdx = shX + Math.sin(P.lean + P.tilt) * (0.04 * s + hr), hdy = shY - Math.cos(P.lean + P.tilt) * (0.04 * s + hr) + P.dip * 0.012 * s;
    var dress = d.outfit === 2, hood = d.outfit === 1, jacket = d.outfit === 3, legCol = dress ? d.skin : d.bottom, lw0 = 0.085 * s, lw1 = 0.07 * s, lw2 = 0.056 * s;

    /* floor shadow */
    c.fillStyle = 'rgba(0,0,0,' + (0.3 - P.hop * 0.9).toFixed(3) + ')'; c.beginPath(); c.ellipse(x, floorY + s * 0.01, s * (0.17 - P.hop * 0.2), s * 0.035, 0, 0, TAU); c.fill();
    /* back hair / hood */
    if (hood) { c.fillStyle = shade(d.top, 0.78); c.beginPath(); c.ellipse(hdx, hdy + hr * 1.0, hr * 1.35, hr * 0.55, P.lean, 0, TAU); c.fill(); }
    drawHairBack(c, d, hdx, hdy, hr, P, s);

    /* legs + shoes */
    for (var side = -1; side <= 1; side += 2) {
      var a = side < 0 ? al : ar, sa = side < 0 ? sl : sr, hx0 = side < 0 ? hipX - hw * 0.7 : hipX + hw * 0.7;
      var kn = legEnd(hx0, hipY, a, uL), ft = legEnd(kn[0], kn[1], sa, uL), lift = (side < 0 ? extL : extR) < Math.max(extL, extR) ? Math.max(extL, extR) - (side < 0 ? extL : extR) : 0;
      ft[1] -= 0; limb(c, hx0, hipY, kn[0], kn[1], lw0, lw1, legCol); limb(c, kn[0], kn[1], ft[0], ft[1], lw1, lw2, legCol);
      c.fillStyle = d.shoe; c.beginPath(); c.ellipse(ft[0] + side * s * 0.014, ft[1] + s * 0.012, s * 0.064, s * 0.03, 0, 0, TAU); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.ellipse(ft[0] + side * s * 0.014, ft[1] + s * 0.03, s * 0.062, s * 0.012, 0, 0, TAU); c.fill();
    }
    /* hips (pants block) / skirt */
    if (!dress) { c.fillStyle = d.bottom; c.lineJoin = 'round'; c.lineWidth = 0.04 * s; c.strokeStyle = d.bottom; c.beginPath(); c.moveTo(hipX - hw, hipY - 0.03 * s); c.lineTo(hipX + hw, hipY - 0.03 * s); c.lineTo(hipX + hw * 1.1, hipY + 0.035 * s); c.lineTo(hipX - hw * 1.1, hipY + 0.035 * s); c.closePath(); c.fill(); c.stroke(); }
    else {
      var sk = shade(d.top, 0.9), flare = 0.17 * s, swing = P.sway * 0.035 * s;
      c.fillStyle = sk; c.beginPath(); c.moveTo(hipX - hw * 1.2, hipY - 0.06 * s); c.lineTo(hipX + hw * 1.2, hipY - 0.06 * s); c.quadraticCurveTo(hipX + flare * 0.95 + swing, hipY + 0.07 * s, hipX + flare + swing, hipY + 0.17 * s);
      c.quadraticCurveTo(hipX + swing * 0.4, hipY + 0.2 * s, hipX - flare + swing, hipY + 0.17 * s); c.quadraticCurveTo(hipX - flare * 0.95 + swing, hipY + 0.07 * s, hipX - hw * 1.2, hipY - 0.06 * s); c.fill();
      c.strokeStyle = shade(d.top, 1.18); c.lineWidth = 0.014 * s; c.beginPath(); c.moveTo(hipX - flare + swing + 0.01 * s, hipY + 0.165 * s); c.quadraticCurveTo(hipX + swing * 0.4, hipY + 0.195 * s, hipX + flare + swing - 0.01 * s, hipY + 0.165 * s); c.stroke();
    }
    /* torso */
    var tg = c.createLinearGradient(sLx, 0, sRx, 0); tg.addColorStop(0, shade(d.top, 1.12)); tg.addColorStop(1, shade(d.top, 0.82));
    c.fillStyle = tg; c.strokeStyle = shade(d.top, 0.95); c.lineJoin = 'round'; c.lineWidth = 0.05 * s;
    c.beginPath(); c.moveTo(sLx, sLy + 0.01 * s); c.lineTo(sRx, sRy + 0.01 * s); c.lineTo(hipX + hw * 1.15, hipY + 0.01 * s); c.lineTo(hipX - hw * 1.15, hipY + 0.01 * s); c.closePath(); c.fill(); c.stroke();
    var cx = (sLx + sRx) / 2, cy = (sLy + sRy) / 2;
    if (d.outfit === 0) { c.fillStyle = shade(d.top, 0.7); c.beginPath(); c.ellipse(cx, cy + 0.006 * s, 0.045 * s, 0.022 * s, P.lean, 0, PI); c.fill(); c.fillStyle = d.accent; c.beginPath(); c.arc(cx + sn * 0.02 * s, cy + 0.1 * s, 0.026 * s, 0, TAU); c.fill(); }
    else if (hood) { c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 0.009 * s; c.beginPath(); c.moveTo(cx - 0.02 * s, cy + 0.01 * s); c.lineTo(cx - 0.025 * s, cy + 0.09 * s); c.moveTo(cx + 0.02 * s, cy + 0.01 * s); c.lineTo(cx + 0.025 * s, cy + 0.09 * s); c.stroke(); c.fillStyle = shade(d.top, 0.78); c.beginPath(); c.moveTo(hipX - hw * 0.9, hipY - 0.05 * s); c.lineTo(hipX + hw * 0.9, hipY - 0.05 * s); c.lineTo(hipX + hw * 1.0, hipY + 0.0); c.lineTo(hipX - hw * 1.0, hipY + 0.0); c.fill(); }
    else if (jacket) { c.fillStyle = d.accent; c.beginPath(); c.moveTo(cx - 0.03 * s, cy); c.lineTo(cx + 0.03 * s, cy); c.lineTo(hipX + 0.025 * s, hipY + 0.01 * s); c.lineTo(hipX - 0.025 * s, hipY + 0.01 * s); c.fill(); c.strokeStyle = shade(d.top, 0.65); c.lineWidth = 0.012 * s; c.beginPath(); c.moveTo(cx - 0.03 * s, cy); c.lineTo(hipX - 0.025 * s, hipY + 0.01 * s); c.moveTo(cx + 0.03 * s, cy); c.lineTo(hipX + 0.025 * s, hipY + 0.01 * s); c.stroke(); }
    else { c.fillStyle = shade(d.top, 0.7); c.beginPath(); c.ellipse(cx, cy + 0.006 * s, 0.045 * s, 0.022 * s, P.lean, 0, PI); c.fill(); }
    /* arms */
    var longSleeve = hood || jacket, sleeveCol = longSleeve ? shade(d.top, 1.0) : d.top;
    for (var sd = -1; sd <= 1; sd += 2) {
      var fu = sd < 0 ? P.lu : P.ru, ff = sd < 0 ? P.lf : P.rf, sx0 = sd < 0 ? sLx : sRx, sy0 = sd < 0 ? sLy : sRy;
      var el = armEnd(sx0, sy0 + 0.012 * s, fu, uA), hn = armEnd(el[0], el[1], ff, fA);
      if (longSleeve) { limb(c, sx0, sy0 + 0.012 * s, el[0], el[1], 0.07 * s, 0.062 * s, sleeveCol); limb(c, el[0], el[1], hn[0], hn[1], 0.062 * s, 0.054 * s, sleeveCol); }
      else { limb(c, sx0, sy0 + 0.012 * s, el[0], el[1], 0.066 * s, 0.056 * s, d.skin); limb(c, el[0], el[1], hn[0], hn[1], 0.056 * s, 0.046 * s, d.skin); limb(c, sx0, sy0 + 0.012 * s, sx0 + (el[0] - sx0) * 0.5, sy0 + 0.012 * s + (el[1] - sy0 - 0.012 * s) * 0.5, 0.074 * s, 0.066 * s, sleeveCol); }
      c.fillStyle = d.skin; c.beginPath(); c.arc(hn[0] + (hn[0] - el[0]) * 0.08, hn[1] + (hn[1] - el[1]) * 0.08, 0.034 * s, 0, TAU); c.fill();
    }
    /* neck + head */
    limb(c, cx, cy, hdx, hdy + hr * 0.75, 0.07 * s, 0.06 * s, shade(d.skin, 0.88));
    drawHead(c, d, hdx, hdy, hr, P, bt);
  }

  function PartyScene(show, meta) {
    var W = 0, H = 0, u = 1, gY = 0, t = 0, endAt = show.dur, started = false, music = null, clipH = null;
    var tier = meta.tier, c1 = meta.c1, c2 = meta.c2, song = SONGS[show.song], bpm = song.bpm, beat = 60 / bpm;
    var dancers = [], rockets = [], sparks = [], confetti = [], stars = [], beams = [], bgCv = null, nextFw = 0.02, quality = 1, lastBeatIdx = -1, beatFlash = 0, bannerEl = null;
    /* dancers removed: only the movie clip, banner text and iTunes song remain */
    var big = show.big, hues = [c1, c2, '#ffffff', '#ffd166', '#ff5e78', '#4cc9f0', '#80ed99', '#b388ff'];
    var total = show.dur, finaleAt = total - Math.max(4, total * 0.13);

    function buildBg() {
      bgCv = document.createElement('canvas'); bgCv.width = W; bgCv.height = H; var g = bgCv.getContext('2d');
      var sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#04050f'); sky.addColorStop(1, '#14102e');
      g.fillStyle = sky; g.fillRect(0, 0, W, H);
      var tint = g.createRadialGradient(W / 2, H * 0.55, 0, W / 2, H * 0.55, Math.max(W, H) * 0.7); tint.addColorStop(0, rgba(c1, 0.18)); tint.addColorStop(1, rgba(c1, 0));
      g.fillStyle = tint; g.fillRect(0, 0, W, H);
    }
    function launch(x, size, delay) {
      var ty = H * (0.14 + rnd() * 0.3), sy = gY - 6 * u, col = rnd() < 0.25 ? '#ffd9a0' : '#ffe9c4';
      rockets.push({ x: x, y: sy, x0: x, y0: sy, ty: ty, p: 0, dur: 0.75 + rnd() * 0.45, size: size, delay: delay || 0, col: col, drift: (rnd() - 0.5) * 40 * u });
    }
    function burst(x, y, size) {
      var style = pick(['peony', 'peony', 'ring', 'willow', 'heart', 'peony', 'ring']), n, cols;
      var mode = rnd(); cols = mode < 0.35 ? [pick(hues)] : mode < 0.7 ? [pick(hues), pick(hues)] : [c1, c2, '#ffffff'];
      var R = H * (0.1 + rnd() * 0.07) * size * 1.35, life = 1.5 + rnd() * 0.9, qn = quality * (0.65 + 0.35 * Math.min(1, size));
      if (style === 'willow') { life = 2.6 + rnd(); cols = ['#ffd166', '#ffb347']; }
      n = Math.round((style === 'ring' ? 54 : style === 'heart' ? 70 : 85 + rnd() * 70) * qn * Math.min(1.5, 0.7 + size * 0.45));
      var rot = rnd() * TAU, tilt = 0.55 + rnd() * 0.45;
      for (var i = 0; i < n; i++) {
        var a = (i / n) * TAU + rot, sp, vx, vy;
        if (style === 'ring') { sp = R * 1.9; vx = Math.cos(a) * sp; vy = Math.sin(a) * sp * tilt; }
        else if (style === 'heart') { var hx = 16 * Math.pow(Math.sin(a), 3), hy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)); sp = R * 0.115 * 1.9; vx = hx * sp; vy = hy * sp; }
        else { sp = R * (0.25 + rnd() * 0.85) * 1.9; vx = Math.cos(a) * sp; vy = Math.sin(a) * sp * (0.8 + rnd() * 0.2); }
        sparks.push({ x: x, y: y, px: x, py: y, vx: vx, vy: vy, life: life * (0.75 + rnd() * 0.5), max: life, col: cols[i % cols.length], w: (1.4 + rnd() * 1.6) * u * (0.8 + size * 0.2), g: style === 'willow' ? 150 * u : 70 * u, drag: style === 'willow' ? 1.5 : 1.0, tw: rnd() < 0.3 });
      }
      for (var k = 0; k < 10 * quality; k++) sparks.push({ x: x, y: y, px: x, py: y, vx: (rnd() - 0.5) * 80 * u, vy: (rnd() - 0.5) * 80 * u, life: 0.35, max: 0.35, col: '#ffffff', w: 4 * u * size, g: 0, drag: 3, tw: false });
      var maxS = 2600; if (sparks.length > maxS) sparks.splice(0, sparks.length - maxS);
      Sfx.boom(size, (x / W) * 2 - 1);
    }
    function dropConfetti(n) { for (var i = 0; i < n; i++) confetti.push({ x: rnd() * W, y: -10 - rnd() * H * 0.2, vx: (rnd() - 0.5) * 40 * u, vy: (50 + rnd() * 110) * u, r: rnd() * TAU, vr: (rnd() - 0.5) * 9, w: (5 + rnd() * 5) * u, h: (3 + rnd() * 5) * u, col: pick(hues.concat(['#ff6bcb', '#00f5d4'])), ph: rnd() * TAU }); if (confetti.length > 340) confetti.splice(0, confetti.length - 340); }

    var sc = {
      dur: total,
      banner: function () {
        var d = document.createElement('div'); d.className = 'm2028-banner'; d.style.setProperty('--c1', c1); d.style.setProperty('--c2', c2);
        d.innerHTML = '<div class="e">' + esc(meta.emoji) + '</div><div class="t">' + esc(meta.title) + '</div><div class="s">' + esc(meta.msg) + '</div>';
        return (bannerEl = d);
      },
      resize: function (w, h) {
        W = w; H = h; u = clamp(Math.min(W, H * 0.62) / 360, 0.55, 2.2); gY = Math.round(H * 0.8); quality = clamp(W * H / (1280 * 720), 0.55, 1.1);
        stars = []; var n = Math.round(W * H / 6500); for (var i = 0; i < n; i++) stars.push({ x: rnd() * W, y: rnd() * gY * 0.7, r: rnd() * 1.4 + 0.3, p: rnd() * TAU, sp: 1 + rnd() * 2 });
        beams = []; var nb = tier >= 8 ? 6 : tier >= 4 ? 4 : 3; for (var j = 0; j < nb; j++) beams.push({ x: (j + 0.5) / nb * W, ph: rnd() * TAU, sp: 0.4 + rnd() * 0.5, col: j % 2 ? c1 : c2 });
        var n2 = dancers.length, size = clamp(Math.min(H * 0.36, W / (n2 * 0.55 + 0.7)), 70, 300);
        dancers.forEach(function (d, i) { d.x = W * (0.5 + (i - (n2 - 1) / 2) * Math.min(0.2, 0.84 / Math.max(n2, 1))) + (rnd() - 0.5) * size * 0.1; d.y = gY + H * (0.04 + (i % 2) * 0.05 + rnd() * 0.015); d.size = size * d.scale * (d.y > gY + H * 0.075 ? 1.04 : 0.98); });
        n2 > 1 && dancers.sort(function (a, b) { return a.y - b.y; });
        buildBg(); rockets.length = 0; sparks.length = 0; confetti.length = 0;
      },
      start: function () { music = Music.play(song, tier); Clips.note = ''; clipH = Clips.play(meta.days || 1, stage && stage.root ? stage.root : document.body); },
      stop: function () { if (music) music.stop(); if (clipH) { clipH.stop(); clipH = null; } },
      finished: function () { return t >= endAt; },
      overlayAlpha: function () { return sstep(endAt - 1.2, endAt, t); },
      update: function (dt) {
        t += dt;
        if (music) { var v = sstep(0, 0.35, t) * (1 - sstep(endAt - 1.8, endAt, t)); music.setVol(v); }
      },
      draw: function (c) { if (bgCv) c.drawImage(bgCv, 0, 0); }
    };
    return sc;
  }

  /* ===================================================================
     COUNTDOWN WIDGET  (rocket style)
       > 10 days   → normal "N days remaining" ring
       T-10 … T-2  → "T-10", "T-9" … in rocket colours, a little rocket rides the ring
       last day    → live HH:MM:SS clock counting down to liftoff
       00:00       → full-screen rocket launch (once per widget/date)
     =================================================================== */
  function targetOf(date) { return new Date(date + 'T00:00:00').getTime(); }
  function cdState(date) {
    var diff = targetOf(date) - Date.now();
    if (isNaN(diff)) return { mode: 'far', n: '–', diff: 0 };
    if (diff <= 0) return { mode: 'done', days: Math.floor(-diff / DAY), diff: diff };
    var n = Math.ceil(diff / DAY);
    if (n > 10) return { mode: 'far', n: n, diff: diff };
    if (n > 1) return { mode: 'tdays', n: n, diff: diff };
    return { mode: 'clock', diff: diff };
  }
  function cdView(st) {
    if (st.mode === 'far') return { p: typeof st.n === 'number' ? Math.round(Math.min(st.n, 60) / 60 * 100) : 100, color: 'var(--ai)', big: st.n, small: 'days remaining', cls: 'cd-far' };
    if (st.mode === 'tdays') return { p: st.n / 10 * 100, color: st.n >= 5 ? '#ffb347' : '#ff7a59', big: 'T-' + st.n, small: 'days to launch', cls: 'cd-rkt' };
    if (st.mode === 'clock') {
      var s = Math.ceil(st.diff / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
      return { p: st.diff / DAY * 100, color: '#ff4d4d', big: pad2(h) + ':' + pad2(m) + ':' + pad2(sec), small: 'T-minus', cls: 'cd-rkt cd-clock' + (s <= 10 ? ' cd-final' : '') };
    }
    return { p: 100, color: 'var(--rd)', big: '🚀', small: st.days === 0 ? 'launched!' : 'launched ' + st.days + (st.days === 1 ? ' day ago' : ' days ago'), cls: 'cd-done' };
  }
  var RK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="cd-fl" d="M9.6 17.2h4.8L12 23.4z" fill="#ffb02e"/><path class="cd-fl2" d="M10.8 17.2h2.4L12 21z" fill="#fff4c2"/><path d="M12 0.8c3 2.3 4.4 6 4.4 9.8v6.6H7.6v-6.6C7.6 6.8 9 3.1 12 0.8z" fill="#f4f6fb"/><path d="M12 0.8c1.9 1.5 3.1 3.7 3.7 6.1H8.3C8.9 4.5 10.1 2.3 12 0.8z" fill="#e0392d"/><circle cx="12" cy="10.6" r="1.9" fill="#2b6cb0" stroke="#20263a" stroke-width=".7"/><path d="M7.6 12.6L4.2 18l3.4-1.2zM16.4 12.6l3.4 5.4-3.4-1.2z" fill="#e0392d"/></svg>';
  function applyView(el, v) {
    var ring = el.querySelector('.cdring'), inn = el.querySelector('.cdin'), orb = el.querySelector('.cd-orbit');
    if (ring) { ring.style.setProperty('--p', v.p); ring.style.setProperty('--ring', v.color); }
    if (orb) orb.style.setProperty('--ang', (v.p * 3.6).toFixed(2) + 'deg');
    if (inn) inn.innerHTML = '<b style="color:' + v.color + '">' + esc(v.big) + '</b><span>' + esc(v.small) + '</span>';
    el.classList.remove('cd-far', 'cd-rkt', 'cd-clock', 'cd-final', 'cd-done'); v.cls.split(' ').forEach(function (c) { el.classList.add(c); });
  }
  window.m2028CdHTML = function (e) {
    var v = cdView(cdState(e.date));
    return '<div class="wc wc-cd ' + v.cls + '" data-cd-id="' + esc(e.id) + '" data-cd-date="' + esc(e.date) + '">' +
      '<div class="ct" style="font-size:14px;font-weight:600">' + esc(e.title) + '</div>' +
      '<div class="cdwrap"><div class="cdring" style="--p:' + v.p + ';--ring:' + v.color + '"></div>' +
      '<div class="cd-orbit" style="--ang:' + (v.p * 3.6).toFixed(2) + 'deg"><div class="cd-rk">' + RK_SVG + '</div></div>' +
      '<div class="cdin"><b style="color:' + v.color + '">' + esc(v.big) + '</b><span>' + esc(v.small) + '</span></div></div>' +
      '<div style="text-align:center;font-size:11px;color:var(--mt);margin-top:10px">' + esc(e.date) + '</div></div>';
  };
  function tickDom() {
    var els = document.querySelectorAll('.wc-cd[data-cd-date]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i], v = cdView(cdState(el.getAttribute('data-cd-date'))), key = v.big + '|' + v.small + '|' + v.p.toFixed(2) + '|' + v.cls;
      if (el.__cdk === key) continue; el.__cdk = key; applyView(el, v);
    }
  }
  function countdownWidgets() { try { return cwList().filter(function (w) { return cwType(w) === 'countdown' && w.enabled !== false && w.date; }); } catch (e) { return []; } }
  /* once a countdown has launched it is deleted for good (a countdown is a one-shot widget) */
  var cdPending = {};
  function deleteCountdown(id) {
    try {
      var all = (S.go('customWidgets', []) || []).filter(function (w) { return w && w.id !== id; });
      S.s('customWidgets', all);
      var cfg = S.go('dashCfg', null);
      if (cfg) {
        var tag = 'cw:' + id;
        if (Array.isArray(cfg.order)) cfg.order = cfg.order.filter(function (x) { return x !== tag; });
        if (cfg.widgetSize) delete cfg.widgetSize[tag];
        if (cfg.widgetHeight) delete cfg.widgetHeight[tag];
        S.s('dashCfg', cfg);
      }
      if (typeof applyDashCfg === 'function') applyDashCfg();
    } catch (e) { }
  }
  function checkLaunches() {
    var L = store('m2028_launched') || {}, dirty = false, fire = [], gone = [];
    countdownWidgets().forEach(function (w) {
      var key = w.id + '|' + w.date, diff = targetOf(w.date) - Date.now();
      if (isNaN(diff) || diff > 0 || cdPending[key]) return;
      var created = /^cw(\d+)$/.test(w.id || '') ? +RegExp.$1 : 0;               /* widget made after its own date → don't launch */
      var real = !(created && created >= targetOf(w.date));
      if (L[key]) { if (real) gone.push(w.id); return; }                          /* launched in an earlier session → just delete it */
      L[key] = Date.now(); dirty = true;
      if (diff > -DAY && real) fire.push({ id: w.id, key: key, title: w.title });
    });
    if (dirty) store('m2028_launched', L);
    gone.forEach(deleteCountdown);
    if (fire.length) {
      fire.forEach(function (f) { cdPending[f.key] = 1; });
      runLaunch(function () { fire.forEach(function (f) { delete cdPending[f.key]; deleteCountdown(f.id); }); }, fire.map(function (f) { return f.title; }));
    }
  }
  setInterval(function () { tickDom(); checkLaunches(); }, 500);

  /* ===================================================================
     PUBLIC: launch / celebrations / hook into the app's milestone flow
     =================================================================== */
  function runLaunch(onEnd, titles) { runStage(RocketScene({ titles: titles || [] }), { aria: 'Rocket launch', onEnd: onEnd }); }
  function showFor(days) {
    if (SHOW[days]) return SHOW[days];
    var keys = Object.keys(SHOW).map(Number).sort(function (a, b) { return a - b; }), k = keys[0];
    keys.forEach(function (x) { if (x <= days) k = x; }); return SHOW[k];
  }
  function metaFor(m) {
    var i = Math.max(0, (m.tier || 1) - 1), pal = (typeof MS_PALETTE !== 'undefined' && MS_PALETTE[i]) || PALETTE_FALLBACK, msgs = typeof MS_MESSAGES !== 'undefined' ? MS_MESSAGES : [];
    return { days: m.days || 1, tier: m.tier || 1, emoji: m.emoji || '🎉', title: (m.label || ('Day ' + m.days)) + '!', msg: msgs[Math.min(i, msgs.length - 1)] || '', c1: pal[0], c2: pal[1] };
  }
  function runMilestone(m, onEnd) {
    var show = showFor(m.days || 1), meta = metaFor(m);
    runStage(PartyScene(show, meta), { aria: meta.title, onEnd: onEnd });
  }
  var _origCelebrate = null;
  function installHooks() {
    if (typeof window.celebrateMilestone !== 'function' || window.celebrateMilestone.__m2028) return;
    _origCelebrate = window.celebrateMilestone;
    var wrapped = function (m) {
      runMilestone(m, function () {            /* after the show, the app's own stats card appears (without its chime) */
        var pc = window.playMilestoneChime; window.playMilestoneChime = function () { };
        try { _origCelebrate(m); } finally { window.playMilestoneChime = pc; }
      });
    };
    wrapped.__m2028 = true; window.celebrateMilestone = wrapped;
  }
  window.m2028Show = { SHOW: SHOW, SONGS: SONGS, status: function () { return Music.cur ? { mode: Music.cur.mode, src: Music.cur.src, why: Music.cur.why, alive: Music.cur.alive } : null; } };   /* read-only info; shows start only from a real milestone or a countdown reaching 00:00 */
  function boot() {
    installHooks();
    try { var cur = calcStreak(), nx = STREAK_MILESTONES.filter(function (m) { return m.days > cur; })[0]; if (nx) setTimeout(function () { resolveSong(SONGS[showFor(nx.days).song]).catch(function () { }); }, 5000); } catch (e) { }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot, 0);

})();

