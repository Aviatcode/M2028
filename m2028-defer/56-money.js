
/* M2028 Money: budgets, spending, income, recurring bills and savings goals. One synced key: "money". */
(function () {
'use strict';
var KEY = 'money';
var MON = ['January','February','March','April','May','June','July','August','September','October','November','December'];
var DEFCATS = ['Food','Transport','Rent & Bills','Shopping','Health','Education','Entertainment','Other'];
var SYMS = ['\u20B9','$','\u20AC','\u00A3','\u00A5'];
var ui = { mode: 'm', y: 0, m: 0, type: 'e', q: '' };
var last = '';

function $(s, r) { return (r || document).querySelector(s); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function pad(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function dim(y, m) { return new Date(y, m + 1, 0).getDate(); }
function ymOf() { return ui.y + '-' + pad(ui.m + 1); }
function note(m) { try { banner(m); } catch (e) {} }

/* ---------- data ---------- */
function load() {
  var d = null; try { d = S.go(KEY, null); } catch (e) {}
  if (!d || typeof d !== 'object' || Array.isArray(d)) d = {};
  if (!Array.isArray(d.tx)) d.tx = [];
  if (!Array.isArray(d.cats) || !d.cats.length) d.cats = DEFCATS.slice();
  if (!d.budgets || typeof d.budgets !== 'object') d.budgets = {};
  if (!Array.isArray(d.rec)) d.rec = [];
  if (!Array.isArray(d.goals)) d.goals = [];
  if (!d.done || typeof d.done !== 'object') d.done = {};
  if (!d.cur) d.cur = '\u20B9';
  return d;
}
function save(d) { try { S.s(KEY, d); } catch (e) {} last = JSON.stringify(S.g(KEY)); try { renderGoalW(); } catch (e) {} }
function money(n) {
  var loc = D0.cur === '\u20B9' ? 'en-IN' : 'en-US';
  var s = Math.abs(n).toLocaleString(loc, { maximumFractionDigits: 2 });
  return (n < 0 ? '-' : '') + D0.cur + s;
}
var D0 = load();

/* recurring items turn into real transactions once their day arrives (deterministic ids: no duplicates across devices) */
function generate(d) {
  var now = new Date(), today = ymd(now), changed = false, cy = now.getFullYear(), cm = now.getMonth();
  d.rec.forEach(function (r) {
    var p = String(r.from || '').split('-'); if (p.length < 2) return;
    var y = +p[0], m = +p[1] - 1, n = 0;
    while ((y < cy || (y === cy && m <= cm)) && n++ < 48) {
      var ym = y + '-' + pad(m + 1), key = r.id + '|' + ym, date = ym + '-' + pad(Math.min(r.day, dim(y, m)));
      if (!d.done[key] && date <= today) {
        d.done[key] = 1;
        d.tx.push({ id: 'r' + r.id + ym.replace('-', ''), d: date, a: r.a, t: r.t, c: r.c, n: r.n || '', r: 1 });
        changed = true;
      }
      m++; if (m > 11) { m = 0; y++; }
    }
  });
  return changed;
}
function sums(list) { var i = 0, e = 0; list.forEach(function (t) { if (t.t === 'i') i += t.a; else e += t.a; }); return { i: i, e: e }; }
function catList(d) {
  var seen = {}, out = [];
  d.cats.forEach(function (c) { if (!seen[c]) { seen[c] = 1; out.push(c); } });
  d.tx.forEach(function (t) { if (t.t !== 'i' && t.c && !seen[t.c]) { seen[t.c] = 1; out.push(t.c); } });
  return out;
}
function opts(list, sel) { return list.map(function (c) { return '<option value="' + esc(c) + '"' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join(''); }

/* ---------- modal helpers ---------- */
function modal(html) {
  var o = document.createElement('div'); o.className = 'mn-ov';
  o.innerHTML = '<div class="mn-dlg" role="dialog" aria-modal="true">' + html + '</div>';
  o.addEventListener('mousedown', function (e) { if (e.target === o) o.close(); });
  o.close = function () { if (o.isConnected) { o.remove(); if (o.onclose) o.onclose(); } };
  document.body.appendChild(o); return o;
}
function form(title, fields, ok, del) {
  return new Promise(function (res) {
    var h = '<h3>' + esc(title) + '</h3>' + fields.map(function (f) {
      var inp = f.type === 'select'
        ? '<select class="inp" data-k="' + f.k + '">' + f.opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(f.v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'
        : '<input class="inp" data-k="' + f.k + '" type="' + (f.type || 'text') + '"' + (f.step ? ' step="' + f.step + '"' : '') + (f.min != null ? ' min="' + f.min + '"' : '') + (f.max != null ? ' max="' + f.max + '"' : '') + ' value="' + esc(f.v == null ? '' : f.v) + '"' + (f.ph ? ' placeholder="' + esc(f.ph) + '"' : '') + ' autocomplete="off">';
      return '<label>' + esc(f.label) + '</label>' + inp;
    }).join('') + '<div class="row">' + (del ? '<button class="btn b-rd sm" data-x="del">' + esc(del) + '</button>' : '') + '<span style="flex:1"></span><button class="btn b-gh" data-x="no">Cancel</button><button class="btn b-ai" data-x="ok">' + esc(ok || 'Save') + '</button></div>';
    var o = modal(h), done = false;
    function fin(v) { if (done) return; done = true; res(v); o.close(); }
    o.onclose = function () { if (!done) { done = true; res(null); } };
    function vals() { var v = {}; o.querySelectorAll('[data-k]').forEach(function (e) { v[e.dataset.k] = e.value; }); return v; }
    o.addEventListener('click', function (e) { var x = e.target.dataset && e.target.dataset.x; if (x === 'ok') fin(vals()); else if (x === 'no') fin(null); else if (x === 'del') fin({ __del: 1 }); });
    o.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); fin(vals()); } if (e.key === 'Escape') fin(null); });
    var f0 = o.querySelector('[data-k]'); if (f0) setTimeout(function () { f0.focus(); }, 30);
  });
}
function amt(v) { var n = Math.round(parseFloat(v) * 100) / 100; return n > 0 && isFinite(n) ? n : 0; }

/* ---------- actions ---------- */
function addTx() {
  var a = amt($('#mn-amt').value);
  if (!a) { note('Enter an amount.'); $('#mn-amt').focus(); return; }
  var d = load(), type = ui.type, date = $('#mn-date').value || ymd(new Date());
  d.tx.push({ id: uid(), d: date, a: a, t: type, c: type === 'i' ? 'Income' : $('#mn-cat').value, n: $('#mn-note').value.trim() });
  save(d); D0 = d;
  $('#mn-amt').value = ''; $('#mn-note').value = '';
  var p = date.split('-'); if (date.slice(0, 7) !== ymOf()) { ui.y = +p[0]; ui.m = +p[1] - 1; }
  render(); var el = $('#mn-amt'); if (el) el.focus();
}
function editTx(id) {
  var d = load(), t = d.tx.filter(function (x) { return x.id === id; })[0]; if (!t) return;
  form('Edit transaction', [
    { k: 't', label: 'Type', type: 'select', v: t.t, opts: [['e', 'Expense'], ['i', 'Income']] },
    { k: 'a', label: 'Amount', type: 'number', step: '0.01', min: 0, v: t.a },
    { k: 'c', label: 'Category (expenses)', type: 'select', v: t.c, opts: catList(d).map(function (c) { return [c, c]; }) },
    { k: 'n', label: 'Note', v: t.n },
    { k: 'd', label: 'Date', type: 'date', v: t.d }
  ], 'Save', 'Delete').then(function (v) {
    if (!v) return;
    var d2 = load();
    if (v.__del) { d2.tx = d2.tx.filter(function (x) { return x.id !== id; }); save(d2); D0 = d2; render(); return; }
    var x = d2.tx.filter(function (z) { return z.id === id; })[0]; if (!x) return;
    var a = amt(v.a); if (!a) { note('Amount must be above zero.'); return; }
    x.t = v.t; x.a = a; x.c = v.t === 'i' ? 'Income' : v.c; x.n = (v.n || '').trim(); x.d = v.d || x.d;
    save(d2); D0 = d2; render();
  });
}
function delTx(id) {
  var d = load(), t = d.tx.filter(function (x) { return x.id === id; })[0]; if (!t) return;
  d.tx = d.tx.filter(function (x) { return x.id !== id; }); save(d); D0 = d; render();
  note('Deleted. Tap to undo.');
  var b = $('#nbar'); if (b) { b.onclick = function () { var d2 = load(); d2.tx.push(t); save(d2); D0 = d2; render(); b.style.display = 'none'; b.onclick = null; }; b.style.cursor = 'pointer'; }
}
function budgetsDlg() {
  var o = modal(''), box = o.firstChild;
  function paint() {
    var d = load(), cats = catList(d);
    box.innerHTML = '<h3>Monthly budgets</h3><div style="font-size:12px;color:var(--m2);margin-bottom:6px">Set a limit per category. Leave empty or 0 for no limit.</div>' +
      cats.map(function (c) { return '<div class="mn-li" data-c="' + esc(c) + '"><span class="t">' + esc(c) + '</span><input class="inp" type="number" min="0" step="1" placeholder="No limit" value="' + (d.budgets[c] || '') + '"><button class="mn-x" data-x="del" title="Remove category">\u00d7</button></div>'; }).join('') +
      '<div class="mn-li"><input class="inp" id="mn-newcat" style="flex:1;width:auto" placeholder="New category"><button class="btn b-gh sm" data-x="add">Add</button></div>' +
      '<div class="row"><span style="flex:1"></span><button class="btn b-ai" data-x="done">Done</button></div>';
  }
  paint(); o.onclose = function () { D0 = load(); render(); };
  box.addEventListener('change', function (e) {
    var li = e.target.closest('.mn-li[data-c]'); if (!li) return;
    var d = load(), v = Math.round(parseFloat(e.target.value) || 0); if (v > 0) d.budgets[li.dataset.c] = v; else delete d.budgets[li.dataset.c]; save(d);
  });
  box.addEventListener('click', function (e) {
    var x = e.target.dataset && e.target.dataset.x; if (!x) return;
    if (x === 'done') return o.close();
    var d = load();
    if (x === 'add') { var v = $('#mn-newcat', box).value.trim().slice(0, 28); if (!v) return; if (catList(d).some(function (c) { return c.toLowerCase() === v.toLowerCase(); })) { note('That category exists.'); return; } d.cats.push(v); save(d); paint(); }
    else if (x === 'del') { var c = e.target.closest('.mn-li').dataset.c; if (!confirm('Remove "' + c + '"? Past transactions keep their category name.')) return; d.cats = d.cats.filter(function (z) { return z !== c; }); delete d.budgets[c]; if (!d.cats.length) d.cats = ['Other']; save(d); paint(); }
  });
  box.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'mn-newcat') { var b = box.querySelector('[data-x="add"]'); b && b.click(); } });
}
function recDlg() {
  var o = modal(''), box = o.firstChild;
  function paint() {
    var d = load(), cats = catList(d);
    box.innerHTML = '<h3>Recurring</h3><div style="font-size:12px;color:var(--m2);margin-bottom:6px">Rent, subscriptions, salary: added to your list automatically on the chosen day each month.</div>' +
      (d.rec.length ? d.rec.map(function (r) { return '<div class="mn-li" data-id="' + r.id + '"><span class="t">' + esc(r.n || r.c) + ' \u00b7 day ' + r.day + '</span><b class="' + (r.t === 'i' ? 'mn-pos' : '') + '" style="font-size:13px">' + (r.t === 'i' ? '+' : '') + money(r.a) + '</b><button class="mn-x" data-x="del" title="Stop">\u00d7</button></div>'; }).join('') : '<div class="mn-empty" style="padding:10px">Nothing recurring yet.</div>') +
      '<label>Add new</label><div class="mn-add"><select class="inp" id="rc-t" style="flex:0 0 110px"><option value="e">Expense</option><option value="i">Income</option></select><input class="inp" id="rc-a" type="number" min="0" step="0.01" placeholder="Amount" style="flex:0 0 100px"><select class="inp" id="rc-c" style="flex:1 1 120px">' + opts(cats) + '</select></div>' +
      '<div class="mn-add" style="margin-top:8px"><input class="inp" id="rc-n" placeholder="Name (e.g. Rent)" style="flex:1 1 140px"><input class="inp" id="rc-d" type="number" min="1" max="31" value="1" style="flex:0 0 80px" title="Day of month"><button class="btn b-ai sm" data-x="add">Add</button></div>' +
      '<div class="row"><span style="flex:1"></span><button class="btn b-gh" data-x="done">Close</button></div>';
  }
  paint(); o.onclose = function () { var d = load(); if (generate(d)) save(d); D0 = d; render(); };
  box.addEventListener('click', function (e) {
    var x = e.target.dataset && e.target.dataset.x; if (!x) return;
    if (x === 'done') return o.close();
    var d = load();
    if (x === 'del') { var id = e.target.closest('.mn-li').dataset.id; d.rec = d.rec.filter(function (r) { return r.id !== id; }); save(d); paint(); }
    else if (x === 'add') {
      var a = amt($('#rc-a', box).value), day = Math.max(1, Math.min(31, parseInt($('#rc-d', box).value, 10) || 1)), t = $('#rc-t', box).value;
      if (!a) { note('Enter an amount.'); return; }
      var n = new Date();
      d.rec.push({ id: uid(), a: a, t: t, c: t === 'i' ? 'Income' : $('#rc-c', box).value, n: $('#rc-n', box).value.trim(), day: day, from: n.getFullYear() + '-' + pad(n.getMonth() + 1) });
      save(d); paint();
    }
  });
}
function goalAdd() {
  form('New savings goal', [{ k: 'n', label: 'Name', ph: 'e.g. Laptop' }, { k: 't', label: 'Target amount', type: 'number', step: '1', min: 1 }, { k: 's', label: 'Already saved (optional)', type: 'number', step: '1', min: 0, v: 0 }], 'Add').then(function (v) {
    if (!v) return; var n = (v.n || '').trim(), t = amt(v.t); if (!n || !t) { note('Give it a name and a target.'); return; }
    var d = load(); d.goals.push({ id: uid(), n: n.slice(0, 40), t: t, s: Math.max(0, amt(v.s) || 0) }); save(d); D0 = d; render();
  });
}
function goalPut(id) {
  var d = load(), g = d.goals.filter(function (x) { return x.id === id; })[0]; if (!g) return;
  form('Add to "' + g.n + '"', [{ k: 'a', label: 'Amount (use a minus to take out)', type: 'number', step: '0.01' }], 'Update').then(function (v) {
    if (!v) return; var n = Math.round(parseFloat(v.a) * 100) / 100; if (!n || !isFinite(n)) return;
    var d2 = load(), g2 = d2.goals.filter(function (x) { return x.id === id; })[0]; if (!g2) return;
    g2.s = Math.max(0, Math.round((g2.s + n) * 100) / 100); save(d2); D0 = d2; render();
  });
}
function goalDel(id) { var d = load(), g = d.goals.filter(function (x) { return x.id === id; })[0]; if (!g || !confirm('Delete goal "' + g.n + '"?')) return; d.goals = d.goals.filter(function (x) { return x.id !== id; }); save(d); D0 = d; render(); }

/* ---------- Home widget: savings goal (circle / bucket that fills up) ---------- */
function gwShape(d, p, pct) {
  var wave = 'M0 0q12.5-5 25 0t25 0t25 0t25 0t25 0t25 0t25 0t25 0V120H0Z';
  if (d.shape === 'bucket') {
    var y = 94 - 70 * p;
    return '<svg class="gw-svg" viewBox="0 0 100 100" role="img" aria-label="' + pct + ' percent saved"><defs><clipPath id="gwClip"><polygon points="14,24 86,24 76,94 24,94"/></clipPath></defs>' +
      '<path d="M18 24C18 2 82 2 82 24" fill="none" stroke="var(--m2)" stroke-width="3" stroke-linecap="round"/>' +
      '<polygon points="14,24 86,24 76,94 24,94" fill="var(--s2)"/>' +
      '<g clip-path="url(#gwClip)"><g class="gw-lvl" style="transform:translateY(' + y + 'px)"><g class="gw-wave2" opacity=".45"><path d="' + wave + '" fill="var(--ai)" transform="translate(-20 -2)"/></g><g class="gw-wave"><path d="' + wave + '" fill="var(--ai)" opacity=".9"/></g></g></g>' +
      '<polygon points="14,24 86,24 76,94 24,94" fill="none" stroke="var(--b2)" stroke-width="3" stroke-linejoin="round"/>' +
      '<text class="gw-pct" x="50" y="66" text-anchor="middle">' + pct + '%</text></svg>';
  }
  var y2 = 96 - 92 * p;
  return '<svg class="gw-svg" viewBox="0 0 100 100" role="img" aria-label="' + pct + ' percent saved"><defs><clipPath id="gwClip"><circle cx="50" cy="50" r="46"/></clipPath></defs>' +
    '<circle cx="50" cy="50" r="46" fill="var(--s2)"/>' +
    '<g clip-path="url(#gwClip)"><g class="gw-lvl" style="transform:translateY(' + y2 + 'px)"><g class="gw-wave2" opacity=".45"><path d="' + wave + '" fill="var(--ai)" transform="translate(-20 -2)"/></g><g class="gw-wave"><path d="' + wave + '" fill="var(--ai)" opacity=".9"/></g></g></g>' +
    '<circle cx="50" cy="50" r="46" fill="none" stroke="var(--b2)" stroke-width="3"/>' +
    '<text class="gw-pct" x="50" y="58" text-anchor="middle">' + pct + '%</text></svg>';
}
function renderGoalW() {
  var host = document.getElementById('goalBody'); if (!host) return;
  try { if (getDashCfg().goal !== true) return; } catch (e) { return; }
  var d = load(); D0 = d;
  var h = '';
  if (!d.goals.length) {
    h = '<div class="gw-top"><span class="gw-t">Savings goal</span></div><div style="font-size:12px;color:var(--m2);padding:6px 0 12px">Saving for something? Set a target, like \u20B96,000 for shoes, and watch it fill up.</div><button class="btn b-ai sm" data-ga="add">+ New goal</button>';
  } else {
    var g = d.goals.filter(function (x) { return x.id === d.pin; })[0] || d.goals[0];
    var done = g.s >= g.t, p = Math.max(0, Math.min(1, g.s / g.t)), pct = done ? 100 : Math.floor(p * 100), left = Math.max(0, g.t - g.s);
    h = '<div class="gw-top"><span class="gw-t">Savings goal</span><button class="btn b-gh sm" data-ga="shape" title="Switch between circle and bucket">' + (d.shape === 'bucket' ? 'Circle' : 'Bucket') + '</button></div>';
    if (d.goals.length > 1) {
      h += '<div class="gw-chips">' + d.goals.map(function (x) { return '<button class="gw-chip' + (x.id === g.id ? ' on' : '') + '" data-ga="pick" data-id="' + x.id + '">' + esc(x.n) + '</button>'; }).join('') + '</div>';
    }
    h += '<div class="gw-row"><div class="gw-vis">' + gwShape(d, p, pct) + '</div><div class="gw-info"><div class="gw-n">' + esc(g.n) + '</div><div class="gw-a">' + money(g.s) + ' saved of ' + money(g.t) + '</div>' +
      '<div class="gw-s"><div><b>' + pct + '%</b><span>filled</span></div><div><b>' + (done ? '\u2713' : money(left)) + '</b><span>' + (done ? 'goal reached' : 'left') + '</span></div></div>' +
      '<div class="gw-btns"><button class="btn b-ai sm" data-ga="put" data-id="' + g.id + '">+ Add money</button><button class="btn b-gh sm" data-ga="add">+ Goal</button></div></div></div>';
  }
  try { m2028Html(host).html = h; } catch (e) { host.innerHTML = h; }
}
window.renderGoalW = renderGoalW;
window.M2028Money = {
  getState: function () {
    var d = load(); D0 = d;
    var ym = new Date().getFullYear() + '-' + pad(new Date().getMonth() + 1);
    var monthTx = d.tx.filter(function (t) { return String(t.d || '').slice(0, 7) === ym; });
    var income = 0, expense = 0;
    monthTx.forEach(function (t) { if (t.t === 'i') income += Number(t.a) || 0; else expense += Number(t.a) || 0; });
    return {
      cur: d.cur,
      shape: d.shape || 'circle',
      pin: d.pin || null,
      categories: d.cats.slice(),
      goals: d.goals.map(function (g) {
        return { id: g.id, name: g.n, target: g.t, saved: g.s, pct: g.t ? Math.min(100, Math.floor((g.s / g.t) * 100)) : 0, pinned: g.id === d.pin };
      }),
      budgets: d.budgets,
      monthIncome: Math.round(income * 100) / 100,
      monthExpense: Math.round(expense * 100) / 100,
      recentTx: d.tx.slice(-10),
      recurring: (d.rec || []).map(function (r) {
        return { id: r.id, type: r.t === 'i' ? 'income' : 'expense', amount: r.a, category: r.c, note: r.n, day: r.day };
      })
    };
  },
  createGoal: function (opts) {
    opts = opts || {};
    var n = String(opts.name || '').trim().slice(0, 40), t = amt(opts.target);
    if (!n || !t) return null;
    var d = load();
    var g = { id: uid(), n: n, t: t, s: Math.max(0, amt(opts.saved) || 0) };
    d.goals.push(g);
    if (opts.pin || !d.pin) d.pin = g.id;
    if (opts.shape === 'bucket' || opts.shape === 'circle') d.shape = opts.shape;
    save(d); D0 = d;
    try {
      var cfg = getDashCfg();
      if (cfg.goal !== true) { cfg.goal = true; _dashPutLast(cfg, 'goal'); S.s('dashCfg', cfg); applyDashCfg(); }
    } catch (e) {}
    try { renderGoalW(); var v = $('#v-money'); if (v && v.classList.contains('on')) render(); } catch (e) {}
    return { id: g.id, name: g.n, target: g.t, saved: g.s };
  },
  updateGoal: function (opts) {
    opts = opts || {};
    var d = load();
    var q = String(opts.name || '').trim().toLowerCase();
    var g = opts.id
      ? d.goals.find(function (x) { return x.id === opts.id; })
      : (q ? d.goals.find(function (x) { return x.n.toLowerCase() === q; }) || d.goals.find(function (x) { return x.n.toLowerCase().indexOf(q) >= 0; }) : (d.goals.find(function (x) { return x.id === d.pin; }) || d.goals[0]));
    if (!g) return null;
    if (typeof opts.addAmount === 'number' && isFinite(opts.addAmount)) g.s = Math.max(0, Math.round((g.s + opts.addAmount) * 100) / 100);
    if (typeof opts.setSaved === 'number' && isFinite(opts.setSaved) && opts.setSaved >= 0) g.s = Math.round(opts.setSaved * 100) / 100;
    if (typeof opts.target === 'number' && isFinite(opts.target) && opts.target > 0) g.t = Math.round(opts.target * 100) / 100;
    if (opts.newName && String(opts.newName).trim()) g.n = String(opts.newName).trim().slice(0, 40);
    if (opts.pin) d.pin = g.id;
    if (opts.shape === 'bucket' || opts.shape === 'circle') d.shape = opts.shape;
    save(d); D0 = d;
    try { renderGoalW(); var v = $('#v-money'); if (v && v.classList.contains('on')) render(); } catch (e) {}
    return { id: g.id, name: g.n, target: g.t, saved: g.s };
  },
  deleteGoal: function (opts) {
    opts = opts || {};
    var d = load(), q = String(opts.name || '').trim().toLowerCase();
    var g = opts.id ? d.goals.find(function (x) { return x.id === opts.id; }) : (q ? d.goals.find(function (x) { return x.n.toLowerCase().indexOf(q) >= 0; }) : null);
    if (!g) return null;
    d.goals = d.goals.filter(function (x) { return x.id !== g.id; });
    if (d.pin === g.id) d.pin = d.goals[0] ? d.goals[0].id : null;
    save(d); D0 = d;
    try { renderGoalW(); var v = $('#v-money'); if (v && v.classList.contains('on')) render(); } catch (e) {}
    return { id: g.id, name: g.n };
  },
  addTx: function (opts) {
    opts = opts || {};
    var a = amt(opts.amount); if (!a) return null;
    var d = load(), t = String(opts.type || 'expense').toLowerCase().indexOf('in') === 0 || opts.type === 'i' ? 'i' : 'e';
    var rawCat = String(opts.category || '').trim();
    var matched = rawCat ? d.cats.find(function (c) { return c.toLowerCase() === rawCat.toLowerCase(); }) : null;
    var cat = t === 'i' ? 'Income' : (matched || (rawCat ? 'Other' : (d.cats[0] || 'Other')));
    var note = String(opts.note || '').trim() || (!matched && rawCat && rawCat.toLowerCase() !== 'other' && rawCat.toLowerCase() !== 'income' ? rawCat : '');
    var item = { id: uid(), d: String(opts.date || '').trim() || ymd(new Date()), a: a, t: t, c: cat, n: note.slice(0, 120) };
    d.tx.push(item); save(d); D0 = d;
    try { var v = $('#v-money'); if (v && v.classList.contains('on')) render(); } catch (e) {}
    return item;
  },
  setBudget: function (opts) {
    opts = opts || {};
    var d = load(), cat = String(opts.category || '').trim(), a = Math.max(0, Math.round(Number(opts.amount) * 100) / 100);
    if (!cat || !isFinite(a)) return null;
    var matchCat = d.cats.find(function (c) { return c.toLowerCase() === cat.toLowerCase(); }) || cat;
    if (a === 0) delete d.budgets[matchCat]; else d.budgets[matchCat] = a;
    save(d); D0 = d;
    try { var v = $('#v-money'); if (v && v.classList.contains('on')) render(); } catch (e) {}
    return { category: matchCat, amount: a };
  },
  setShape: function (shape) {
    if (shape !== 'bucket' && shape !== 'circle') return null;
    var d = load(); d.shape = shape; save(d); D0 = d;
    try { renderGoalW(); var v = $('#v-money'); if (v && v.classList.contains('on')) render(); } catch (e) {}
    return shape;
  },
  setCurrency: function (cur) {
    var s = String(cur || '').trim().slice(0, 6);
    if (!s) return null;
    var d = load(); d.cur = s; save(d); D0 = d;
    try { renderGoalW(); var v = $('#v-money'); if (v && v.classList.contains('on')) render(); } catch (e) {}
    return s;
  },
  addCategory: function (name) {
    var cat = String(name || '').trim().slice(0, 28);
    if (!cat) return null;
    var d = load();
    var existing = d.cats.find(function (c) { return c.toLowerCase() === cat.toLowerCase(); });
    if (!existing) { d.cats.push(cat); save(d); D0 = d; existing = cat; }
    try { var v = $('#v-money'); if (v && v.classList.contains('on')) render(); } catch (e) {}
    return existing;
  },
  deleteTx: function (opts) {
    opts = opts || {};
    var d = load(), q = String(opts.note || opts.category || '').trim().toLowerCase(), a = Number(opts.amount);
    var idx = -1;
    if (opts.id) idx = d.tx.findIndex(function (x) { return x.id === opts.id; });
    else {
      for (var i = d.tx.length - 1; i >= 0; i--) {
        var x = d.tx[i];
        if (opts.date && x.d !== opts.date) continue;
        if (a > 0 && Math.abs(Number(x.a) - a) > 0.01) continue;
        if (q && (String(x.n || '') + ' ' + String(x.c || '')).toLowerCase().indexOf(q) < 0) continue;
        idx = i; break;
      }
    }
    if (idx < 0) return null;
    var removed = d.tx.splice(idx, 1)[0];
    save(d); D0 = d;
    try { var v = $('#v-money'); if (v && v.classList.contains('on')) render(); } catch (e) {}
    return removed;
  },
  addRecurring: function (opts) {
    opts = opts || {};
    var a = amt(opts.amount); if (!a) return null;
    var d = load(), t = String(opts.type || 'expense').toLowerCase().indexOf('in') === 0 || opts.type === 'i' ? 'i' : 'e';
    var rawCat = String(opts.category || '').trim();
    var matched = rawCat ? d.cats.find(function (c) { return c.toLowerCase() === rawCat.toLowerCase(); }) : null;
    var cat = t === 'i' ? 'Income' : (matched || (rawCat ? 'Other' : (d.cats[0] || 'Other')));
    var note = String(opts.note || '').trim() || (!matched && rawCat && rawCat.toLowerCase() !== 'other' && rawCat.toLowerCase() !== 'income' ? rawCat : '');
    var day = Math.max(1, Math.min(31, Math.round(Number(opts.day) || 1)));
    var n = new Date();
    var rec = { id: uid(), a: a, t: t, c: cat, n: note.slice(0, 80), day: day, from: n.getFullYear() + '-' + pad(n.getMonth() + 1) };
    d.rec.push(rec);
    if (typeof generate === 'function') generate(d);
    save(d); D0 = d;
    try { var v = $('#v-money'); if (v && v.classList.contains('on')) render(); } catch (e) {}
    return rec;
  },
  deleteRecurring: function (opts) {
    opts = opts || {};
    var d = load(), q = String(opts.note || opts.category || '').trim().toLowerCase();
    var hit = opts.id
      ? (d.rec || []).find(function (r) { return r.id === opts.id; })
      : (q ? (d.rec || []).find(function (r) { return (String(r.n || '') + ' ' + String(r.c || '')).toLowerCase().indexOf(q) >= 0; }) : null);
    if (!hit) return null;
    d.rec = (d.rec || []).filter(function (r) { return r.id !== hit.id; });
    save(d); D0 = d;
    try { var v = $('#v-money'); if (v && v.classList.contains('on')) render(); } catch (e) {}
    return hit;
  }
};
function bindGoalW() {
  var w = document.getElementById('dw-goal'); if (!w) return;
  w.addEventListener('click', function (e) {
    var b = e.target.closest('[data-ga]'); if (!b) return; var a = b.dataset.ga;
    if (a === 'put') goalPut(b.dataset.id);
    else if (a === 'add') goalAdd();
    else if (a === 'pick') { var d = load(); d.pin = b.dataset.id; save(d); }
    else if (a === 'shape') { var d2 = load(); d2.shape = d2.shape === 'bucket' ? 'circle' : 'bucket'; save(d2); }
  });
}
function exportCsv() {
  var d = load(), rows = [['Date', 'Type', 'Category', 'Note', 'Amount']];
  d.tx.slice().sort(function (a, b) { return a.d < b.d ? -1 : 1; }).forEach(function (t) { rows.push([t.d, t.t === 'i' ? 'Income' : 'Expense', t.c, t.n, t.a]); });
  var csv = rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\n');
  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'm2028-money.csv';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
}

/* ---------- render ---------- */
function monthView(d) {
  var ym = ymOf(), list = d.tx.filter(function (t) { return t.d.slice(0, 7) === ym; }), s = sums(list), left = s.i - s.e;
  var cats = catList(d), spent = {}, totB = 0;
  list.forEach(function (t) { if (t.t !== 'i') spent[t.c] = (spent[t.c] || 0) + t.a; });
  cats.forEach(function (c) { totB += d.budgets[c] || 0; });
  var now = new Date(), isCur = ym === now.getFullYear() + '-' + pad(now.getMonth() + 1);
  var daysLeft = isCur ? dim(ui.y, ui.m) - now.getDate() + 1 : 0, perDay = (isCur && totB > 0 && totB > s.e) ? (totB - s.e) / daysLeft : 0;
  var h = '<div class="mn-stats"><div class="card mn-stat"><div class="l">Income</div><div class="v mn-pos">' + money(s.i) + '</div></div>' +
    '<div class="card mn-stat"><div class="l">Spent</div><div class="v">' + money(s.e) + '</div></div>' +
    '<div class="card mn-stat"><div class="l">Left</div><div class="v ' + (left < 0 ? 'mn-neg' : '') + '">' + money(left) + '</div>' + (perDay ? '<div class="s">' + money(perDay) + '/day of budget left</div>' : '') + '</div></div>';
  if (totB > 0) { var p = Math.round(s.e / totB * 100); h += '<div class="card mn-big"><div class="r"><span>Monthly budget</span><b class="' + (s.e > totB ? 'mn-neg' : '') + '">' + money(s.e) + ' of ' + money(totB) + '</b></div><div class="pt"><div class="pf ' + (p >= 100 ? 'over' : p >= 80 ? 'hot' : '') + '" style="width:' + Math.min(100, p) + '%;' + (p >= 100 ? 'background:var(--rd)' : p >= 80 ? 'background:var(--bd)' : 'background:var(--ai)') + '"></div></div></div>'; }
  h += '<div class="card"><div class="mn-seg" style="margin-bottom:10px"><button data-a="type" data-t="e" class="' + (ui.type === 'e' ? 'on' : '') + '">Expense</button><button data-a="type" data-t="i" class="' + (ui.type === 'i' ? 'on' : '') + '">Income</button></div>' +
    '<div class="mn-add"><input class="inp" id="mn-amt" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Amount">' + (ui.type === 'e' ? '<select class="inp" id="mn-cat">' + opts(cats) + '</select>' : '') +
    '<input class="inp" id="mn-note" placeholder="Note (optional)" maxlength="80"><input class="inp" id="mn-date" type="date" value="' + (isCur ? ymd(now) : ym + '-01') + '"><button class="btn b-ai" data-a="add">Add</button></div></div>';
  /* transactions */
  var q = ui.q.trim().toLowerCase(), shown = list.filter(function (t) { return !q || (t.n + ' ' + t.c).toLowerCase().indexOf(q) > -1; });
  shown.sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : (a.id < b.id ? 1 : -1); });
  var tx = '<div class="mn-h"><span>Transactions</span><input class="inp" id="mn-q" style="width:150px;padding:5px 10px;font-size:12px" placeholder="Search" value="' + esc(ui.q) + '"></div>', cur = '';
  if (!shown.length) tx += '<div class="mn-empty">' + (q ? 'Nothing matches.' : 'No transactions this month yet.') + '</div>';
  shown.forEach(function (t) {
    if (t.d !== cur) {
      cur = t.d; var dd = shown.filter(function (z) { return z.d === cur; }), ds = sums(dd), dt = new Date(cur + 'T12:00:00');
      tx += '<div class="mn-day"><span>' + dt.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) + '</span><span>' + (ds.e ? '\u2212' + money(ds.e) : '') + '</span></div>';
    }
    tx += '<div class="mn-tx" data-a="edit" data-id="' + t.id + '"><div class="m"><div class="n">' + esc(t.n || t.c) + (t.r ? ' <span style="font-size:10px;color:var(--m2)">\u00b7 recurring</span>' : '') + '</div><div class="c">' + esc(t.c) + '</div></div><div class="a ' + (t.t === 'i' ? 'mn-pos' : '') + '">' + (t.t === 'i' ? '+' : '\u2212') + money(t.a) + '</div><button class="mn-x" data-a="del" data-id="' + t.id + '" title="Delete">\u00d7</button></div>';
  });
  /* categories */
  var rows = cats.filter(function (c) { return (d.budgets[c] || 0) > 0 || spent[c]; }).sort(function (a, b) { return (spent[b] || 0) - (spent[a] || 0); });
  var cs = '<div class="mn-h"><span>By category</span><button class="btn b-gh sm" data-a="budgets">Budgets</button></div>';
  if (!rows.length) cs += '<div class="mn-empty">Nothing to show yet. Set a budget to track limits.</div>';
  rows.forEach(function (c) {
    var sp = spent[c] || 0, b = d.budgets[c] || 0, p = b ? Math.round(sp / b * 100) : 0;
    cs += '<div class="mn-cr"><div class="r"><span>' + esc(c) + '</span><span>' + money(sp) + (b ? ' / ' + money(b) : '') + '</span></div>' + (b ? '<div class="pt"><div class="pf ' + (p >= 100 ? 'over' : p >= 80 ? 'hot' : '') + '" style="width:' + Math.min(100, p) + '%;' + (p >= 100 ? 'background:var(--rd)' : p >= 80 ? 'background:var(--bd)' : 'background:var(--ai)') + '"></div></div>' : '') + '</div>';
  });
  /* goals */
  var gs = '<div class="mn-h"><span>Savings goals</span><button class="btn b-gh sm" data-a="goal">+ Goal</button></div>';
  if (!d.goals.length) gs += '<div class="mn-empty">Saving for something? Add a goal.</div>';
  d.goals.forEach(function (g) {
    var p = Math.min(100, Math.round(g.s / g.t * 100));
    gs += '<div class="mn-cr"><div class="r"><span>' + esc(g.n) + '</span><span>' + money(g.s) + ' / ' + money(g.t) + '</span></div><div class="pt"><div class="pf" style="width:' + p + '%;background:var(--ai)"></div></div><div style="display:flex;gap:6px;margin-top:6px;align-items:center"><span style="font-size:11px;color:var(--m2);flex:1">' + (g.s >= g.t ? 'Goal reached' : money(g.t - g.s) + ' to go') + '</span><button class="btn b-gh sm" data-a="gput" data-id="' + g.id + '">+ Add</button><button class="mn-x" data-a="gdel" data-id="' + g.id + '" title="Delete goal">\u00d7</button></div></div>';
  });
  return h + '<div class="mn-grid"><div class="card">' + tx + '</div><div><div class="card">' + cs + '</div><div class="card">' + gs + '</div></div></div>';
}
function yearView(d) {
  var yy = String(ui.y), list = d.tx.filter(function (t) { return t.d.slice(0, 4) === yy; }), s = sums(list), saved = s.i - s.e;
  var now = new Date(), months = ui.y === now.getFullYear() ? now.getMonth() + 1 : 12, per = []; for (var i = 0; i < 12; i++) per.push({ i: 0, e: 0 });
  list.forEach(function (t) { var m = +t.d.slice(5, 7) - 1; if (t.t === 'i') per[m].i += t.a; else per[m].e += t.a; });
  var mx = Math.max.apply(null, per.map(function (p) { return Math.max(p.i, p.e); }).concat([1])), spent = {};
  list.forEach(function (t) { if (t.t !== 'i') spent[t.c] = (spent[t.c] || 0) + t.a; });
  var h = '<div class="mn-stats"><div class="card mn-stat"><div class="l">Income</div><div class="v mn-pos">' + money(s.i) + '</div></div><div class="card mn-stat"><div class="l">Spent</div><div class="v">' + money(s.e) + '</div><div class="s">' + money(s.e / months) + ' / month</div></div><div class="card mn-stat"><div class="l">Saved</div><div class="v ' + (saved < 0 ? 'mn-neg' : '') + '">' + money(saved) + '</div>' + (s.i > 0 ? '<div class="s">' + Math.round(saved / s.i * 100) + '% of income</div>' : '') + '</div></div>';
  var t1 = '<div class="mn-h"><span>Month by month</span></div><div class="mn-yr h"><span>Month</span><span></span><span class="num">In</span><span class="num">Out</span><span class="num">Net</span></div>';
  per.forEach(function (p, m) {
    var net = p.i - p.e, has = p.i || p.e;
    t1 += '<div class="mn-yr" data-a="gom" data-m="' + m + '" style="cursor:pointer"><span>' + MON[m].slice(0, 3) + '</span><span><div class="pt" style="margin:0"><div class="pf" style="width:' + Math.round(p.e / mx * 100) + '%;background:var(--ai)"></div></div></span><span class="num">' + (has ? money(p.i) : '\u2013') + '</span><span class="num">' + (has ? money(p.e) : '\u2013') + '</span><span class="num ' + (net < 0 ? 'mn-neg' : '') + '">' + (has ? money(net) : '\u2013') + '</span></div>';
  });
  var cats = Object.keys(spent).sort(function (a, b) { return spent[b] - spent[a]; }), c2 = '<div class="mn-h"><span>Where it went</span></div>';
  if (!cats.length) c2 += '<div class="mn-empty">No spending logged this year.</div>';
  cats.forEach(function (c) { var p = Math.round(spent[c] / s.e * 100); c2 += '<div class="mn-cr"><div class="r"><span>' + esc(c) + '</span><span>' + money(spent[c]) + ' \u00b7 ' + p + '%</span></div><div class="pt"><div class="pf" style="width:' + p + '%;background:var(--ai)"></div></div></div>'; });
  return h + '<div class="mn-grid"><div class="card">' + t1 + '</div><div class="card">' + c2 + '</div></div>';
}
function render() {
  var v = $('#v-money'); if (!v) return;
  var keep = {}, ae = document.activeElement, fid = ae && ae.id && v.contains(ae) ? ae.id : null, sel = null;
  ['mn-amt', 'mn-note', 'mn-date', 'mn-cat', 'mn-q'].forEach(function (id) { var e = document.getElementById(id); if (e) keep[id] = e.value; });
  if (fid && ae.setSelectionRange) { try { sel = [ae.selectionStart, ae.selectionEnd]; } catch (e) {} }
  var d = load(); if (generate(d)) save(d); D0 = d;
  var title = ui.mode === 'm' ? MON[ui.m] + ' ' + ui.y : String(ui.y);
  v.innerHTML = '<div class="ph"><div class="ph-t">Money</div><div class="ph-s">Budget, spending and savings in one place</div></div>' +
    '<div class="mn-bar"><div class="mn-nav"><button class="mn-nb" data-a="prev" aria-label="Previous">\u2039</button><div class="mn-ml">' + title + '</div><button class="mn-nb" data-a="next" aria-label="Next">\u203a</button></div>' +
    '<div class="mn-seg"><button data-a="mode" data-m="m" class="' + (ui.mode === 'm' ? 'on' : '') + '">Month</button><button data-a="mode" data-m="y" class="' + (ui.mode === 'y' ? 'on' : '') + '">Year</button></div><span class="mn-sp"></span>' +
    '<button class="mn-pill" data-a="rec">Recurring</button><button class="mn-pill" data-a="csv">Export</button><select class="mn-pill" data-a="cur" aria-label="Currency">' + SYMS.map(function (s) { return '<option' + (s === d.cur ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div>' +
    (ui.mode === 'm' ? monthView(d) : yearView(d));
  Object.keys(keep).forEach(function (id) { var e = document.getElementById(id); if (e) e.value = keep[id]; });
  if (fid) { var f = document.getElementById(fid); if (f) { f.focus(); if (sel && f.setSelectionRange) { try { f.setSelectionRange(sel[0], sel[1]); } catch (e) {} } } }
  last = JSON.stringify(S.g(KEY));
}
function step(n) {
  if (ui.mode === 'm') { ui.m += n; if (ui.m > 11) { ui.m = 0; ui.y++; } if (ui.m < 0) { ui.m = 11; ui.y--; } } else ui.y += n;
  render();
}

function bind() {
  var v = $('#v-money');
  v.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b || b.tagName === 'SELECT') return; var a = b.dataset.a;
    if (a === 'del') { e.stopPropagation(); delTx(b.dataset.id); return; }
    if (a === 'prev') step(-1); else if (a === 'next') step(1);
    else if (a === 'mode') { ui.mode = b.dataset.m; render(); }
    else if (a === 'type') { ui.type = b.dataset.t; render(); }
    else if (a === 'add') addTx();
    else if (a === 'edit') editTx(b.dataset.id);
    else if (a === 'budgets') budgetsDlg();
    else if (a === 'rec') recDlg();
    else if (a === 'csv') exportCsv();
    else if (a === 'goal') goalAdd();
    else if (a === 'gput') goalPut(b.dataset.id);
    else if (a === 'gdel') goalDel(b.dataset.id);
    else if (a === 'gom') { ui.m = +b.dataset.m; ui.mode = 'm'; render(); }
  });
  v.addEventListener('change', function (e) { if (e.target.dataset && e.target.dataset.a === 'cur') { var d = load(); d.cur = e.target.value; save(d); D0 = d; render(); } });
  v.addEventListener('input', function (e) { if (e.target.id === 'mn-q') { ui.q = e.target.value; clearTimeout(bind.t); bind.t = setTimeout(render, 180); } });
  v.addEventListener('keydown', function (e) { if (e.key === 'Enter' && /^mn-(amt|note|date)$/.test(e.target.id)) { e.preventDefault(); addTx(); } });
}

function integrate() {
  if (!$('#v-money')) { var host = document.getElementById('v-pomo'); var v = document.createElement('div'); v.id = 'v-money'; v.className = 'vw'; host.parentNode.appendChild(v); }
  try {
    var ico = '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:inline-block;vertical-align:-.2em"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><path d="M4 7.5V17a2 2 0 0 0 2 2h12.5a1.5 1.5 0 0 0 1.500-1.500v-8A1.500 1.500 0 0 0 18.500 8H6.500A2.500 2.500 0 0 1 4 7.500z"/><circle cx="16" cy="13.500" r="1.100" fill="currentColor" stroke="none"/></svg>';
    if (!NAV_TABS.some(function (t) { return t.id === 'money'; })) NAV_TABS.splice(4, 0, { id: 'money', label: 'Money', get icon() { var pk = document.body && document.body.classList.contains('pink'), st = true; try { st = S.go('stickers', true) !== false; } catch (e) {} return pk && st ? '💰' : ico; }, group: 'Track', primary: false, shortLabel: 'Money' });
    var sv = window.showV;
    if (!sv.__mn) { var w = function (id) { var r = sv.apply(this, arguments); if (id === 'money') render(); return r; }; w.__mn = 1; window.showV = w; }
    var gk = window.getAllKeys;
    if (typeof gk === 'function' && !gk.__mn) { var w2 = function () { var a = gk.apply(this, arguments); if (a.indexOf(KEY) < 0) a.push(KEY); return a; }; w2.__mn = 1; getAllKeys = w2; }
    renderNavAll();
  } catch (e) { console.warn('Money integration failed', e); }
}
function boot() {
  var n = new Date(); ui.y = n.getFullYear(); ui.m = n.getMonth();
  integrate(); bind(); bindGoalW();
  var _rd = window.renderDash;
  if (typeof _rd === 'function' && !_rd.__gw) { var rw = function () { var r = _rd.apply(this, arguments); try { renderGoalW(); } catch (e) {} return r; }; rw.__gw = 1; window.renderDash = rw; }
  try { renderGoalW(); } catch (e) {}
  setInterval(function () { if (!document.hidden) renderGoalW(); }, 3000);
  setInterval(function () {   /* pick up edits that arrive from another device */
    var v = $('#v-money'); if (!v || !v.classList.contains('on') || document.hidden || document.querySelector('.mn-ov')) return;
    var a = document.activeElement; if (a && v.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) return;
    if (JSON.stringify(S.g(KEY)) !== last) render();
  }, 3000);
  setInterval(function () { var d = load(); if (d.rec.length && generate(d)) { save(d); D0 = d; var v = $('#v-money'); if (v && v.classList.contains('on')) render(); } }, 3600000);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
