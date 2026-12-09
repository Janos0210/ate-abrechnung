/* TE - Abrechnung · App-Logik (offline, Daten nur lokal auf dem Gerät) */
{
'use strict';
const VERSION = '1.1.0';
const KEY = 'te-abrechnung:v1';
const TE_MIN = 90;          // 1 Trainingseinheit = 90 Minuten
const LOOKBACK = 8;         // Wochen für „Nachtragen“

// ---------- Stammdaten ----------
const QUALS = [
  { id: 'a', lvl: 1, name: 'Assistenz', sub: 'ohne Nachweis', full: 'Assistenz ohne Nachweis' },
  { id: 'b', lvl: 2, name: 'Assistenz', sub: 'mit Nachweis', full: 'Assistenz mit Nachweis' },
  { id: 'c', lvl: 3, name: 'Übungsleiter', sub: 'Stufe 3', full: 'Übungsleiter' },
  { id: 'd', lvl: 4, name: 'Trainer', sub: 'Stufe 4', full: 'Trainer' }
];
const Q = id => QUALS.find(q => q.id === id) || QUALS[2];
const TYPES = {
  di: { wd: 2, name: 'Dienstag', adv: 'dienstags', title: 'Lauftraining', ph: 'z. B. 6 × 1000 m, 2 min Trabpause' },
  do: { wd: 4, name: 'Donnerstag', adv: 'donnerstags', title: 'Kraft & Koordination', ph: 'z. B. Zirkel mit 8 Stationen, Pendelstaffel' }
};
const DEFAULTS = () => ({
  ver: 2, name: '', address: '', club: 'Bernauer Lauffreunde', group: '',
  qual: 'c', rates: { a: 12, b: 15, c: 18, d: 20 },
  holder: '', iban: '', bic: '', bank: '',
  catalog: {
    di: [{ l: 'Intervalltraining', d: true }, { l: 'Lauf-ABC / Koordination' }, { l: 'Laufspezifische Kraft' },
      { l: 'Tempodauerlauf' }, { l: 'Fahrtspiel' }, { l: 'Berg- / Hügelläufe' }],
    do: [{ l: 'Allgemeines Krafttraining', d: true }, { l: 'Koordinationstraining', d: true }, { l: 'Staffelspiele' },
      { l: 'Kleine Spiele' }, { l: 'Stabilisation / Rumpf' }, { l: 'Beweglichkeit' }]
  },
  lastBackup: null
});

// ---------- Zustand ----------
let S = DEFAULTS(), E = [];
let view = 'home', mode = 'one', draft = null, bulk = null, bill = null, profDay = 'di', layerEl;

// Daten aus älteren Versionen übernehmen
function normalize(settings, entries) {
  const s = Object.assign(DEFAULTS(), settings || {});
  if (!settings || !settings.ver || settings.ver < 2) s.rates = DEFAULTS().rates; // Vergütung jetzt je TE
  s.rates = Object.assign(DEFAULTS().rates, s.rates || {});
  s.catalog = Object.assign(DEFAULTS().catalog, s.catalog || {});
  s.ver = 2; delete s.basis; delete s.dur; delete s.ratesOk;
  const e = (Array.isArray(entries) ? entries : []).filter(x => x && x.id && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && TYPES[x.type]).map(x => {
    const y = Object.assign({}, x);
    if (!(y.n >= 1)) y.n = Math.max(1, Math.round((y.dur || TE_MIN) / TE_MIN));
    delete y.dur;
    if (y.billed) { delete y.billed.basis; if (!(y.billed.amount >= 0)) y.billed.amount = r2(y.billed.rate * y.n); }
    return y;
  });
  return { s, e };
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const d = JSON.parse(raw), n = normalize(d.settings, d.entries); S = n.s; E = n.e; }
  } catch (err) { console.warn('Laden fehlgeschlagen', err); }
}
let saveTimer;
function persist(now) {
  clearTimeout(saveTimer);
  const run = () => { try { localStorage.setItem(KEY, JSON.stringify({ v: 2, settings: S, entries: E })); } catch (err) { toast('Speichern nicht möglich – Speicher voll?'); } };
  if (now === false) saveTimer = setTimeout(run, 250); else run();
}

// ---------- Helfer ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = x => String(x).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WDL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const dmy = d => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
const dm = d => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`;
const fEUR = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const fNum = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const f2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eur = v => fEUR.format(v || 0);
const hrs = te => fNum.format(te * TE_MIN / 60) + ' Std.';
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
const sum = a => a.reduce((s, v) => s + v, 0);
const teTxt = n => `${fNum.format(n)} TE`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const num = s => { const v = parseFloat(String(s).replace(/\s/g, '').replace(/\./g, '').replace(',', '.')); return isFinite(v) ? v : NaN; };

const icon = {
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
  minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M12 11v6M9 14l3 3 3-3"/></svg>',
  done: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v8h14v-8"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M8 11l4 4 4-4"/><path d="M5 12v8h14v-8"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 8v4l3 2"/></svg>'
};

// ---------- Fachlogik ----------
const effQual = e => (e.billed ? e.billed.qual : (e.qual || S.qual));
const effRate = e => (e.billed ? e.billed.rate : (S.rates[effQual(e)] || 0));
const amountOf = e => (e.billed ? e.billed.amount : r2(effRate(e) * e.n));
const isAbw = e => parse(e.date).getDay() !== TYPES[e.type].wd;   // abweichender Termin
const contentOf = e => [(e.items || []).join(', '), (e.custom || '').trim()].filter(Boolean).join(' · ');
const defaultsFor = t => S.catalog[t].filter(c => c.d).map(c => c.l);
const byDateAsc = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.created || 0) - (b.created || 0));
const typeOfDay = wd => Object.keys(TYPES).find(k => TYPES[k].wd === wd);
const hasEntry = ds => E.some(e => e.date === ds);

// letzter (oder heutiger) Trainingstag des Typs
function lastDay(t, ref = today()) { return addDays(ref, -((ref.getDay() - TYPES[t].wd + 7) % 7)); }
// Trainingstag in derselben Woche wie ref, nicht in der Zukunft
function snapDay(t, ref) {
  const mon = addDays(ref, -((ref.getDay() + 6) % 7));
  let d = addDays(mon, TYPES[t].wd - 1);
  if (d > today() && ref <= today()) d = addDays(d, -7);
  return d;
}
// reguläre Trainingstage (Di/Do) ohne Eintrag, neueste zuerst
function openDates(weeks) {
  const out = [], t = today(), start = addDays(t, -weeks * 7);
  for (let d = new Date(t); d >= start; d = addDays(d, -1)) {
    const k = typeOfDay(d.getDay());
    if (k && !hasEntry(iso(d))) out.push({ date: iso(d), type: k });
  }
  return out;
}
// Standard: letzter Dienstag. Ist der schon erfasst, der Donnerstag danach – sonst der nächste Dienstag.
function newDraft() {
  let t = 'di', d = lastDay('di');
  if (hasEntry(iso(d))) {
    const th = lastDay('do');
    if (th > d && !hasEntry(iso(th))) { t = 'do'; d = th; } else d = addDays(d, 7);
  }
  return { id: null, type: t, date: iso(d), items: defaultsFor(t), custom: '', n: 1, qual: null, free: false, addCat: false, showQual: false };
}
function newBulk(weeks = LOOKBACK) {
  const list = openDates(weeks);
  const latest = E.reduce((m, e) => (e.date > m ? e.date : m), '');
  const sel = new Set(list.filter(c => c.type === 'di' && c.date > latest).map(c => c.date));
  return { weeks, sel };
}

function ibanClean(s) { return String(s || '').replace(/\s+/g, '').toUpperCase(); }
function ibanFmt(s) { return ibanClean(s).replace(/(.{4})/g, '$1 ').trim(); }
function ibanOk(s) {
  const v = ibanClean(s);
  if (!v) return null;
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(v)) return false;
  if (v.startsWith('DE') && v.length !== 22) return false;
  let rem = 0;
  for (const ch of v.slice(4) + v.slice(0, 4)) {
    const s = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const dg of s) rem = (rem * 10 + Number(dg)) % 97;
  }
  return rem === 1;
}
function missing() {
  const m = [];
  if (!S.name.trim()) m.push('Name');
  if (ibanOk(S.iban) !== true) m.push(S.iban ? 'gültige IBAN' : 'IBAN');
  return m;
}

// ---------- Navigation ----------
function go(v, opts = {}) {
  if (view === 'entry' && v !== 'entry' && draft && draft.id) draft = null; // Bearbeitung verwerfen, neue Entwürfe behalten
  if (v === 'entry') {
    if (opts.mode) mode = opts.mode;
    if (!draft || opts.fresh) draft = newDraft();
    if (mode === 'bulk' && (!bulk || opts.fresh)) bulk = newBulk();
  }
  view = v;
  document.querySelectorAll('.view').forEach(el => el.classList.toggle('on', el.id === 'v-' + v));
  document.querySelectorAll('.tab').forEach(t => { if (t.dataset.go === v) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); });
  render();
  if (!opts.keepScroll) window.scrollTo(0, 0);
}
function render() {
  if (view === 'home') renderHome();
  else if (view === 'entry') { if (!draft) draft = newDraft(); renderEntry(); }
  else if (view === 'bill') renderBill();
  else if (view === 'prof') renderProf();
}

// ---------- Übersicht ----------
function itemRow(e) {
  const dt = parse(e.date), t = TYPES[e.type], abw = isAbw(e);
  return `<button class="item" data-edit="${esc(e.id)}">
    <span class="date${abw ? ' abw' : ''}"><i>${WD[dt.getDay()]}</i><b>${pad(dt.getDate())}</b></span>
    <span><span class="t">${esc(t.title)}${abw ? ' <span class="tag abw">abweichend</span>' : ''}${e.billed ? ' <span class="tag ok">abgerechnet</span>' : ''}</span><span class="c">${esc(contentOf(e) || '–')}</span></span>
    <span class="a num">${eur(amountOf(e))}<small>${teTxt(e.n)}</small></span></button>`;
}
function renderHome() {
  const open = E.filter(e => !e.billed);
  const miss = missing(), d = newDraft(), gaps = newBulk().sel.size; // vermutlich fehlende Dienstage
  let h = `<div class="hero">
    <div class="k">Offener Betrag</div>
    <img src="emblem.webp" alt="" width="64" height="64">
    <div class="v">${eur(sum(open.map(amountOf)))}</div>
    <div class="s">${open.length ? `${teTxt(sum(open.map(e => e.n)))} · ${hrs(sum(open.map(e => e.n)))} · noch nicht abgerechnet` : E.length ? 'Alles abgerechnet – keine offenen Einheiten.' : 'Noch keine Einheiten erfasst.'}</div>
  </div>
  <div class="cta stack">
    <button class="btn primary block" data-act="new">${icon.plus}<span>Einheit erfassen <span class="sub">· ${WD[parse(d.date).getDay()]} ${dm(parse(d.date))}</span></span></button>
    <div class="btns">
      <button class="btn" data-act="bulk">${icon.back}Nachtragen${gaps ? ` <span class="badge">${gaps}</span>` : ''}</button>
      <button class="btn" data-act="to-bill"${open.length ? '' : ' disabled'}>Abrechnen</button>
    </div>
  </div>`;
  if (miss.length) {
    h += `<div class="card setup" style="margin-top:16px"><b>Profil vervollständigen</b>
      <div class="small muted">Für die Abrechnung fehlt noch:</div>
      <ul class="small">${miss.map(m => `<li>${esc(m)}</li>`).join('')}</ul>
      <button class="btn dark" data-go="prof">Zum Profil</button></div>`;
  }
  const old = S.lastBackup ? (today() - parse(S.lastBackup)) / 864e5 : Infinity;
  if (E.length >= 4 && old > 30) {
    h += `<div class="card" style="margin-top:12px"><div class="row"><div class="grow"><b>Datensicherung</b><div class="small muted">${S.lastBackup ? `Letzte Sicherung am ${dmy(parse(S.lastBackup))}.` : 'Noch keine Sicherung erstellt.'} Die Daten liegen nur auf diesem Gerät.</div></div>
      <button class="btn" data-act="backup">${icon.share}Sichern</button></div></div>`;
  }
  if (!E.length) {
    h += `<div class="card empty" style="margin-top:16px"><img src="emblem.webp" alt="" width="88" height="88">
      <p>Hier erscheinen deine Trainingseinheiten, nach Monaten sortiert. Vergangene Termine trägst du über „Nachtragen“ mit wenigen Tipps nach.</p>
      <button class="btn primary" data-act="new">${icon.plus}Erste Einheit erfassen</button></div>`;
  } else {
    const groups = {};
    [...E].sort(byDateAsc).reverse().forEach(e => { (groups[e.date.slice(0, 7)] = groups[e.date.slice(0, 7)] || []).push(e); });
    for (const ym of Object.keys(groups)) {
      const list = groups[ym], [y, m] = ym.split('-').map(Number);
      h += `<div class="month"><h3><span>${MON[m - 1]} ${y}</span><small class="num">${teTxt(sum(list.map(e => e.n)))} · ${eur(sum(list.map(amountOf)))}</small></h3>
        <div class="list">${list.map(itemRow).join('')}</div></div>`;
    }
  }
  $('#home').innerHTML = h;
}

// ---------- Erfassen ----------
function renderEntry() {
  const editing = draft.id && E.some(e => e.id === draft.id);
  $('#h-entry').textContent = editing ? 'Einheit bearbeiten' : mode === 'bulk' ? 'Einheiten nachtragen' : 'Einheit erfassen';
  $('#entry-eyebrow').textContent = editing ? 'Training / Bearbeiten' : mode === 'bulk' ? 'Training / Nachtragen' : 'Training / Erfassen';
  let h = editing ? '' : `<div class="seg" role="group" aria-label="Erfassungsart">
    <button type="button" data-mode="one" aria-pressed="${mode === 'one'}">Einzeln</button>
    <button type="button" data-mode="bulk" aria-pressed="${mode === 'bulk'}">Mehrere nachtragen</button></div>`;
  if (!editing && mode === 'bulk') { if (!bulk) bulk = newBulk(); $('#entry-form').innerHTML = h + bulkHtml(); return; }

  const d = draft, t = TYPES[d.type], dt = parse(d.date);
  const orig = editing ? E.find(e => e.id === d.id) : null;
  const q = d.qual || S.qual, rate = orig && orig.billed ? orig.billed.rate : S.rates[q];
  const cat = S.catalog[d.type];
  const extra = d.items.filter(l => !cat.some(c => c.l === l));
  const dup = E.some(e => e.date === d.date && e.id !== d.id);
  const abw = dt.getDay() !== t.wd;
  if (orig && orig.billed) {
    h += `<div class="alert"><b>Bereits abgerechnet am ${dmy(parse(orig.billed.on))}</b>Der Satz von ${eur(orig.billed.rate)} je TE bleibt erhalten.
      <div><button type="button" class="btn link" data-act="unbill-one" style="padding:0">Wieder als offen markieren</button></div></div>`;
  }
  h += `<div><span class="lbl">${d.free ? 'Art des Trainings' : 'Trainingstag'}</span><div class="days">
    ${Object.keys(TYPES).map(k => `<button type="button" class="day" data-type="${k}" aria-pressed="${d.type === k}">
      <span class="ck"></span>${d.free ? `<b class="sm">${TYPES[k].title}</b><span>wie ${TYPES[k].adv}</span>` : `<b>${TYPES[k].name}</b><span>${TYPES[k].title}</span>`}${k === 'di' && !d.free ? '<span class="std">Standard</span>' : ''}</button>`).join('')}
  </div></div>`;
  const quick = editing ? [] : openDates(6).filter(x => x.date !== d.date).slice(0, 4);
  h += `<div><label class="lbl" for="f-date">Datum</label><div class="datebox">
      <button type="button" class="icon-btn" data-week="-1" aria-label="Eine Woche zurück">${icon.left}</button>
      <input class="inp" type="date" id="f-date" value="${esc(d.date)}" max="${iso(addDays(today(), 60))}" required>
      <button type="button" class="icon-btn" data-week="1" aria-label="Eine Woche vor">${icon.right}</button></div>
    <div class="hint">${WDL[dt.getDay()]}, ${dmy(dt)}${abw ? ' · <b class="abwtxt">abweichender Termin</b>' : ''}</div>
    ${dup ? '<div class="warn">An diesem Tag ist bereits ein Termin erfasst – mehrere TE besser unten bei „Anzahl TE“ angeben.</div>' : ''}
    ${quick.length ? `<div class="qd"><span class="small muted">Noch nicht erfasst:</span><div class="chips">${quick.map(x => { const qd = parse(x.date); return `<button type="button" class="chip sm" data-qd="${x.date}">${WD[qd.getDay()]} ${dm(qd)}</button>`; }).join('')}</div></div>` : ''}
    <label class="check switch"><input type="checkbox" id="f-free" ${d.free ? 'checked' : ''}><span><b>Abweichender Termin</b><small>Ersatz- oder Zusatztraining an einem anderen Tag</small></span></label></div>`;
  h += `<div><span class="lbl">Inhalt der Einheit · ${esc(t.title)}</span><div class="chips">
    ${cat.map(c => `<button type="button" class="chip" data-item="${esc(c.l)}" aria-pressed="${d.items.includes(c.l)}"><span class="dot"></span>${esc(c.l)}</button>`).join('')}
    ${extra.map(l => `<button type="button" class="chip" data-item="${esc(l)}" aria-pressed="true"><span class="dot"></span>${esc(l)}</button>`).join('')}
    </div></div>`;
  h += `<div><label class="f"><span>Eigener Eintrag</span>
      <textarea class="inp" id="f-custom" rows="2" maxlength="300" placeholder="${esc(t.ph)}">${esc(d.custom)}</textarea></label>
    <label class="check"><input type="checkbox" id="f-addcat" ${d.addCat ? 'checked' : ''} ${d.custom.trim() ? '' : 'disabled'}> Als Auswahl für ${t.title} merken</label></div>`;
  h += `<div><span class="lbl">Anzahl TE <span class="muted">· 1 TE = ${TE_MIN} min</span></span><div class="dur">
      <button type="button" class="icon-btn" data-n="-1" aria-label="Eine TE weniger"${d.n <= 1 ? ' disabled' : ''}>${icon.minus}</button>
      <output id="f-n" aria-live="polite">${d.n}<small>TE · ${d.n * TE_MIN} min</small></output>
      <button type="button" class="icon-btn" data-n="1" aria-label="Eine TE mehr"${d.n >= 6 ? ' disabled' : ''}>${icon.plus}</button></div></div>`;
  h += `<div class="card" style="padding:12px 14px"><div class="qrow"><div><span class="lbl" style="margin:0">Qualifikation für diese Einheit</span>
      <b>${esc(Q(q).full)}</b> <span class="muted num">· ${eur(rate)} je TE</span>${!d.qual ? ' <span class="tag">Profil</span>' : ''}</div>
      <button type="button" class="btn link" data-act="toggle-qual">${d.showQual ? 'Fertig' : 'Ändern'}</button></div>
    ${d.showQual ? `<div class="qmini" role="radiogroup" aria-label="Qualifikation">${QUALS.map(x => `<button type="button" data-qual="${x.id}" role="radio" aria-pressed="${q === x.id}" aria-checked="${q === x.id}">${esc(x.name)}<small>${esc(x.id === 'a' || x.id === 'b' ? x.sub : 'Stufe ' + x.lvl)} · ${eur(S.rates[x.id])}</small></button>`).join('')}</div>` : ''}
  </div>`;
  h += `<div class="sum"><div><span>Betrag</span><div class="small">${teTxt(d.n)} × ${eur(rate)}</div></div><b>${eur(r2(rate * d.n))}</b></div>`;
  h += `<button type="submit" class="btn primary block big">${icon.check}${editing ? 'Änderungen speichern' : 'Einheit speichern'}</button>`;
  h += editing
    ? `<div class="btns"><button type="button" class="btn danger" data-act="delete">Löschen</button><button type="button" class="btn" data-act="cancel">Abbrechen</button></div>`
    : `<button type="button" class="btn link" data-act="reset" style="display:flex;margin:0 auto">Auf Voreinstellung zurücksetzen</button>`;
  $('#entry-form').innerHTML = h;
}
function bulkHtml() {
  const list = openDates(bulk.weeks);
  const chosen = list.filter(c => bulk.sel.has(c.date));
  const total = r2(sum(chosen.map(() => S.rates[S.qual])));
  let h = `<p class="small muted" style="margin:0">Trainingstage der letzten ${bulk.weeks} Wochen, für die noch nichts erfasst ist. Gespeichert wird je 1 TE mit der Voreinstellung – danach einzeln änderbar. Abweichende Termine bitte über „Einzeln“ erfassen.</p>`;
  if (!list.length) return h + `<div class="card empty"><img src="emblem.webp" alt="" width="72" height="72"><p>Alle Dienstage und Donnerstage der letzten ${bulk.weeks} Wochen sind erfasst.</p>
    <button type="button" class="btn" data-more="1">4 Wochen früher prüfen</button></div>`;
  h += `<div class="chips"><button type="button" class="chip sm" data-pick="di">Alle Dienstage</button><button type="button" class="chip sm" data-pick="do">Alle Donnerstage</button>
    <button type="button" class="chip sm" data-pick="all">Alle</button><button type="button" class="chip sm" data-pick="none">Keine</button></div>`;
  const groups = {};
  list.forEach(c => { (groups[c.date.slice(0, 7)] = groups[c.date.slice(0, 7)] || []).push(c); });
  for (const ym of Object.keys(groups)) {
    const [y, m] = ym.split('-').map(Number);
    h += `<div class="month" style="margin-top:6px"><h3><span>${MON[m - 1]} ${y}</span></h3><div class="list">${groups[ym].map(c => {
      const dt = parse(c.date), on = bulk.sel.has(c.date), t = TYPES[c.type];
      return `<button type="button" class="item pick" data-sel="${c.date}" aria-pressed="${on}">
        <span class="cb" aria-hidden="true">${icon.check}</span>
        <span class="date"><i>${WD[dt.getDay()]}</i><b>${pad(dt.getDate())}</b></span>
        <span><span class="t">${esc(t.title)}</span><span class="c">${esc(defaultsFor(c.type).join(', ') || 'ohne Voreinstellung')}</span></span>
        <span class="a num">${eur(S.rates[S.qual])}<small>1 TE</small></span></button>`;
    }).join('')}</div></div>`;
  }
  h += `<button type="button" class="btn link" data-more="1" style="display:flex;margin:0 auto">4 Wochen früher anzeigen</button>`;
  h += `<div class="sum"><div><span>Auswahl</span><div class="small">${plural(chosen.length, 'Termin', 'Termine')} × ${eur(S.rates[S.qual])} (${esc(Q(S.qual).full)})</div></div><b>${eur(total)}</b></div>`;
  h += `<button type="button" class="btn primary block big" data-act="bulk-save"${chosen.length ? '' : ' disabled'}>${icon.check}${chosen.length ? plural(chosen.length, 'Einheit', 'Einheiten') + ' nachtragen' : 'Termine auswählen'}</button>`;
  return h;
}
function saveBulk() {
  const list = openDates(bulk.weeks).filter(c => bulk.sel.has(c.date));
  if (!list.length) return;
  const snap = JSON.stringify({ S, E });
  list.forEach((c, i) => E.push({ id: uid(), created: Date.now() + i, date: c.date, type: c.type, items: defaultsFor(c.type), custom: '', n: 1, qual: null }));
  persist(); bulk = null; mode = 'one'; draft = null;
  go('home');
  toast(`${plural(list.length, 'Einheit', 'Einheiten')} nachgetragen`, () => restore(snap));
}
function setType(t) {
  if (draft.type === t) return;
  draft.type = t;
  if (!draft.free) draft.date = iso(snapDay(t, parse(draft.date)));
  draft.items = defaultsFor(t);
  renderEntry();
}
function saveEntry() {
  const d = draft;
  d.custom = $('#f-custom').value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return toast('Bitte ein gültiges Datum wählen.');
  if (!d.items.length && !d.custom) return toast('Bitte einen Inhalt auswählen oder eintragen.');
  const doSave = () => {
    const snap = JSON.stringify({ S, E });
    if (d.addCat && d.custom && !S.catalog[d.type].some(c => c.l.toLowerCase() === d.custom.toLowerCase())) {
      S.catalog[d.type].push({ l: d.custom });
      d.items = d.items.concat(d.custom); d.custom = '';
    }
    const idx = E.findIndex(e => e.id === d.id);
    const base = idx >= 0 ? E[idx] : { id: uid(), created: Date.now() };
    const e = Object.assign({}, base, { date: d.date, type: d.type, items: d.items.slice(), custom: d.custom, n: d.n, qual: d.qual || null });
    if (e.billed) {
      e.billed = Object.assign({}, e.billed);
      const qn = e.qual || e.billed.qual;
      if (qn !== e.billed.qual) { e.billed.qual = qn; e.billed.rate = S.rates[qn]; }
      e.billed.amount = r2(e.billed.rate * e.n);
    }
    if (idx >= 0) E[idx] = e; else E.push(e);
    persist();
    draft = null;
    go('home');
    toast(idx >= 0 ? 'Änderungen gespeichert' : `Einheit vom ${dm(parse(e.date))} gespeichert`, () => restore(snap));
  };
  if (E.some(e => e.date === d.date && e.id !== d.id)) {
    dialog({ title: 'Zweiter Termin am selben Tag?', text: `Für ${WDL[parse(d.date).getDay()]}, ${dmy(parse(d.date))} ist bereits ein Termin erfasst. Mehrere TE lassen sich auch über „Anzahl TE“ angeben.`, ok: 'Trotzdem speichern' }).then(ok => ok && doSave());
  } else doSave();
}
function restore(snap) {
  const o = JSON.parse(snap); S = o.S; E = o.E; persist(); render(); toast('Rückgängig gemacht');
}

// ---------- Abrechnung ----------
function initBill() {
  const t = today();
  let y = t.getFullYear(), m = t.getMonth();
  if (t.getDate() <= 10) {
    const pm = new Date(y, m - 1, 1);
    const key = `${pm.getFullYear()}-${pad(pm.getMonth() + 1)}`;
    if (E.some(e => !e.billed && e.date.startsWith(key))) { y = pm.getFullYear(); m = pm.getMonth(); }
  }
  bill = { mode: 'month', y, m, q: Math.floor(m / 3) };
}
function period() {
  const b = bill;
  if (b.mode === 'month') return { from: new Date(b.y, b.m, 1), to: new Date(b.y, b.m + 1, 0), label: `${MON[b.m]} ${b.y}`, sub: 'Monat', key: `${b.y}-${pad(b.m + 1)}` };
  if (b.mode === 'quarter') return { from: new Date(b.y, b.q * 3, 1), to: new Date(b.y, b.q * 3 + 3, 0), label: `${b.q + 1}. Quartal ${b.y}`, sub: `${MONS[b.q * 3]} – ${MONS[b.q * 3 + 2]}`, key: `${b.y}-Q${b.q + 1}` };
  if (b.mode === 'year') return { from: new Date(b.y, 0, 1), to: new Date(b.y, 11, 31), label: `Jahr ${b.y}`, sub: 'Januar – Dezember', key: `${b.y}` };
  return { open: true, label: 'Offene Einheiten', sub: 'alle noch nicht abgerechneten', key: 'offen' };
}
function selection() {
  const p = period();
  if (p.open) return E.filter(e => !e.billed).sort(byDateAsc);
  const a = iso(p.from), b = iso(p.to);
  return E.filter(e => e.date >= a && e.date <= b).sort(byDateAsc);
}
function shiftBill(dir) {
  const b = bill;
  if (b.mode === 'month') { const d = new Date(b.y, b.m + dir, 1); b.y = d.getFullYear(); b.m = d.getMonth(); b.q = Math.floor(b.m / 3); }
  else if (b.mode === 'quarter') { let q = b.q + dir, y = b.y; if (q < 0) { q = 3; y--; } if (q > 3) { q = 0; y++; } b.q = q; b.y = y; b.m = q * 3; }
  else if (b.mode === 'year') b.y += dir;
  renderBill();
}
function summarize(list) {
  const groups = [];
  list.forEach(e => {
    const q = effQual(e), r = effRate(e), key = [e.type, q, r].join('|');
    let g = groups.find(x => x.key === key);
    if (!g) groups.push(g = { key, type: e.type, qual: q, rate: r, te: 0, terms: 0, abw: 0, amount: 0 });
    g.te += e.n; g.terms++; if (isAbw(e)) g.abw++; g.amount = r2(g.amount + amountOf(e));
  });
  groups.sort((a, b) => (a.type === b.type ? Q(a.qual).lvl - Q(b.qual).lvl : a.type === 'di' ? -1 : 1));
  const quals = [...new Set(groups.map(g => g.qual))], rates = [...new Set(groups.map(g => g.rate))];
  return { groups, total: r2(sum(list.map(amountOf))), te: sum(list.map(e => e.n)), terms: list.length, abw: list.filter(isAbw).length,
    mixedQual: quals.length > 1, uniform: rates.length === 1, quals };
}
function groupDetail(g, mixed) {
  return `${teTxt(g.te)} × ${eur(g.rate)}${mixed ? ' · ' + Q(g.qual).full : ''}${g.abw ? ` · davon ${plural(g.abw, 'abweichender Termin', 'abweichende Termine')}` : ''}`;
}
const totalDetail = s => `${teTxt(s.te)} à ${TE_MIN} min · ${hrs(s.te)}${s.terms !== s.te ? ` · ${plural(s.terms, 'Termin', 'Termine')}` : ''}`;
function renderBill() {
  if (!bill) initBill();
  const p = period(), list = selection(), s = summarize(list);
  const openIn = list.filter(e => !e.billed);
  let h = `<div class="seg" role="group" aria-label="Zeitraum">${[['month', 'Monat'], ['quarter', 'Quartal'], ['year', 'Jahr'], ['open', 'Offen']].map(([k, l]) => `<button data-mode="${k}" aria-pressed="${bill.mode === k}">${l}</button>`).join('')}</div>`;
  h += `<div class="per">${p.open ? '<span></span>' : `<button class="icon-btn" data-shift="-1" aria-label="Zurück">${icon.left}</button>`}
    <div class="lab">${esc(p.label)}<small>${esc(p.sub)}</small></div>
    ${p.open ? '<span></span>' : `<button class="icon-btn" data-shift="1" aria-label="Weiter">${icon.right}</button>`}</div>`;
  h += '<div style="margin-top:16px">';
  const miss = missing();
  if (list.length && miss.length) h += `<div class="alert"><b>Profil unvollständig</b>Es fehlt: ${esc(miss.join(', '))}. <button class="btn link" data-go="prof" style="padding:0;min-height:0">Ergänzen</button></div>`;
  if (!list.length) {
    h += `<div class="card empty"><img src="emblem.webp" alt="" width="88" height="88"><p>Keine Einheiten ${p.open ? 'offen' : 'in diesem Zeitraum'}.</p>
      ${p.open ? '' : '<button class="btn" data-mode="open">Offene Einheiten anzeigen</button>'}</div></div>`;
    $('#bill').innerHTML = h; return;
  }
  const q1 = s.quals.length === 1 ? Q(s.quals[0]).full : 'Qualifikation unterschiedlich';
  h += `<div class="card bill">
    <div class="top"><div><h2>${esc(S.name || 'Name fehlt')}</h2><p>${esc(q1)}${s.uniform ? ' · ' + eur(s.groups[0].rate) + ' je TE' : ''}</p></div>
      <div class="total"><b>${eur(s.total)}</b><span>${teTxt(s.te)} · ${hrs(s.te)}</span></div></div>
    <table class="brk"><tbody>
      ${s.groups.map(g => `<tr><td><b>${esc(TYPES[g.type].title)}</b> · ${TYPES[g.type].adv}<small>${esc(groupDetail(g, s.mixedQual))}</small></td><td>${eur(g.amount)}</td></tr>`).join('')}
      <tr class="tot"><td>Gesamt<small>${esc(totalDetail(s))}</small></td><td>${eur(s.total)}</td></tr>
    </tbody></table></div>`;
  const mixedState = openIn.length > 0 && openIn.length < list.length;
  h += `<div class="sec">Einzelaufstellung <small>${openIn.length === list.length ? 'alle offen' : openIn.length ? `${openIn.length} offen` : 'alle abgerechnet'}</small></div>
    <div class="card det" style="padding:0">${list.map(e => {
      const dt = parse(e.date), abw = isAbw(e);
      return `<div class="r"><b${abw ? ' class="abwtxt"' : ''}>${WD[dt.getDay()]} ${dm(dt)}${abw ? '*' : ''}</b><span>${esc(contentOf(e) || '–')}${e.billed && mixedState ? ' <span class="tag ok">abgerechnet</span>' : ''}${effQual(e) !== S.qual ? ' · <b>' + esc(Q(effQual(e)).full) + '</b>' : ''}</span><em>${eur(amountOf(e))}<small>${teTxt(e.n)}</small></em></div>`;
    }).join('')}${s.abw ? '<div class="r foot"><span></span><span>* abweichender Termin</span><em></em></div>' : ''}</div>`;
  h += `<div class="sec">Bankverbindung</div><div class="card" style="padding:0"><dl class="meta">
      <dt>Inhaber</dt><dd>${esc(S.holder || S.name || '–')}</dd>
      <dt>IBAN</dt><dd class="num">${esc(S.iban ? ibanFmt(S.iban) : '–')}</dd>
      ${S.bic ? `<dt>BIC</dt><dd>${esc(S.bic)}</dd>` : ''}${S.bank ? `<dt>Bank</dt><dd>${esc(S.bank)}</dd>` : ''}</dl></div>`;
  h += `<div class="stack" style="margin-top:18px">
    <button class="btn primary block big" data-act="pdf">${icon.pdf}PDF exportieren</button>
    ${openIn.length ? `<button class="btn block" data-act="mark">${icon.done}${plural(openIn.length, 'Termin', 'Termine')} als abgerechnet markieren</button>`
      : `<button class="btn link block" data-act="unmark">Abrechnungsstatus zurücksetzen</button>`}
  </div></div>`;
  $('#bill').innerHTML = h;
}
function pdfData() {
  const p = period(), list = selection(), s = summarize(list);
  const first = parse(list[0].date), last = parse(list[list.length - 1].date);
  const range = p.open ? `${dmy(first)} – ${dmy(last)}` : `${dmy(p.from)} – ${dmy(p.to)}`;
  return {
    docTitle: `Abrechnung Trainingseinheiten – ${p.open ? range : p.label}`,
    period: p.open ? 'Offene Einheiten' : p.label, range,
    created: dmy(today()),
    person: { name: S.name.trim(), address: S.address.split('\n').map(x => x.trim()).filter(Boolean), club: S.club.trim(), group: S.group.trim() },
    qual: s.quals.length === 1 ? Q(s.quals[0]).full : 'Unterschiedlich',
    rate: s.uniform ? `${eur(s.groups[0].rate)} je TE (${TE_MIN} min)` : `Sätze je TE (${TE_MIN} min) siehe oben`,
    groups: s.groups.map(g => ({ label: `${TYPES[g.type].title} (${TYPES[g.type].adv})`, detail: groupDetail(g, s.mixedQual), amount: eur(g.amount) })),
    total: { detail: totalDetail(s), amount: eur(s.total) },
    mixedQual: s.mixedQual, hasAbw: s.abw > 0,
    rows: list.map((e, i) => {
      const dt = parse(e.date), abw = isAbw(e);
      return { no: String(i + 1), date: dmy(dt), day: WD[dt.getDay()] + (abw ? '*' : ''), abw, content: contentOf(e) || '–', qual: Q(effQual(e)).full, te: fNum.format(e.n), amount: eur(amountOf(e)) };
    }),
    bank: { holder: (S.holder || S.name).trim(), iban: S.iban ? ibanFmt(S.iban) : '', bic: S.bic.trim().toUpperCase(), bank: S.bank.trim() },
    footer: `TE - Abrechnung · ${S.club.trim() || 'Bernauer Lauffreunde'}`,
    fileKey: p.open ? `offen_${iso(today())}` : p.key
  };
}
async function exportPdf() {
  if (!self.TEPDF || !self.PDF_ASSETS) return toast('PDF-Modul nicht geladen – App neu öffnen.');
  const data = pdfData();
  let bytes;
  try { bytes = self.TEPDF.build(data); } catch (err) { console.error(err); return toast('PDF konnte nicht erstellt werden.'); }
  const who = (S.name.trim().split(/\s+/).pop() || '').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9-]/g, '');
  const file = `TE-Abrechnung_${data.fileKey}${who ? '_' + who : ''}.pdf`;
  const ok = await deliver(new Blob([bytes], { type: 'application/pdf' }), file);
  if (ok && selection().some(e => !e.billed)) {
    const n = selection().filter(e => !e.billed).length;
    const yes = await dialog({ title: 'Als abgerechnet markieren?', text: `${plural(n, 'Termin wird', 'Termine werden')} als abgerechnet gekennzeichnet. Die Beträge bleiben dann fest.`, ok: 'Markieren', cancel: 'Später' });
    if (yes) markBilled();
  }
}
function markBilled() {
  const snap = JSON.stringify({ S, E }), on = iso(today());
  let n = 0;
  selection().forEach(e => { if (!e.billed) { const q = effQual(e), r = effRate(e); e.billed = { on, qual: q, rate: r, amount: r2(r * e.n) }; n++; } });
  persist(); renderBill();
  toast(`${plural(n, 'Termin', 'Termine')} als abgerechnet markiert`, () => restore(snap));
}
function unmark(list) {
  const snap = JSON.stringify({ S, E });
  list.forEach(e => { delete e.billed; });
  persist(); render();
  toast('Status zurückgesetzt', () => restore(snap));
}

// ---------- Profil ----------
function qualLadder() {
  return QUALS.map(x => `<button type="button" class="ql" role="radio" aria-checked="${S.qual === x.id}" data-pq="${x.id}">
    <span class="steps" aria-hidden="true">${[1, 2, 3, 4].map(i => `<i class="${i <= x.lvl ? 'on' : ''}"></i>`).join('')}</span>
    <span><b>${esc(x.name)}</b><small>${esc(x.id === 'a' || x.id === 'b' ? x.sub : 'Stufe ' + x.lvl)}</small></span>
    <span class="rate">${eur(S.rates[x.id])}<small class="muted"> / TE</small></span></button>`).join('');
}
function catalogList() {
  const t = profDay;
  return `<div class="catalog">${S.catalog[t].map((c, i) => `<div class="ci">
      <button type="button" class="star" data-star="${i}" aria-pressed="${!!c.d}" aria-label="${c.d ? 'Nicht mehr voreingestellt' : 'Als Voreinstellung'}: ${esc(c.l)}">${icon.star}</button>
      <span>${esc(c.l)}</span>
      <button type="button" class="del" data-delcat="${i}" aria-label="${esc(c.l)} entfernen">${icon.x}</button></div>`).join('')}</div>
    <div class="addrow"><input class="inp" id="p-newcat" maxlength="60" placeholder="Neuer Inhalt für ${TYPES[t].title}"><button type="button" class="btn dark" data-act="addcat">Hinzufügen</button></div>`;
}
function renderProf() {
  const ok = ibanOk(S.iban);
  let h = `<div class="sec">Persönliche Daten <span class="saved" id="saved">Gespeichert</span></div><div class="card stack">
    <label class="f"><span>Name</span><input class="inp" data-s="name" value="${esc(S.name)}" autocomplete="name" placeholder="Vor- und Nachname"></label>
    <label class="f"><span>Anschrift (optional)</span><textarea class="inp" data-s="address" rows="2" autocomplete="street-address" placeholder="Straße Nr.&#10;PLZ Ort">${esc(S.address)}</textarea></label>
    <label class="f"><span>Verein</span><input class="inp" data-s="club" value="${esc(S.club)}"></label>
    <label class="f"><span>Gruppe / Abteilung (optional)</span><input class="inp" data-s="group" value="${esc(S.group)}" placeholder="z. B. Laufgruppe Dienstag"></label></div>`;
  h += `<div class="sec">Qualifikation</div><div class="qual" role="radiogroup" aria-label="Qualifikation" id="ladder">${qualLadder()}</div>
    <div class="hint">Gilt für alle offenen Einheiten. Abweichungen lassen sich pro Einheit festlegen.</div>`;
  h += `<div class="sec">Vergütung je TE <small>1 TE = ${TE_MIN} min</small></div><div class="card stack">
    <div class="rates">${QUALS.map(x => `<label class="r"><span>${esc(x.full)}</span><span class="unit"><input class="inp" inputmode="decimal" data-rate="${x.id}" value="${f2.format(S.rates[x.id])}"><em>€/TE</em></span></label>`).join('')}</div>
    <div class="hint" style="margin:0">Pro Termin wird standardmäßig 1 TE abgerechnet. Mehrere TE gibst du beim Erfassen unter „Anzahl TE“ an.</div></div>`;
  h += `<div class="sec">Bankverbindung</div><div class="card stack">
    <label class="f"><span>Kontoinhaber</span><input class="inp" data-s="holder" value="${esc(S.holder)}" placeholder="${esc(S.name || 'wie Name')}" autocomplete="name"></label>
    <label class="f"><span>IBAN</span><input class="inp mono" data-s="iban" id="p-iban" value="${esc(ibanFmt(S.iban))}" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="DE00 0000 0000 0000 0000 00">
      <div class="hint ${ok === true ? 'ok' : ok === false ? 'bad' : ''}" id="iban-hint">${ok === true ? 'IBAN gültig' : ok === false ? 'IBAN prüfen – Prüfziffer oder Länge stimmt nicht' : 'Wird für die Auszahlung benötigt'}</div></label>
    <div class="grid2"><label class="f"><span>BIC (optional)</span><input class="inp mono" data-s="bic" value="${esc(S.bic)}" autocapitalize="characters" spellcheck="false"></label>
    <label class="f"><span>Bank (optional)</span><input class="inp" data-s="bank" value="${esc(S.bank)}"></label></div></div>`;
  h += `<div class="sec">Voreinstellungen</div><div class="card stack">
    <div class="seg" role="group" aria-label="Trainingstag">${Object.keys(TYPES).map(k => `<button type="button" data-pday="${k}" aria-pressed="${profDay === k}">${TYPES[k].name}</button>`).join('')}</div>
    <div><span class="lbl">Inhalte ${esc(TYPES[profDay].title)} · <span style="color:var(--blf-orange)">★</span> = voreingestellt</span>${catalogList()}</div></div>`;
  h += `<div class="sec">Daten</div><div class="card stack">
    <div class="small muted">Alle Angaben bleiben ausschließlich auf diesem Gerät. ${S.lastBackup ? `Letzte Sicherung: ${dmy(parse(S.lastBackup))}.` : 'Noch keine Sicherung erstellt.'}</div>
    <div class="btns"><button type="button" class="btn" data-act="backup">${icon.share}Sichern</button><button type="button" class="btn" data-act="import">${icon.up}Wiederherstellen</button></div>
    <input type="file" id="p-file" accept="application/json,.json" hidden>
    <button type="button" class="btn link danger" data-act="wipe">Alle Daten löschen</button></div>
    <div class="about"><img src="emblem.webp" alt="" width="72" height="72"><b>TE - Abrechnung</b> · Version ${VERSION}<br>Bernauer Lauffreunde · funktioniert offline</div>`;
  $('#prof').innerHTML = h;
}
function flashSaved() { const s = $('#saved'); if (!s) return; s.classList.add('on'); clearTimeout(flashSaved.t); flashSaved.t = setTimeout(() => s.classList.remove('on'), 1200); }

// ---------- Datensicherung ----------
async function backup() {
  const data = { app: 'TE - Abrechnung', v: 2, exported: new Date().toISOString(), settings: S, entries: E };
  const ok = await deliver(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), `TE-Abrechnung_Sicherung_${iso(today())}.json`);
  if (ok) { S.lastBackup = iso(today()); persist(); render(); toast('Sicherung erstellt'); }
}
function importFile(file) {
  const rd = new FileReader();
  rd.onload = async () => {
    let d;
    try { d = JSON.parse(rd.result); } catch (err) { return toast('Datei ist keine gültige Sicherung.'); }
    if (!d || !Array.isArray(d.entries) || typeof d.settings !== 'object') return toast('Datei ist keine TE-Abrechnung-Sicherung.');
    const when = d.exported ? dmy(new Date(d.exported)) : 'unbekannt';
    const ok = await dialog({ title: 'Sicherung wiederherstellen?', text: `Sicherung vom ${when} mit ${d.entries.length} Einheiten. Die aktuellen Daten auf diesem Gerät werden ersetzt.`, ok: 'Wiederherstellen', danger: true });
    if (!ok) return;
    const snap = JSON.stringify({ S, E }), n = normalize(d.settings, d.entries);
    S = n.s; E = n.e;
    persist(); bill = null; draft = null; bulk = null; render();
    toast('Sicherung wiederhergestellt', () => restore(snap));
  };
  rd.readAsText(file);
}

// ---------- Teilen / Herunterladen ----------
async function deliver(blob, filename) {
  const file = new File([blob], filename, { type: blob.type });
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (err) { if (err && err.name === 'AbortError') return false; console.warn('Teilen fehlgeschlagen, lade herunter', err); }
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

// ---------- Dialog & Toast ----------
function dialog({ title, text, ok = 'OK', cancel = 'Abbrechen', danger = false }) {
  return new Promise(res => {
    const el = document.createElement('div');
    el.className = 'scrim';
    el.innerHTML = `<div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t"><h2 id="dlg-t">${esc(title)}</h2><p>${esc(text)}</p>
      <div class="btns"><button class="btn" data-r="0">${esc(cancel)}</button><button class="btn ${danger ? 'dark' : 'primary'}" data-r="1">${esc(ok)}</button></div></div>`;
    const done = v => { el.remove(); document.removeEventListener('keydown', key); res(v); };
    const key = ev => { if (ev.key === 'Escape') done(false); };
    el.addEventListener('click', ev => { const b = ev.target.closest('[data-r]'); if (b) done(b.dataset.r === '1'); else if (ev.target === el) done(false); });
    document.addEventListener('keydown', key);
    layerEl.appendChild(el);
    el.querySelector('[data-r="1"]').focus();
  });
}
let toastEl, toastTimer;
function toast(msg, undo) {
  if (toastEl) toastEl.remove();
  clearTimeout(toastTimer);
  toastEl = document.createElement('div');
  toastEl.className = 'toast'; toastEl.setAttribute('role', 'status');
  toastEl.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Rückgängig</button>' : ''}`;
  if (undo) toastEl.querySelector('button').addEventListener('click', () => { toastEl.remove(); toastEl = null; undo(); });
  layerEl.appendChild(toastEl);
  const el = toastEl;
  toastTimer = setTimeout(() => { el.remove(); if (toastEl === el) toastEl = null; }, undo ? 6000 : 3200);
}

// ---------- Ereignisse ----------
function bind() {
  layerEl = $('#layer');
  document.addEventListener('click', ev => {
    const g = ev.target.closest('[data-go]');
    if (g) { ev.preventDefault(); go(g.dataset.go); return; }
    const a = ev.target.closest('[data-act]');
    const act = a && a.dataset.act;
    if (act === 'new') { draft = null; go('entry', { fresh: true, mode: 'one' }); return; }
    if (act === 'bulk') { go('entry', { fresh: true, mode: 'bulk' }); return; }
    if (act === 'to-bill') { bill = null; initBill(); bill.mode = 'open'; go('bill'); return; }
    if (act === 'backup') { backup(); return; }
    const ed = ev.target.closest('[data-edit]');
    if (ed) {
      const en = E.find(x => x.id === ed.dataset.edit);
      if (en) { draft = { id: en.id, type: en.type, date: en.date, items: (en.items || []).slice(), custom: en.custom || '', n: en.n, qual: en.qual || null, free: isAbw(en), addCat: false, showQual: !!en.qual }; mode = 'one'; go('entry'); }
    }
  });

  // Erfassen
  const form = $('#entry-form');
  form.addEventListener('submit', ev => { ev.preventDefault(); if (mode === 'one' || draft.id) saveEntry(); });
  form.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    const d = draft;
    if (b.dataset.mode) { mode = b.dataset.mode; if (mode === 'bulk' && !bulk) bulk = newBulk(); renderEntry(); return; }
    // Nachtragen
    if (b.dataset.sel) { bulk.sel.has(b.dataset.sel) ? bulk.sel.delete(b.dataset.sel) : bulk.sel.add(b.dataset.sel); return renderEntry(); }
    if (b.dataset.pick) {
      const list = openDates(bulk.weeks), k = b.dataset.pick;
      if (k === 'none') bulk.sel.clear();
      else list.forEach(c => { if (k === 'all' || c.type === k) bulk.sel.add(c.date); });
      return renderEntry();
    }
    if (b.dataset.more) { bulk.weeks += 4; return renderEntry(); }
    if (b.dataset.act === 'bulk-save') return saveBulk();
    // Einzeln
    if (b.dataset.type) return setType(b.dataset.type);
    if (b.dataset.week) { d.date = iso(addDays(parse(d.date), 7 * Number(b.dataset.week))); return renderEntry(); }
    if (b.dataset.qd) { const t = typeOfDay(parse(b.dataset.qd).getDay()); d.date = b.dataset.qd; d.free = false; if (t !== d.type) { d.type = t; d.items = defaultsFor(t); } return renderEntry(); }
    if (b.dataset.item != null) { const l = b.dataset.item; d.items = d.items.includes(l) ? d.items.filter(x => x !== l) : d.items.concat(l); b.setAttribute('aria-pressed', d.items.includes(l)); return; }
    if (b.dataset.n) { d.n = Math.min(6, Math.max(1, d.n + Number(b.dataset.n))); return renderEntry(); }
    if (b.dataset.qual) { d.qual = b.dataset.qual === S.qual ? null : b.dataset.qual; return renderEntry(); }
    const act = b.dataset.act;
    if (act === 'toggle-qual') { d.showQual = !d.showQual; return renderEntry(); }
    if (act === 'reset') { draft = newDraft(); return renderEntry(); }
    if (act === 'cancel') { draft = null; return go('home'); }
    if (act === 'delete') {
      const snap = JSON.stringify({ S, E }), en = E.find(x => x.id === d.id);
      E = E.filter(x => x.id !== d.id); persist(); draft = null; go('home');
      toast(`Einheit vom ${dm(parse(en.date))} gelöscht`, () => restore(snap)); return;
    }
    if (act === 'unbill-one') { const en = E.find(x => x.id === d.id); if (en) { unmark([en]); go('entry', { keepScroll: true }); } }
  });
  form.addEventListener('input', ev => {
    if (ev.target.id === 'f-custom') { draft.custom = ev.target.value; const c = $('#f-addcat'); c.disabled = !ev.target.value.trim(); if (c.disabled) { c.checked = false; draft.addCat = false; } }
    if (ev.target.id === 'f-addcat') draft.addCat = ev.target.checked;
  });
  form.addEventListener('change', ev => {
    const t = ev.target;
    if (t.id === 'f-date' && t.value) {
      draft.date = t.value;
      const k = typeOfDay(parse(draft.date).getDay());
      if (!k) draft.free = true;                                   // anderer Wochentag → abweichender Termin
      else if (!draft.free && k !== draft.type) { draft.type = k; draft.items = defaultsFor(k); }
      renderEntry();
    }
    if (t.id === 'f-free') {
      draft.free = t.checked;
      if (!draft.free) draft.date = iso(snapDay(draft.type, parse(draft.date)));
      renderEntry();
    }
  });

  // Abrechnung
  $('#bill').addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.mode) { bill.mode = b.dataset.mode; return renderBill(); }
    if (b.dataset.shift) return shiftBill(Number(b.dataset.shift));
    if (b.dataset.act === 'pdf') return exportPdf();
    if (b.dataset.act === 'mark') return dialog({ title: 'Als abgerechnet markieren?', text: 'Die Beträge werden mit den aktuellen Sätzen festgeschrieben.', ok: 'Markieren' }).then(ok => ok && markBilled());
    if (b.dataset.act === 'unmark') return dialog({ title: 'Status zurücksetzen?', text: 'Die Einheiten dieses Zeitraums gelten danach wieder als offen.', ok: 'Zurücksetzen' }).then(ok => ok && unmark(selection()));
  });

  // Profil
  const prof = $('#prof');
  prof.addEventListener('input', ev => {
    const t = ev.target;
    if (t.dataset.s) {
      S[t.dataset.s] = t.dataset.s === 'iban' ? ibanClean(t.value) : t.value;
      if (t.dataset.s === 'iban') {
        const ok = ibanOk(S.iban), h = $('#iban-hint'), bad = ok === false && ibanClean(S.iban).length >= 22;
        h.className = 'hint ' + (ok === true ? 'ok' : bad ? 'bad' : '');
        h.textContent = ok === true ? 'IBAN gültig' : bad ? 'IBAN prüfen – Prüfziffer oder Länge stimmt nicht' : 'Wird für die Auszahlung benötigt';
      }
      persist(false); flashSaved();
    }
    if (t.dataset.rate) {
      const v = num(t.value);
      if (isFinite(v) && v >= 0) { S.rates[t.dataset.rate] = r2(v); persist(false); flashSaved(); $('#ladder').innerHTML = qualLadder(); }
    }
  });
  prof.addEventListener('change', ev => {
    const t = ev.target;
    if (t.dataset.s === 'iban') t.value = ibanFmt(S.iban);
    if (t.dataset.s === 'bic') { S.bic = t.value.trim().toUpperCase(); t.value = S.bic; persist(); }
    if (t.dataset.rate) t.value = f2.format(S.rates[t.dataset.rate]);
    if (t.id === 'p-file' && t.files[0]) { importFile(t.files[0]); t.value = ''; }
  });
  prof.addEventListener('keydown', ev => { if (ev.target.id === 'p-newcat' && ev.key === 'Enter') { ev.preventDefault(); addCat(); } });
  prof.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.pq) { S.qual = b.dataset.pq; persist(); $('#ladder').innerHTML = qualLadder(); flashSaved(); return; }
    if (b.dataset.pday) { profDay = b.dataset.pday; return renderProf(); }
    if (b.dataset.star != null) { const c = S.catalog[profDay][b.dataset.star]; c.d = !c.d; persist(); return renderProf(); }
    if (b.dataset.delcat != null) {
      const snap = JSON.stringify({ S, E }), c = S.catalog[profDay][b.dataset.delcat];
      S.catalog[profDay].splice(Number(b.dataset.delcat), 1); persist(); renderProf();
      toast(`„${c.l}“ entfernt`, () => restore(snap)); return;
    }
    const act = b.dataset.act;
    if (act === 'addcat') return addCat();
    if (act === 'import') return $('#p-file').click();
    if (act === 'wipe') {
      dialog({ title: 'Alle Daten löschen?', text: `${E.length} Einheiten und alle Profilangaben werden von diesem Gerät entfernt. Vorher sichern!`, ok: 'Endgültig löschen', danger: true })
        .then(ok => { if (!ok) return; S = DEFAULTS(); E = []; draft = null; bulk = null; bill = null; persist(); renderProf(); toast('Alle Daten gelöscht'); });
    }
  });
}
function addCat() {
  const i = $('#p-newcat'), v = i.value.trim();
  if (!v) return i.focus();
  if (S.catalog[profDay].some(c => c.l.toLowerCase() === v.toLowerCase())) return toast('Diesen Inhalt gibt es schon.');
  S.catalog[profDay].push({ l: v }); persist(); renderProf();
  $('#p-newcat').focus();
}

// ---------- Start ----------
load();
bind();
go('home');
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service Worker nicht registriert', err));
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
self.__TE = { get S() { return S; }, get E() { return E; }, pdfData: () => pdfData(), build: () => self.TEPDF.build(pdfData()) };
}
