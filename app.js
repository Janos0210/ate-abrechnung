/* TE - Abrechnung · App-Logik (offline, Daten nur lokal auf dem Gerät) */
{
'use strict';
const VERSION = '1.6.0';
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
  di: { wd: 2, name: 'Dienstag', adv: 'dienstags', title: 'Lauftraining', short: 'Laufen', ph: 'z. B. 6 × 1000 m, 2 min Trabpause' },
  do: { wd: 4, name: 'Donnerstag', adv: 'donnerstags', title: 'Kraft & Koordination', short: 'Kraft', ph: 'z. B. Zirkel mit 8 Stationen, Pendelstaffel' },
  sh: { wd: 5, name: 'Freitag', adv: 'freitags', title: 'Schwimmhalle', short: 'Halle', ph: 'z. B. 10 × 100 m Kraul, 20 s Pause' },
  so: { wd: 5, name: 'Freitag', adv: 'freitags', title: 'Outdoor-Schwimmen', short: 'Outdoor', ph: 'z. B. 2 × 750 m Rundkurs, Bojenwende' }
};
const ORDER = ['di', 'do', 'sh', 'so'];
// Trainingsplan: Training → Wochentag (Di/Do/Fr) → Monate (1–12)
const PLAN_WDS = [2, 4, 5];
const ALLM = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const defaultPlan = () => ({ di: { 2: ALLM.slice() }, do: { 4: ALLM.slice() }, sh: { 5: [1, 2, 3, 4, 10, 11, 12] }, so: { 5: [5, 6, 7, 8, 9] } });
function cleanPlan(p) {
  const d = defaultPlan(), out = {};
  ORDER.forEach(k => {
    const src = p && p[k] && typeof p[k] === 'object' ? p[k] : d[k];
    out[k] = {};
    PLAN_WDS.forEach(w => {
      const ms = [...new Set((Array.isArray(src[w]) ? src[w] : []).map(Number).filter(m => m >= 1 && m <= 12))].sort((a, b) => a - b);
      if (ms.length) out[k][w] = ms;
    });
  });
  return out;
}
// Monate kompakt: ganzjährig, „Okt–Apr“, „Jan, Mär“
function monthsLabel(ms) {
  if (!ms || !ms.length) return '–';
  if (ms.length === 12) return 'ganzjährig';
  const on = m => ms.includes(((m - 1 + 12) % 12) + 1);
  let start = 1; while (!(on(start) && !on(start - 1))) start++;
  const runs = []; let i = 0;
  while (i < 12) {
    const m = ((start - 1 + i) % 12) + 1;
    if (!on(m)) { i++; continue; }
    let j = i; while (j + 1 < 12 && on(((start - 1 + j + 1) % 12) + 1)) j++;
    const a = m, b = ((start - 1 + j) % 12) + 1;
    runs.push(a === b ? MONS[a - 1] : `${MONS[a - 1]}–${MONS[b - 1]}`); i = j + 1;
  }
  return runs.join(', ');
}
const advOf = w => WDL[w].toLowerCase() + 's';
const TICON = {
  di: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="14" r="7"/><path d="M12 14V10.5M9.5 3h5M12 3v4M18.5 6.5l1.5-1.5"/></svg>',
  do: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/></svg>',
  sh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v11M16 3v11M8 7h8M8 11h8"/><path d="M2.5 18c1.6 0 1.6-1.3 3.2-1.3s1.6 1.3 3.2 1.3 1.6-1.3 3.2-1.3 1.6 1.3 3.2 1.3 1.6-1.3 3.2-1.3 1.6 1.3 3.2 1.3"/></svg>',
  so: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="16.5" cy="6.5" r="3"/><path d="M2.5 14c1.6 0 1.6-1.3 3.2-1.3s1.6 1.3 3.2 1.3 1.6-1.3 3.2-1.3 1.6 1.3 3.2 1.3 1.6-1.3 3.2-1.3 1.6 1.3 3.2 1.3M2.5 19c1.6 0 1.6-1.3 3.2-1.3s1.6 1.3 3.2 1.3 1.6-1.3 3.2-1.3 1.6 1.3 3.2 1.3 1.6-1.3 3.2-1.3 1.6 1.3 3.2 1.3"/></svg>'
};
const DEFAULTS = () => ({
  ver: 2, name: '', address: '', club: 'Bernauer Lauffreunde', group: '',
  qual: 'c', qhist: [{ from: '', qual: 'c' }], rates: { a: 12, b: 15, c: 18, d: 20 },
  holder: '', iban: '', bic: '', bank: '',
  catalog: {
    di: [{ l: 'Intervalltraining', d: true }, { l: 'Lauf-ABC / Koordination' }, { l: 'Laufspezifische Kraft' },
      { l: 'Tempodauerlauf' }, { l: 'Fahrtspiel' }, { l: 'Berg- / Hügelläufe' }],
    do: [{ l: 'Allgemeines Krafttraining', d: true }, { l: 'Koordinationstraining', d: true }, { l: 'Staffelspiele' },
      { l: 'Kleine Spiele' }, { l: 'Stabilisation / Rumpf' }, { l: 'Beweglichkeit' }],
    sh: [{ l: 'Technik Kraul', d: true }, { l: 'Intervallserien', d: true }, { l: 'Grundlagenausdauer' },
      { l: 'Lagenschwimmen' }, { l: 'Starts & Wenden' }, { l: 'Wasserspiele' }],
    so: [{ l: 'Freiwasser-Ausdauer', d: true }, { l: 'Orientierung / Sighting', d: true }, { l: 'Gruppenschwimmen / Wasserschatten' },
      { l: 'Start & Landgang' }, { l: 'Wechseltraining' }, { l: 'Bojen-Wenden' }]
  },
  prefs: ['di', 'do'],
  plan: defaultPlan(),
  lastBackup: null
});

// ---------- Zustand ----------
let S = DEFAULTS(), E = [];
let view = 'home', mode = 'one', draft = null, bulk = null, bill = null, profDay = 'di', layerEl;
let installEvt = null, ignorePop = false; const closers = [];

// Daten aus älteren Versionen übernehmen
function normalize(settings, entries) {
  const s = Object.assign(DEFAULTS(), settings || {});
  if (!settings || !settings.ver || settings.ver < 2) s.rates = DEFAULTS().rates; // Vergütung jetzt je TE
  s.rates = Object.assign(DEFAULTS().rates, s.rates || {});
  s.catalog = Object.assign(DEFAULTS().catalog, s.catalog || {});
  s.ver = 2; delete s.basis; delete s.dur; delete s.ratesOk;
  if (!QUALS.some(q => q.id === s.qual)) s.qual = 'c';
  if (!settings || !Array.isArray(settings.qhist) || !settings.qhist.length) s.qhist = [{ from: '', qual: s.qual }];
  s.qhist = cleanHist(s.qhist);
  s.prefs = ORDER.filter(k => (Array.isArray(s.prefs) ? s.prefs : []).includes(k));
  if (!s.prefs.length) s.prefs = ['di', 'do'];
  s.plan = cleanPlan(s.plan);
  s.qual = qualOnH(s.qhist, isoToday());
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
const num = s => { let t = String(s).replace(/\s/g, ''); if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); const v = parseFloat(t); return isFinite(v) ? v : NaN; };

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
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 8v4l3 2"/></svg>'
};

// ---------- Qualifikation mit Verlauf („gültig ab“) ----------
function isoToday() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
// sortiert, erster Eintrag gilt „von Anfang an“, gleiche Folgeeinträge zusammengefasst
function cleanHist(h) {
  const ok = (Array.isArray(h) ? h : []).filter(x => x && QUALS.some(q => q.id === x.qual) && (x.from === '' || /^\d{4}-\d{2}-\d{2}$/.test(x.from)))
    .map(x => ({ from: x.from, qual: x.qual })).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  if (!ok.length) return [{ from: '', qual: 'c' }];
  ok[0].from = '';
  const out = [];
  ok.forEach(x => { const last = out[out.length - 1]; if (last && last.from === x.from) last.qual = x.qual; else if (!last || last.qual !== x.qual) out.push(x); });
  return out;
}
function qualOnH(h, ds) { let q = h[0].qual; for (const x of h) { if (x.from <= ds) q = x.qual; else break; } return q; }
const qualOn = ds => qualOnH(S.qhist, ds);
const qualNow = () => qualOn(isoToday());

// ---------- Fachlogik ----------
const effQual = e => (e.billed ? e.billed.qual : (e.qual || qualOn(e.date)));
const effRate = e => (e.billed ? e.billed.rate : (S.rates[effQual(e)] || 0));
const amountOf = e => (e.billed ? e.billed.amount : r2(effRate(e) * e.n));
const planHas = (k, w, m) => !!(S.plan[k] && S.plan[k][w] && S.plan[k][w].includes(m));
const planWdsIn = (k, m) => PLAN_WDS.filter(w => planHas(k, w, m));
const plannedOn = (k, dt) => planHas(k, dt.getDay(), dt.getMonth() + 1);
const isAbw = e => !plannedOn(e.type, parse(e.date));   // abweichender Termin: nicht laut Plan
const contentOf = e => [(e.items || []).join(', '), (e.custom || '').trim()].filter(Boolean).join(' · ');
const defaultsFor = t => S.catalog[t].filter(c => c.d).map(c => c.l);
const byDateAsc = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.created || 0) - (b.created || 0));
const prefTypes = () => ORDER.filter(k => S.prefs.includes(k));
// Standard-Training eines Monats: das erste bevorzugte, das in diesem Monat geplant ist
const stdTypeFor = m => prefTypes().find(k => PLAN_WDS.some(w => planHas(k, w, m))) || prefTypes()[0];
const stdType = () => stdTypeFor(today().getMonth() + 1);
// Trainingsart für ein Datum laut Plan und Präferenz (bei mehreren: die selbst gewählte, sonst die erste)
function typeForDate(ds, keep) {
  const dt = parse(ds), c = prefTypes().filter(k => plannedOn(k, dt));
  if (!c.length) return null;
  if (keep && c.includes(keep)) return keep;
  return c[0];
}
const hasEntry = ds => E.some(e => e.date === ds);

// letzter (oder heutiger) bzw. nächster geplanter Termin eines Trainings
function lastDay(t, ref = today()) {
  for (let i = 0; i < 42; i++) { const d = addDays(ref, -i); if (plannedOn(t, d)) return d; }
  return addDays(ref, -((ref.getDay() - TYPES[t].wd + 7) % 7));
}
function nextDay(t, ref = today()) {
  for (let i = 1; i <= 42; i++) { const d = addDays(ref, i); if (plannedOn(t, d)) return d; }
  return addDays(ref, 7);
}
// geplanter Tag des Trainings in derselben Woche wie ref (nicht in der Zukunft); ohne Plan im Monat: null
function snapDay(t, ref) {
  const wds = planWdsIn(t, ref.getMonth() + 1);
  if (!wds.length) return null;
  const mon = addDays(ref, -((ref.getDay() + 6) % 7));
  const c = wds.map(w => { const d = addDays(mon, w - 1); return d > today() && ref <= today() ? addDays(d, -7) : d; });
  c.sort((a, b) => Math.abs(a - ref) - Math.abs(b - ref));
  return c[0];
}
// reguläre Trainingstage der bevorzugten Trainings ohne Eintrag, neueste zuerst
function openDatesIn(from, to) {
  const out = [];
  for (let d = new Date(to); d >= from; d = addDays(d, -1)) {
    const k = typeForDate(iso(d));
    if (k && !hasEntry(iso(d))) out.push({ key: iso(d), date: iso(d), type: k });
  }
  return out;
}
const openDates = weeks => openDatesIn(addDays(today(), -weeks * 7), today());
// Standard: letzter Termin des ersten bevorzugten Trainings (meist Dienstag). Ist er erfasst,
// der nächste noch offene bevorzugte Trainingstag danach – sonst derselbe Wochentag eine Woche später.
function newDraft() {
  const std = stdType();
  let d = lastDay(std), t = typeForDate(iso(d), std) || std;
  if (hasEntry(iso(d))) {
    const next = openDatesIn(addDays(d, 1), today()).reverse()[0];
    if (next) { d = parse(next.date); t = next.type; } else { d = nextDay(std); t = typeForDate(iso(d), std) || std; }
  }
  return { id: null, type: t, date: iso(d), items: defaultsFor(t), custom: '', n: 1, qual: null, free: false, addCat: false, showQual: false };
}
// Nachtragen: Zeitraum (Standard 8 Wochen), Auswahl, angepasste Inhalte je Termin
function bulkRange(b) {
  const t = today();
  if (b.range === 'year') return { from: new Date(t.getFullYear(), 0, 1), to: t };
  if (b.range === 'custom') {
    let f = parse(b.from), u = parse(b.to);
    if (u > t) u = t;
    if (f > u) { const x = f; f = u; u = x; }
    return { from: f, to: u };
  }
  return { from: addDays(t, -LOOKBACK * 7), to: t };
}
// Kandidaten: offene Di/Do im Zeitraum – oder Termine einer eingelesenen Terminliste (ohne bereits erfasste Tage)
const bulkList = b => {
  if (b.src === 'list') return b.items.filter(c => !hasEntry(c.date));
  const r = bulkRange(b); return openDatesIn(r.from, r.to);
};
function preselect(b) {
  if (b.src === 'list') { b.sel = new Set(bulkList(b).map(c => c.key)); return; }
  const latest = E.reduce((m, e) => (e.date > m ? e.date : m), '');
  b.sel = new Set(bulkList(b).filter(c => c.type === stdTypeFor(parse(c.date).getMonth() + 1) && c.date > latest).map(c => c.key));
}
function newBulk() {
  const t = today(), b = { range: '8w', from: iso(new Date(t.getFullYear(), 0, 1)), to: iso(t), sel: new Set(), over: {} };
  preselect(b);
  return b;
}
const pickOf = c => bulk.over[c.key] || (c.items ? { type: c.type, items: c.items.slice(), custom: c.custom || '', n: c.n || 1 } : { type: c.type, items: defaultsFor(c.type), custom: '', n: 1 });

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
  if (!opts.pop) syncHistory(v);
  render();
  if (!opts.keepScroll) window.scrollTo(0, 0);
}
// Zurück-Taste (Android) bzw. Zurück-Geste führt von jeder Ansicht zur Übersicht, von dort aus der App
function syncHistory(v) {
  try {
    const cur = history.state && history.state.v;
    if (v === 'home') { if (cur && cur !== 'home') { ignorePop = true; history.back(); } }
    else if (!cur || cur === 'home') history.pushState({ v }, '');
    else history.replaceState({ v }, '');
  } catch (err) { /* ohne Verlauf weiter */ }
}
function render() {
  if (view === 'home') renderHome();
  else if (view === 'entry') { if (!draft) draft = newDraft(); renderEntry(); }
  else if (view === 'bill') renderBill();
  else if (view === 'prof') renderProf();
}

// ---------- Installation ----------
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = () => /Android/i.test(navigator.userAgent);
function installCard() {
  if (isStandalone() || S.hideInstall) return '';
  let how;
  if (installEvt) how = '<button class="btn primary" data-act="install">App installieren</button>';
  else if (isIOS()) how = '<div class="small">In Safari: <b>Teilen</b> › <b>„Zum Home-Bildschirm“</b></div>';
  else if (isAndroid()) how = '<div class="small">Browser-Menü <b>⋮</b> › <b>„App installieren“</b> oder „Zum Startbildschirm hinzufügen“</div>';
  else return '';
  return `<div class="card install"><div class="row"><img src="emblem.png" alt="" width="44" height="44"><div class="grow"><b>Als App installieren</b>
    <div class="small muted">Dann startet sie über ein eigenes Symbol und funktioniert offline. Einträge im Browser und in der installierten App werden getrennt gespeichert – am besten nur die App nutzen.</div></div></div>
    <div class="row inst">${how}<button class="btn link" data-act="hide-install">Ausblenden</button></div></div>`;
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
    <img src="emblem.png" alt="" width="64" height="64">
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
  h += installCard();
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
    h += `<div class="card empty" style="margin-top:16px"><img src="emblem.png" alt="" width="88" height="88">
      <p>Hier erscheinen deine Trainingseinheiten, nach Monaten sortiert. Vergangene Termine trägst du über „Nachtragen“ mit wenigen Tipps nach.</p>
      <div class="stack"><button class="btn primary block" data-act="new">${icon.plus}Erste Einheit erfassen</button>
      <button class="btn block" data-act="list-import">${icon.list}Terminliste einlesen</button></div></div>`;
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
  const pq = qualOn(d.date), q = d.qual || pq, rate = orig && orig.billed ? orig.billed.rate : S.rates[q];
  const cat = S.catalog[d.type];
  const extra = d.items.filter(l => !cat.some(c => c.l === l));
  const dup = E.some(e => e.date === d.date && e.id !== d.id);
  const abw = !plannedOn(d.type, dt), mon = dt.getMonth() + 1;
  if (orig && orig.billed) {
    h += `<div class="alert"><b>Bereits abgerechnet am ${dmy(parse(orig.billed.on))}</b>Der Satz von ${eur(orig.billed.rate)} je TE bleibt erhalten.
      <div><button type="button" class="btn link" data-act="unbill-one" style="padding:0">Wieder als offen markieren</button></div></div>`;
  }
  const vis = ORDER.filter(k => S.prefs.includes(k) || k === d.type);
  h += `<div><span class="lbl">Training</span><div class="opts" role="radiogroup" aria-label="Training">
    ${vis.map(k => `<button type="button" class="opt" data-type="${k}" role="radio" aria-checked="${d.type === k}">
      <span class="ti" aria-hidden="true">${TICON[k]}</span><span class="ot"><b>${TYPES[k].title}</b><small>${(() => { const w = planWdsIn(k, mon); return w.length ? (d.free ? 'sonst ' : '') + w.map(x => WDL[x]).join(' / ') : 'im ' + MON[mon - 1] + ' nicht geplant'; })()}</small></span><span class="rd" aria-hidden="true"></span></button>`).join('')}
  </div></div>`;
  const quick = editing ? [] : openDates(6).filter(x => x.date !== d.date).slice(0, 4);
  h += `<div><label class="lbl" for="f-date">Datum</label><div class="datebox">
      <button type="button" class="icon-btn" data-week="-1" aria-label="Eine Woche zurück">${icon.left}</button>
      <input class="inp" type="date" id="f-date" value="${esc(d.date)}" max="${iso(addDays(today(), 60))}" required>
      <button type="button" class="icon-btn" data-week="1" aria-label="Eine Woche vor">${icon.right}</button></div>
    <div class="hint">${WDL[dt.getDay()]}, ${dmy(dt)}${abw ? ' · <b class="abwtxt">abweichender Termin</b>' : ''}</div>
    ${dup ? '<div class="warn">An diesem Tag ist bereits ein Termin erfasst – mehrere TE besser unten bei „Anzahl TE“ angeben.</div>' : ''}
    ${quick.length ? `<div class="qd"><span class="small muted">Noch nicht erfasst:</span><div class="chips qgrid">${quick.map(x => { const qd = parse(x.date); return `<button type="button" class="chip sm" data-qd="${x.date}">${WD[qd.getDay()]} ${dm(qd)}</button>`; }).join('')}</div></div>` : ''}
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
      <b>${esc(Q(q).full)}</b> <span class="muted num">· ${eur(rate)} je TE</span>${!d.qual ? ` <span class="tag">laut Profil am ${dm(dt)}</span>` : ' <span class="tag abw">nur diese Einheit</span>'}</div>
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
  const list = bulkList(bulk), r = bulkRange(bulk), rateOf = c => S.rates[qualOn(c.date)], qNow = qualNow(), rate = S.rates[qNow];
  const chosenC = list.filter(c => bulk.sel.has(c.key)), chosen = chosenC.map(pickOf);
  const te = sum(chosen.map(x => x.n)), amount = r2(sum(chosenC.map(c => rateOf(c) * pickOf(c).n)));
  const qs = [...new Set(chosenC.map(c => qualOn(c.date)))];
  let h;
  if (bulk.src === 'list') {
    const m = bulk.meta, hidden = bulk.items.length - list.length;
    h = `<div class="card listinfo"><div class="row"><span class="ic">${icon.list}</span><div class="grow"><b>Terminliste${m.group ? ' · ' + esc(m.group) : ''}</b>
      <div class="small muted">${dmy(parse(m.from))} – ${dmy(parse(m.to))} · ${plural(bulk.items.length, 'Termin', 'Termine')}${hidden ? ` · ${hidden} schon bei dir erfasst (ausgeblendet)` : ''}</div></div></div>
      <div class="small" style="margin-top:8px">Abgerechnet wird mit deiner eigenen Qualifikation laut Profil – zum jeweiligen Datum (aktuell ${esc(Q(qNow).full)}, ${eur(rate)} je TE).</div>
      <button type="button" class="btn link" data-act="list-discard" style="padding:0">Terminliste verwerfen</button></div>`;
    if (!list.length) return h + `<div class="card empty"><img src="emblem.png" alt="" width="72" height="72"><p>Alle Termine dieser Liste sind bei dir bereits erfasst.</p></div>`;
  } else {
    h = `<div><span class="lbl">Zeitraum</span><div class="seg" role="group" aria-label="Zeitraum">
      ${[['8w', `${LOOKBACK} Wochen`], ['year', 'Seit 1. Januar'], ['custom', 'Von – bis']].map(([k, l]) => `<button type="button" data-range="${k}" aria-pressed="${bulk.range === k}">${l}</button>`).join('')}</div>
    ${bulk.range === 'custom' ? `<div class="grid2 pair" style="margin-top:10px"><label class="f"><span>Von</span><input class="inp" type="date" id="b-from" value="${esc(bulk.from)}" max="${iso(today())}"></label>
      <label class="f"><span>Bis</span><input class="inp" type="date" id="b-to" value="${esc(bulk.to)}" max="${iso(today())}"></label></div>` : ''}
    <div class="hint">${dmy(r.from)} – ${dmy(r.to)} · ${(() => { const ws = [...new Set(prefTypes().flatMap(k => PLAN_WDS.filter(w => S.plan[k][w])))].sort((a, b) => a - b); return ws.length ? ws.map(w => WDL[w] + 'e').join(', ').replace(/, ([^,]*)$/, ' und $1') + ' laut Trainingsplan' : 'Trainingstage'; })()} ohne Eintrag</div>
    <button type="button" class="btn link" data-act="list-import" style="padding:0">${icon.list} Terminliste von anderen einlesen</button></div>`;
    if (!list.length) return h + `<div class="card empty"><img src="emblem.png" alt="" width="72" height="72"><p>In diesem Zeitraum ist jeder Dienstag und Donnerstag bereits erfasst.</p>
    ${bulk.range === '8w' ? '<button type="button" class="btn" data-range="year">Seit 1. Januar prüfen</button>' : ''}</div>`;
  }
  h += `<div class="tip">${icon.edit}<span><b>Lange auf einen Termin drücken</b>, um Inhalt, eigenen Eintrag oder Anzahl TE anzupassen. Sonst gilt die Voreinstellung.</span></div>`;
  const wds = [...new Set(list.map(c => parse(c.date).getDay()))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  h += `<div class="chips">${wds.length > 1 ? wds.map(w => `<button type="button" class="chip sm" data-pick="wd:${w}">Alle ${WDL[w]}e</button>`).join('') : ''}
    <button type="button" class="chip sm" data-pick="all">Alle</button><button type="button" class="chip sm" data-pick="none">Keine</button></div>`;
  const groups = {};
  list.forEach(c => { (groups[c.date.slice(0, 7)] = groups[c.date.slice(0, 7)] || []).push(c); });
  for (const ym of Object.keys(groups)) {
    const [y, m] = ym.split('-').map(Number), g = groups[ym], all = g.every(c => bulk.sel.has(c.key));
    h += `<div class="month" style="margin-top:6px"><h3><span>${MON[m - 1]} ${y}</span><button type="button" class="mlink" data-month="${ym}">${all ? 'Monat abwählen' : 'Ganzer Monat'}</button></h3><div class="list">${g.map(c => {
      const dt = parse(c.date), on = bulk.sel.has(c.key), pk = pickOf(c), t = TYPES[pk.type], adj = !!bulk.over[c.key], abw = !plannedOn(pk.type, dt);
      return `<button type="button" class="item pick" data-sel="${esc(c.key)}" aria-pressed="${on}">
        <span class="cb" aria-hidden="true">${icon.check}</span>
        <span class="date${abw ? ' abw' : ''}"><i>${WD[dt.getDay()]}</i><b>${pad(dt.getDate())}</b></span>
        <span><span class="t">${esc(t.title)}${abw ? ' <span class="tag abw">abweichend</span>' : ''}${adj ? ' <span class="tag abw">angepasst</span>' : ''}</span><span class="c">${esc(contentOf(pk) || 'ohne Inhalt')}</span></span>
        <span class="a num">${eur(r2(rateOf(c) * pk.n))}<small>${teTxt(pk.n)}</small></span></button>`;
    }).join('')}</div></div>`;
  }
  h += `<div class="sum"><div><span>Auswahl</span><div class="small">${plural(chosen.length, 'Termin', 'Termine')} · ${teTxt(te)}${qs.length > 1 ? ' · Sätze laut Qualifikationsverlauf' : qs.length ? ` × ${eur(S.rates[qs[0]])} (${esc(Q(qs[0]).full)})` : ''}</div></div><b>${eur(amount)}</b></div>`;
  h += `<button type="button" class="btn primary block big" data-act="bulk-save"${chosen.length ? '' : ' disabled'}>${icon.check}${chosen.length ? plural(chosen.length, 'Termin', 'Termine') + ' nachtragen' : 'Termine auswählen'}</button>`;
  return h;
}
// Langer Druck auf einen Termin: Inhalt für diesen Termin anpassen
function editPick(key) {
  const c = bulkList(bulk).find(x => x.key === key); if (!c) return;
  const cur = pickOf(c), st = { type: cur.type, items: cur.items.slice(), custom: cur.custom, n: cur.n }, dt = parse(c.date);
  const kinds = ORDER.filter(k => S.prefs.includes(k) || k === c.type);
  const el = document.createElement('div');
  el.className = 'scrim';
  el.innerHTML = '<div class="dlg sheet" role="dialog" aria-modal="true" aria-labelledby="sh-t"></div>';
  const draw = () => {
    const ta = el.querySelector('#sh-custom'); if (ta) st.custom = ta.value;
    const t = TYPES[st.type], cat = S.catalog[st.type], extra = st.items.filter(l => !cat.some(x => x.l === l));
    el.firstChild.innerHTML = `<h2 id="sh-t">${WDL[dt.getDay()]}, ${dmy(dt)}</h2><p>${esc(t.title)} · Inhalt nur für diesen Termin</p>
    ${kinds.length > 1 ? `<div class="seg" role="group" aria-label="Training" style="margin-bottom:14px">${kinds.map(k => `<button type="button" data-st="${k}" aria-pressed="${st.type === k}">${TYPES[k].short}</button>`).join('')}</div>` : ''}
    <div class="chips">${cat.map(x => x.l).concat(extra).map(l => `<button type="button" class="chip" data-si="${esc(l)}" aria-pressed="${st.items.includes(l)}"><span class="dot"></span>${esc(l)}</button>`).join('')}</div>
    <label class="f" style="margin-top:14px"><span>Eigener Eintrag</span><textarea class="inp" id="sh-custom" rows="2" maxlength="300" placeholder="${esc(t.ph)}">${esc(st.custom)}</textarea></label>
    <div style="margin-top:14px"><span class="lbl">Anzahl TE <span class="muted">· 1 TE = ${TE_MIN} min</span></span><div class="dur">
      <button type="button" class="icon-btn" data-sn="-1" aria-label="Eine TE weniger">${icon.minus}</button>
      <output id="sh-n">${st.n}<small>TE · ${st.n * TE_MIN} min</small></output>
      <button type="button" class="icon-btn" data-sn="1" aria-label="Eine TE mehr">${icon.plus}</button></div></div>
    <div class="btns" style="margin-top:18px"><button type="button" class="btn" data-r="0">Abbrechen</button><button type="button" class="btn primary" data-r="1">Übernehmen</button></div>
    ${bulk.over[key] ? '<button type="button" class="btn link" data-r="reset" style="display:flex;margin:6px auto 0">Auf Voreinstellung zurücksetzen</button>' : ''}`;
  };
  const close = () => { el.remove(); const i = closers.indexOf(close); if (i >= 0) closers.splice(i, 1); };
  el.addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (!b) { if (ev.target === el) close(); return; }
    if (b.dataset.st) { if (b.dataset.st !== st.type) { st.type = b.dataset.st; st.items = defaultsFor(st.type); draw(); } return; }
    if (b.dataset.si != null) { const l = b.dataset.si; st.items = st.items.includes(l) ? st.items.filter(x => x !== l) : st.items.concat(l); b.setAttribute('aria-pressed', st.items.includes(l)); return; }
    if (b.dataset.sn) { st.n = Math.min(6, Math.max(1, st.n + Number(b.dataset.sn))); el.querySelector('#sh-n').innerHTML = `${st.n}<small>TE · ${st.n * TE_MIN} min</small>`; return; }
    if (b.dataset.r === '0') return close();
    if (b.dataset.r === 'reset') { delete bulk.over[key]; close(); return renderEntry(); }
    if (b.dataset.r === '1') {
      st.custom = el.querySelector('#sh-custom').value.trim();
      if (!st.items.length && !st.custom) return toast('Bitte einen Inhalt auswählen oder eintragen.');
      bulk.over[key] = st; bulk.sel.add(key); close(); renderEntry();
    }
  });
  draw();
  closers.push(close);
  layerEl.appendChild(el);
  if (navigator.vibrate) try { navigator.vibrate(12); } catch (err) { /* egal */ }
}
function saveBulk() {
  const list = bulkList(bulk).filter(c => bulk.sel.has(c.key));
  if (!list.length) return;
  const snap = JSON.stringify({ S, E });
  list.forEach((c, i) => { const pk = pickOf(c); E.push({ id: uid(), created: Date.now() + i, date: c.date, type: pk.type || c.type, items: pk.items.slice(), custom: pk.custom, n: pk.n, qual: null }); });
  persist(); bulk = null; mode = 'one'; draft = null;
  go('home');
  toast(`${plural(list.length, 'Termin', 'Termine')} nachgetragen`, () => restore(snap));
}
function setType(t) {
  draft.typeSet = true;   // selbst gewählt → bleibt beim Datumswechsel erhalten
  if (draft.type === t) return;
  draft.type = t;
  if (!draft.free) { const sd = snapDay(t, parse(draft.date)); if (sd) draft.date = iso(sd); else draft.free = true; }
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
  const open = E.filter(e => !e.billed).map(e => e.date).sort();
  const last = E.reduce((mx, e) => (e.date > mx ? e.date : mx), iso(t));
  bill = { mode: 'month', y, m, q: Math.floor(m / 3), from: open[0] || iso(new Date(t.getFullYear(), t.getMonth(), 1)), to: last };
}
function period() {
  const b = bill;
  if (b.mode === 'month') return { from: new Date(b.y, b.m, 1), to: new Date(b.y, b.m + 1, 0), label: `${MON[b.m]} ${b.y}`, sub: 'Monat', key: `${b.y}-${pad(b.m + 1)}` };
  if (b.mode === 'quarter') return { from: new Date(b.y, b.q * 3, 1), to: new Date(b.y, b.q * 3 + 3, 0), label: `${b.q + 1}. Quartal ${b.y}`, sub: `${MONS[b.q * 3]} – ${MONS[b.q * 3 + 2]}`, key: `${b.y}-Q${b.q + 1}` };
  if (b.mode === 'year') return { from: new Date(b.y, 0, 1), to: new Date(b.y, 11, 31), label: `Jahr ${b.y}`, sub: 'Januar – Dezember', key: `${b.y}` };
  if (b.mode === 'range') {
    let f = parse(b.from), u = parse(b.to);
    if (f > u) { const x = f; f = u; u = x; }
    const label = f.getFullYear() === u.getFullYear() ? `${dm(f)} – ${dmy(u)}` : `${dmy(f)} – ${dmy(u)}`;
    return { from: f, to: u, label, sub: 'Zeitraum', key: `${iso(f)}_bis_${iso(u)}` };
  }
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
    if (!g) groups.push(g = { key, type: e.type, qual: q, rate: r, te: 0, terms: 0, abw: 0, amount: 0, wds: new Set() });
    g.te += e.n; g.terms++; if (isAbw(e)) g.abw++; else g.wds.add(parse(e.date).getDay()); g.amount = r2(g.amount + amountOf(e));
  });
  groups.sort((a, b) => (a.type === b.type ? Q(a.qual).lvl - Q(b.qual).lvl : ORDER.indexOf(a.type) - ORDER.indexOf(b.type)));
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
  let h = `<div class="seg five" role="group" aria-label="Zeitraum">${[['month', 'Monat'], ['quarter', 'Quartal'], ['year', 'Jahr'], ['range', 'Von–bis'], ['open', 'Offen']].map(([k, l]) => `<button data-mode="${k}" aria-pressed="${bill.mode === k}">${l}</button>`).join('')}</div>`;
  if (bill.mode === 'range') {
    h += `<div class="grid2 pair" style="margin-top:10px"><label class="f"><span>Von</span><input class="inp" type="date" id="r-from" value="${esc(bill.from)}"></label>
      <label class="f"><span>Bis</span><input class="inp" type="date" id="r-to" value="${esc(bill.to)}"></label></div>
      <div class="hint">${esc(p.label)} · alle Einheiten in diesem Zeitraum</div>`;
  } else {
    h += `<div class="per">${p.open ? '<span></span>' : `<button class="icon-btn" data-shift="-1" aria-label="Zurück">${icon.left}</button>`}
    <div class="lab">${esc(p.label)}<small>${esc(p.sub)}</small></div>
    ${p.open ? '<span></span>' : `<button class="icon-btn" data-shift="1" aria-label="Weiter">${icon.right}</button>`}</div>`;
  }
  h += '<div style="margin-top:16px">';
  const miss = missing();
  if (list.length && miss.length) h += `<div class="alert"><b>Profil unvollständig</b>Es fehlt: ${esc(miss.join(', '))}. <button class="btn link" data-go="prof" style="padding:0;min-height:0">Ergänzen</button></div>`;
  if (!list.length) {
    h += `<div class="card empty"><img src="emblem.png" alt="" width="88" height="88"><p>Keine Einheiten ${p.open ? 'offen' : 'in diesem Zeitraum'}.</p>
      ${p.open ? '' : '<button class="btn" data-mode="open">Offene Einheiten anzeigen</button>'}</div></div>`;
    $('#bill').innerHTML = h; return;
  }
  const q1 = s.quals.length === 1 ? Q(s.quals[0]).full : 'Qualifikation unterschiedlich';
  h += `<div class="card bill">
    <div class="top"><div><h2>${esc(S.name || 'Name fehlt')}</h2><p>${esc(q1)}${s.uniform ? ' · ' + eur(s.groups[0].rate) + ' je TE' : ''}</p></div>
      <div class="total"><b>${eur(s.total)}</b><span>${teTxt(s.te)} · ${hrs(s.te)}</span></div></div>
    <table class="brk"><tbody>
      ${s.groups.map(g => `<tr><td><b>${esc(TYPES[g.type].title)}</b>${g.wds.size ? ' · ' + [...g.wds].sort().map(advOf).join(', ') : ''}<small>${esc(groupDetail(g, s.mixedQual))}</small></td><td>${eur(g.amount)}</td></tr>`).join('')}
      <tr class="tot"><td>Gesamt<small>${esc(totalDetail(s))}</small></td><td>${eur(s.total)}</td></tr>
    </tbody></table></div>`;
  const mixedState = openIn.length > 0 && openIn.length < list.length;
  const qCount = {}; list.forEach(e => { const q = effQual(e); qCount[q] = (qCount[q] || 0) + 1; });
  const mainQ = Object.keys(qCount).sort((a, b) => qCount[b] - qCount[a])[0];
  h += `<div class="sec">Einzelaufstellung <small>${openIn.length === list.length ? 'alle offen' : openIn.length ? `${openIn.length} offen` : 'alle abgerechnet'}</small></div>
    <div class="card det" style="padding:0">${list.map(e => {
      const dt = parse(e.date), abw = isAbw(e);
      return `<div class="r"><b${abw ? ' class="abwtxt"' : ''}>${WD[dt.getDay()]} ${dm(dt)}${abw ? '*' : ''}</b><span><i class="tt">${TYPES[e.type].short}</i> ${esc(contentOf(e) || '–')}${e.billed && mixedState ? ' <span class="tag ok">abgerechnet</span>' : ''}${effQual(e) !== mainQ ? ' · <b>' + esc(Q(effQual(e)).full) + '</b>' : ''}</span><em>${eur(amountOf(e))}<small>${teTxt(e.n)}</small></em></div>`;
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
    groups: s.groups.map(g => ({ label: TYPES[g.type].title + (g.wds.size ? ` (${[...g.wds].sort().map(advOf).join(', ')})` : ''), detail: groupDetail(g, s.mixedQual), amount: eur(g.amount) })),
    total: { detail: totalDetail(s), amount: eur(s.total) },
    mixedQual: s.mixedQual, hasAbw: s.abw > 0,
    rows: list.map((e, i) => {
      const dt = parse(e.date), abw = isAbw(e);
      return { no: String(i + 1), date: dmy(dt), day: WD[dt.getDay()] + (abw ? '*' : ''), abw, art: TYPES[e.type].short, content: contentOf(e) || '–', qual: Q(effQual(e)).full, te: fNum.format(e.n), amount: eur(amountOf(e)) };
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
  const cur = qualNow();
  return QUALS.map(x => `<button type="button" class="ql" role="radio" aria-checked="${cur === x.id}" data-pq="${x.id}">
    <span class="steps" aria-hidden="true">${[1, 2, 3, 4].map(i => `<i class="${i <= x.lvl ? 'on' : ''}"></i>`).join('')}</span>
    <span><b>${esc(x.name)}</b><small>${esc(x.id === 'a' || x.id === 'b' ? x.sub : 'Stufe ' + x.lvl)}</small></span>
    <span class="rate">${eur(S.rates[x.id])}<small class="muted"> / TE</small></span></button>`).join('');
}
function histHtml() {
  const h = S.qhist;
  const rows = h.map((x, i) => ({ x, i })).reverse().map(({ x, i }) => {
    const until = h[i + 1] ? dmy(addDays(parse(h[i + 1].from), -1)) : null;
    const when = x.from ? `ab ${dmy(parse(x.from))}${until ? ` bis ${until}` : ''}` : (until ? `bis ${until}` : 'durchgehend');
    return `<div class="qh-r"><span class="steps sm" aria-hidden="true">${[1, 2, 3, 4].map(k => `<i class="${k <= Q(x.qual).lvl ? 'on' : ''}"></i>`).join('')}</span>
      <span><b>${esc(Q(x.qual).full)}</b><small>${when} · ${eur(S.rates[x.qual])} je TE</small></span>
      ${i > 0 ? `<button type="button" class="del" data-qdel="${i}" aria-label="Wechsel ab ${dmy(parse(x.from))} entfernen">${icon.x}</button>` : '<span></span>'}</div>`;
  }).join('');
  return `<div class="card qh" style="margin-top:10px">${h.length > 1 ? `<span class="lbl">Verlauf</span>${rows}` : ''}
    <div class="hint" style="margin-top:${h.length > 1 ? 8 : 0}px">Ändert sich die Qualifikation – nach oben oder unten –, gilt sie ab dem eingetragenen Datum. Einheiten davor behalten die bisherige, abgerechnete bleiben unverändert.</div>
    <button type="button" class="btn link" data-act="q-add" style="padding:0">${icon.plus} Wechsel mit Datum eintragen</button></div>`;
}
function refreshQual() { const l = $('#ladder'), h = $('#qhist'); if (l) l.innerHTML = qualLadder(); if (h) h.innerHTML = histHtml(); }
// Qualifikation wechseln: ab Datum oder rückwirkend (Korrektur)
function qualDialog(preset) {
  const cur = qualNow(), openN = E.filter(e => !e.billed).length;
  if (preset && !E.length) { S.qhist = [{ from: '', qual: preset }]; S.qual = preset; persist(); refreshQual(); flashSaved(); return; }
  const st = { qual: preset || cur, from: isoToday(), retro: false };
  const el = document.createElement('div');
  el.className = 'scrim';
  el.innerHTML = '<div class="dlg sheet" role="dialog" aria-modal="true" aria-labelledby="qd-t"></div>';
  const draw = () => {
    el.firstChild.innerHTML = `<h2 id="qd-t">Qualifikation ändern</h2>
      <p>Bisher: ${esc(Q(cur).full)} (${eur(S.rates[cur])} je TE)</p>
      <span class="lbl">Neue Qualifikation</span>
      <div class="qmini" role="radiogroup" aria-label="Neue Qualifikation">${QUALS.map(x => `<button type="button" data-nq="${x.id}" role="radio" aria-pressed="${st.qual === x.id}" aria-checked="${st.qual === x.id}">${esc(x.name)}<small>${esc(x.id === 'a' || x.id === 'b' ? x.sub : 'Stufe ' + x.lvl)} · ${eur(S.rates[x.id])}</small></button>`).join('')}</div>
      <label class="f" style="margin-top:14px"><span>Gültig ab</span><input class="inp" type="date" id="qd-from" value="${esc(st.from)}"${st.retro ? ' disabled' : ''}></label>
      <label class="check"><input type="checkbox" id="qd-retro"${st.retro ? ' checked' : ''}> Korrektur: rückwirkend für alle offenen Einheiten</label>
      <div class="hint" id="qd-info" style="margin:0 0 14px">${qdInfo()}</div>
      <div class="btns"><button type="button" class="btn" data-r="0">Abbrechen</button><button type="button" class="btn primary" data-r="1"${st.qual === cur && !st.retro && qualOn(st.from) === st.qual ? ' disabled' : ''}>Übernehmen</button></div>`;
  };
  const qdInfo = () => {
    if (st.retro) return `Alle ${plural(openN, 'offene Einheit', 'offenen Einheiten')} werden mit ${esc(Q(st.qual).full)} abgerechnet. Abgerechnete bleiben unverändert.`;
    const before = E.filter(e => !e.billed && e.date < st.from).length, after = E.filter(e => !e.billed && e.date >= st.from).length;
    return `${plural(after, 'offene Einheit', 'offene Einheiten')} ab ${dmy(parse(st.from))} ${after === 1 ? 'erhält' : 'erhalten'} die neue Qualifikation; ${before} davor ${before === 1 ? 'behält' : 'behalten'} die bisherige.`;
  };
  const close = () => { el.remove(); const i = closers.indexOf(close); if (i >= 0) closers.splice(i, 1); };
  el.addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (!b) { if (ev.target === el) close(); return; }
    if (b.dataset.nq) { st.qual = b.dataset.nq; return draw(); }
    if (b.dataset.r === '0') return close();
    if (b.dataset.r === '1') {
      const snap = JSON.stringify({ S, E });
      if (st.retro) S.qhist = [{ from: '', qual: st.qual }];
      else S.qhist = cleanHist(S.qhist.filter(x => x.from !== st.from).concat({ from: st.from, qual: st.qual }));
      S.qual = qualNow(); persist(); close(); refreshQual();
      toast(st.retro ? `Qualifikation korrigiert: ${Q(st.qual).full}` : `${Q(st.qual).full} ab ${dmy(parse(st.from))}`, () => restore(snap));
    }
  });
  el.addEventListener('change', ev => {
    if (ev.target.id === 'qd-from' && ev.target.value) { st.from = ev.target.value; draw(); }
    if (ev.target.id === 'qd-retro') { st.retro = ev.target.checked; draw(); }
  });
  draw();
  closers.push(close);
  layerEl.appendChild(el);
}
function catalogList() {
  const t = profDay;
  return `<div class="catalog">${S.catalog[t].map((c, i) => `<div class="ci">
      <button type="button" class="star" data-star="${i}" aria-pressed="${!!c.d}" aria-label="${c.d ? 'Nicht mehr voreingestellt' : 'Als Voreinstellung'}: ${esc(c.l)}">${icon.star}</button>
      <span>${esc(c.l)}</span>
      <button type="button" class="del" data-delcat="${i}" aria-label="${esc(c.l)} entfernen">${icon.x}</button></div>`).join('')}</div>
    <div class="addrow"><input class="inp" id="p-newcat" maxlength="60" placeholder="Neuer Inhalt"><button type="button" class="btn dark" data-act="addcat">Hinzufügen</button></div>`;
}
function planSummary(k) {
  const parts = PLAN_WDS.filter(w => S.plan[k][w]).map(w => `${advOf(w)} ${monthsLabel(S.plan[k][w])}`);
  return parts.length ? parts.join(' · ') : 'kein Termin geplant';
}
function prefsHtml() {
  return ORDER.map(k => `<button type="button" class="opt" data-pref="${k}" role="checkbox" aria-checked="${S.prefs.includes(k)}">
    <span class="ti" aria-hidden="true">${TICON[k]}</span><span class="ot"><b>${TYPES[k].title}</b><small>${esc(planSummary(k))}</small></span><span class="cbx" aria-hidden="true">${icon.check}</span></button>`).join('');
}
function renderProf() {
  if (!S.prefs.includes(profDay)) profDay = stdType();
  const ok = ibanOk(S.iban);
  let h = `<div class="sec">Persönliche Daten <span class="saved" id="saved">Gespeichert</span></div><div class="card stack">
    <label class="f"><span>Name</span><input class="inp" data-s="name" value="${esc(S.name)}" autocomplete="name" placeholder="Vor- und Nachname"></label>
    <label class="f"><span>Anschrift (optional)</span><textarea class="inp" data-s="address" rows="2" autocomplete="street-address" placeholder="Straße Nr.&#10;PLZ Ort">${esc(S.address)}</textarea></label>
    <label class="f"><span>Verein</span><input class="inp" data-s="club" value="${esc(S.club)}"></label>
    <label class="f"><span>Gruppe / Abteilung (optional)</span><input class="inp" data-s="group" value="${esc(S.group)}" placeholder="z. B. Laufgruppe Dienstag"></label></div>`;
  h += `<div class="sec">Bevorzugtes Training</div><div class="opts" role="group" aria-label="Bevorzugtes Training" id="prefs">${prefsHtml()}</div>
    <div class="hint">Antippen: auswählen (mehrere möglich). <b>Lange drücken:</b> Wochentag und Monate festlegen – z. B. Dienstag und Donnerstag im Winter tauschen. Nur ausgewählte Trainings erscheinen beim Erfassen und Nachtragen.</div>`;
  h += `<div class="sec">Qualifikation <small>heute gültig</small></div><div class="qual" role="radiogroup" aria-label="Qualifikation" id="ladder">${qualLadder()}</div>
    <div id="qhist">${histHtml()}</div>`;
  h += `<div class="sec">Vergütung je TE <small>1 TE = ${TE_MIN} min</small></div><div class="card stack">
    <div class="rates">${QUALS.map(x => `<label class="r"><span><b>${esc(x.name)}</b><small>${esc(x.id === 'a' || x.id === 'b' ? x.sub : 'Stufe ' + x.lvl)}</small></span><span class="unit"><input class="inp" inputmode="decimal" data-rate="${x.id}" value="${f2.format(S.rates[x.id])}"><em>€/TE</em></span></label>`).join('')}</div>
    <div class="hint" style="margin:0">Pro Termin wird standardmäßig 1 TE abgerechnet. Mehrere TE gibst du beim Erfassen unter „Anzahl TE“ an.</div></div>`;
  h += `<div class="sec">Bankverbindung</div><div class="card stack">
    <label class="f"><span>Kontoinhaber</span><input class="inp" data-s="holder" value="${esc(S.holder)}" placeholder="${esc(S.name || 'wie Name')}" autocomplete="name"></label>
    <label class="f"><span>IBAN</span><input class="inp mono" data-s="iban" id="p-iban" value="${esc(ibanFmt(S.iban))}" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="DE00 0000 0000 0000 0000 00">
      <div class="hint ${ok === true ? 'ok' : ok === false ? 'bad' : ''}" id="iban-hint">${ok === true ? 'IBAN gültig' : ok === false ? 'IBAN prüfen – Prüfziffer oder Länge stimmt nicht' : 'Wird für die Auszahlung benötigt'}</div></label>
    <div class="grid2 pair"><label class="f"><span>BIC (optional)</span><input class="inp mono" data-s="bic" value="${esc(S.bic)}" autocapitalize="characters" spellcheck="false"></label>
    <label class="f"><span>Bank (optional)</span><input class="inp" data-s="bank" value="${esc(S.bank)}"></label></div></div>`;
  h += `<div class="sec">Voreinstellungen</div><div class="card stack">
    ${prefTypes().length > 1 ? `<div class="seg" role="group" aria-label="Training">${prefTypes().map(k => `<button type="button" data-pday="${k}" aria-pressed="${profDay === k}">${TYPES[k].short}</button>`).join('')}</div>` : ''}
    <div><span class="lbl">Inhalte ${esc(TYPES[profDay].title)} · <span style="color:var(--blf-orange)">★</span> = voreingestellt</span>${catalogList()}</div></div>`;
  if (!listRange) initListRange();
  h += `<div class="sec">Terminliste</div><div class="card stack">
    <div class="small muted">Erfasste Termine mit Datum, Art, Inhalt und Anzahl TE an andere Abrechnende weitergeben – ohne Name, Qualifikation und Bankdaten. Wer die Datei einliest, trägt damit alles auf einmal nach und rechnet mit der eigenen Qualifikation ab.</div>
    <div class="grid2 pair"><label class="f"><span>Von</span><input class="inp" type="date" id="l-from" value="${esc(listRange.from)}"></label>
    <label class="f"><span>Bis</span><input class="inp" type="date" id="l-to" value="${esc(listRange.to)}"></label></div>
    <div class="hint" id="l-count" style="margin:0">${listCountTxt()}</div>
    <div class="btns sm1"><button type="button" class="btn" data-act="list-export">${icon.share}Weitergeben</button><button type="button" class="btn" data-act="list-import">${icon.list}Einlesen</button></div></div>`;
  h += `<div class="sec">Daten</div><div class="card stack">
    <div class="small muted">Alle Angaben bleiben ausschließlich auf diesem Gerät. ${S.lastBackup ? `Letzte Sicherung: ${dmy(parse(S.lastBackup))}.` : 'Noch keine Sicherung erstellt.'}</div>
    <div class="btns sm1"><button type="button" class="btn" data-act="backup">${icon.share}Sichern</button><button type="button" class="btn" data-act="import">${icon.up}Wiederherstellen</button></div>
    <input type="file" id="p-file" hidden>
    <button type="button" class="btn link danger" data-act="wipe">Alle Daten löschen</button></div>
    <div class="about"><img src="emblem.png" alt="" width="72" height="72"><b>TE - Abrechnung</b> · Version ${VERSION}<br>Bernauer Lauffreunde · funktioniert offline</div>`;
  $('#prof').innerHTML = h;
}
function flashSaved() { const s = $('#saved'); if (!s) return; s.classList.add('on'); clearTimeout(flashSaved.t); flashSaved.t = setTimeout(() => s.classList.remove('on'), 1200); }

// ---------- Terminliste (Termine ohne Profil-, Qualifikations- und Bankdaten) ----------
let listRange = null;
function initListRange() {
  const t = today(), last = E.reduce((m, e) => (e.date > m ? e.date : m), iso(t));
  listRange = { from: iso(new Date(t.getFullYear(), 0, 1)), to: last };
}
function listEntries() {
  if (!listRange) initListRange();
  let f = listRange.from, t = listRange.to;
  if (f > t) { const x = f; f = t; t = x; }
  return { f, t, list: E.filter(e => e.date >= f && e.date <= t).sort(byDateAsc) };
}
async function exportList() {
  const { f, t, list } = listEntries();
  if (!list.length) return toast('Im gewählten Zeitraum ist nichts erfasst.');
  const data = { app: 'TE - Abrechnung', kind: 'terminliste', v: 1, created: iso(today()), from: f, to: t, club: S.club.trim(), group: S.group.trim(),
    entries: list.map(e => ({ date: e.date, type: e.type, items: (e.items || []).slice(), custom: e.custom || '', n: e.n })) };
  const ok = await deliver(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), `TE-Terminliste_${f}_bis_${t}.json`);
  if (ok) toast(`Terminliste mit ${plural(list.length, 'Termin', 'Terminen')} erstellt`);
}
function readList(file) {
  const rd = new FileReader();
  rd.onload = () => {
    let d;
    try { d = JSON.parse(rd.result); } catch (err) { return toast('Datei ist keine gültige Terminliste.'); }
    if (!d || !Array.isArray(d.entries)) return toast('Datei ist keine Terminliste der TE - Abrechnung.');
    const okDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
    const items = d.entries.filter(x => x && okDate(x.date) && TYPES[x.type]).map((x, i) => ({
      key: `${x.date}#${x.type}#${i}`, date: x.date, type: x.type,
      items: (Array.isArray(x.items) ? x.items : []).map(v => String(v).trim().slice(0, 60)).filter(Boolean).slice(0, 12),
      custom: String(x.custom || '').slice(0, 300), n: Math.min(6, Math.max(1, Math.round(Number(x.n) || 1)))
    })).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    if (!items.length) return toast('Die Datei enthält keine Termine.');
    const dates = items.map(x => x.date).sort();
    bulk = { src: 'list', items, sel: new Set(), over: {},
      meta: { from: okDate(d.from) ? d.from : dates[0], to: okDate(d.to) ? d.to : dates[dates.length - 1], group: String(d.group || '').slice(0, 60) } };
    preselect(bulk);
    if (draft && draft.id) draft = null;
    mode = 'bulk';
    go('entry');
    toast(d.kind === 'terminliste' ? 'Terminliste eingelesen' : 'Termine eingelesen – Profildaten der Datei werden ignoriert');
  };
  rd.readAsText(file);
}
function listCountTxt() { const { list } = listEntries(); return `${plural(list.length, 'Termin', 'Termine')} im Zeitraum`; }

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
    const done = v => { el.remove(); document.removeEventListener('keydown', key); const i = closers.indexOf(cl); if (i >= 0) closers.splice(i, 1); res(v); };
    const cl = () => done(false);
    closers.push(cl);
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

// ---------- Langer Druck (Touch, Maus, Stift; am PC auch Rechtsklick) ----------
function longPress(root, sel, fn) {
  const lp = { timer: 0, fired: false, x: 0, y: 0 };
  const stop = () => { clearTimeout(lp.timer); lp.timer = 0; };
  root.addEventListener('pointerdown', ev => {
    const el = ev.target.closest(sel); if (!el || (ev.button && ev.button !== 0)) return;
    lp.fired = false; lp.x = ev.clientX; lp.y = ev.clientY; stop();
    lp.timer = setTimeout(() => { lp.timer = 0; lp.fired = true; fn(el); }, 480);
  });
  root.addEventListener('pointermove', ev => { if (lp.timer && Math.hypot(ev.clientX - lp.x, ev.clientY - lp.y) > 10) stop(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => root.addEventListener(n, stop));
  root.addEventListener('contextmenu', ev => {
    const el = ev.target.closest(sel); if (!el) return;
    ev.preventDefault();
    if (!lp.fired) { stop(); lp.fired = ev.pointerType === 'touch' || ev.button === undefined; fn(el); }
  });
  // der Klick nach einem langen Druck soll nicht zusätzlich aus-/abwählen
  root.addEventListener('click', ev => { if (lp.fired && ev.target.closest(sel)) { lp.fired = false; ev.stopPropagation(); ev.preventDefault(); } }, true);
}

// ---------- Trainingsplan eines Trainings (Wochentag × Monate) ----------
function editPlan(k) {
  const t = TYPES[k], st = {};
  PLAN_WDS.forEach(w => { st[w] = (S.plan[k][w] || []).slice(); });
  let wSel = PLAN_WDS.find(w => st[w].length) || TYPES[k].wd;
  const el = document.createElement('div');
  el.className = 'scrim';
  el.innerHTML = '<div class="dlg sheet" role="dialog" aria-modal="true" aria-labelledby="pl-t"></div>';
  const overlaps = () => {
    const out = [];
    ORDER.filter(o => o !== k && S.prefs.includes(o)).forEach(o => PLAN_WDS.forEach(w => {
      const ms = (st[w] || []).filter(m => planHas(o, w, m));
      if (ms.length) out.push(`${advOf(w)} ${monthsLabel(ms)} auch ${TYPES[o].title}`);
    }));
    return out;
  };
  const draw = () => {
    const ov = overlaps();
    el.firstChild.innerHTML = `<h2 id="pl-t">${esc(t.title)}</h2><p>Wann findet es statt? Wochentag wählen, dann die Monate antippen.</p>
      <div class="seg" role="group" aria-label="Wochentag">${PLAN_WDS.map(w => `<button type="button" data-pw="${w}" aria-pressed="${wSel === w}" aria-label="${WDL[w]}"><span class="lg">${WDL[w]}</span><span class="sh">${WD[w]}</span></button>`).join('')}</div>
      <div class="mgrid" role="group" aria-label="Monate ${WDL[wSel]}">${ALLM.map(m => `<button type="button" data-pm="${m}" aria-pressed="${st[wSel].includes(m)}">${MONS[m - 1]}</button>`).join('')}</div>
      <div class="chips" style="margin-top:10px"><button type="button" class="chip sm" data-pall="1">${WDL[wSel]}: ganzjährig</button><button type="button" class="chip sm" data-pall="0">${WDL[wSel]}: keine</button></div>
      <div class="plansum">${PLAN_WDS.map(w => `<div><span>${advOf(w)}</span><b>${monthsLabel(st[w])}</b></div>`).join('')}</div>
      ${ov.length ? `<div class="alert" style="margin:12px 0 0"><b>Überschneidung</b>${ov.map(esc).join('<br>')}<br><span class="small">Beide sind dann wählbar; vorgeschlagen wird das obere in der Liste.</span></div>` : ''}
      <div class="btns" style="margin-top:16px"><button type="button" class="btn" data-r="0">Abbrechen</button><button type="button" class="btn primary" data-r="1">Übernehmen</button></div>
      <button type="button" class="btn link" data-r="std" style="display:flex;margin:6px auto 0">Standard wiederherstellen</button>`;
  };
  const close = () => { el.remove(); const i = closers.indexOf(close); if (i >= 0) closers.splice(i, 1); };
  el.addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (!b) { if (ev.target === el) close(); return; }
    if (b.dataset.pw) { wSel = Number(b.dataset.pw); return draw(); }
    if (b.dataset.pm) { const m = Number(b.dataset.pm); st[wSel] = st[wSel].includes(m) ? st[wSel].filter(x => x !== m) : st[wSel].concat(m).sort((a, c) => a - c); return draw(); }
    if (b.dataset.pall) { st[wSel] = b.dataset.pall === '1' ? ALLM.slice() : []; return draw(); }
    if (b.dataset.r === 'std') { const d = defaultPlan()[k]; PLAN_WDS.forEach(w => { st[w] = (d[w] || []).slice(); }); wSel = PLAN_WDS.find(w => st[w].length) || wSel; return draw(); }
    if (b.dataset.r === '0') return close();
    if (b.dataset.r === '1') { close(); applyPlan(k, st); }
  });
  draw();
  closers.push(close);
  layerEl.appendChild(el);
  if (navigator.vibrate) try { navigator.vibrate(12); } catch (err) { /* egal */ }
}
// Übernehmen – mit Tausch-Angebot: belegt das Training einen Tag, den ein anderes hatte, und gibt
// es im selben Monat einen eigenen Tag frei, kann das andere Training dorthin wechseln.
async function applyPlan(k, st) {
  const snap = JSON.stringify({ S, E }), old = S.plan[k], swaps = [];
  ORDER.filter(o => o !== k && S.prefs.includes(o)).forEach(o => ALLM.forEach(m => {
    const freed = PLAN_WDS.filter(w => (old[w] || []).includes(m) && !st[w].includes(m));
    const taken = PLAN_WDS.filter(w => st[w].includes(m) && !(old[w] || []).includes(m) && planHas(o, w, m));
    if (freed.length && taken.length && !planHas(o, freed[0], m)) swaps.push({ o, m, from: taken[0], to: freed[0] });
  }));
  const np = {}; PLAN_WDS.forEach(w => { if (st[w].length) np[w] = st[w].slice(); });
  S.plan[k] = np;
  if (swaps.length) {
    const byO = {};
    swaps.forEach(x => { const key = `${x.o}|${x.from}|${x.to}`; (byO[key] = byO[key] || { ...x, ms: [] }).ms.push(x.m); });
    const txt = Object.values(byO).map(x => `${TYPES[x.o].title} ${monthsLabel(x.ms)}: ${advOf(x.from)} → ${advOf(x.to)}`).join('; ');
    const yes = await dialog({ title: 'Trainings tauschen?', text: `Damit nichts doppelt liegt, kann das andere Training auf den frei gewordenen Tag wechseln: ${txt}.`, ok: 'Tauschen', cancel: 'Beide behalten' });
    if (yes) swaps.forEach(x => {
      const p = S.plan[x.o];
      p[x.from] = (p[x.from] || []).filter(m => m !== x.m); if (!p[x.from].length) delete p[x.from];
      p[x.to] = [...new Set((p[x.to] || []).concat(x.m))].sort((a, b) => a - b);
    });
  }
  S.plan = cleanPlan(S.plan); persist(); draft = null; bulk = null;
  const y = window.scrollY; renderProf(); window.scrollTo(0, y);
  toast(`Plan für ${TYPES[k].title} gespeichert`, () => restore(snap));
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
    if (act === 'install' && installEvt) { const evt = installEvt; installEvt = null; evt.prompt(); evt.userChoice.finally(() => render()); return; }
    if (act === 'hide-install') { S.hideInstall = true; persist(); render(); return; }
    if (act === 'list-export') { exportList(); return; }
    if (act === 'list-import') { $('#list-file').click(); return; }
    const ed = ev.target.closest('[data-edit]');
    if (ed) {
      const en = E.find(x => x.id === ed.dataset.edit);
      if (en) { draft = { id: en.id, type: en.type, date: en.date, items: (en.items || []).slice(), custom: en.custom || '', n: en.n, qual: en.qual || null, free: isAbw(en), addCat: false, showQual: !!en.qual }; mode = 'one'; go('entry'); }
    }
  });

  $('#list-file').addEventListener('change', ev => { const f = ev.target.files && ev.target.files[0]; if (f) readList(f); ev.target.value = ''; });

  // Erfassen
  const form = $('#entry-form');
  form.addEventListener('submit', ev => { ev.preventDefault(); if (mode === 'one' || draft.id) saveEntry(); });
  form.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    const d = draft;
    if (b.dataset.mode) { mode = b.dataset.mode; if (mode === 'bulk' && !bulk) bulk = newBulk(); renderEntry(); return; }
    // Nachtragen
    if (b.dataset.sel) {
      const k = b.dataset.sel; bulk.sel.has(k) ? bulk.sel.delete(k) : bulk.sel.add(k); return renderEntry();
    }
    if (b.dataset.range) { bulk.range = b.dataset.range; preselect(bulk); return renderEntry(); }
    if (b.dataset.month) {
      const g = bulkList(bulk).filter(c => c.date.startsWith(b.dataset.month)), all = g.every(c => bulk.sel.has(c.key));
      g.forEach(c => (all ? bulk.sel.delete(c.key) : bulk.sel.add(c.key))); return renderEntry();
    }
    if (b.dataset.pick) {
      const k = b.dataset.pick;
      if (k === 'none') bulk.sel.clear();
      else bulkList(bulk).forEach(c => { if (k === 'all' || k === 'wd:' + parse(c.date).getDay()) bulk.sel.add(c.key); });
      return renderEntry();
    }
    if (b.dataset.act === 'bulk-save') return saveBulk();
    if (b.dataset.act === 'list-discard') { bulk = newBulk(); return renderEntry(); }
    // Einzeln
    if (b.dataset.type) return setType(b.dataset.type);
    if (b.dataset.week) { d.date = iso(addDays(parse(d.date), 7 * Number(b.dataset.week))); return renderEntry(); }
    if (b.dataset.qd) { const t = typeForDate(b.dataset.qd, d.type); d.date = b.dataset.qd; d.free = false; if (t && t !== d.type) { d.type = t; d.items = defaultsFor(t); } return renderEntry(); }
    if (b.dataset.item != null) { const l = b.dataset.item; d.items = d.items.includes(l) ? d.items.filter(x => x !== l) : d.items.concat(l); b.setAttribute('aria-pressed', d.items.includes(l)); return; }
    if (b.dataset.n) { d.n = Math.min(6, Math.max(1, d.n + Number(b.dataset.n))); return renderEntry(); }
    if (b.dataset.qual) { d.qual = b.dataset.qual === qualOn(d.date) ? null : b.dataset.qual; return renderEntry(); }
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
  // langer Druck auf einen Termin beim Nachtragen: Inhalt anpassen
  longPress(form, '.item.pick', el => editPick(el.dataset.sel));
  form.addEventListener('change', ev => {
    const t = ev.target;
    if ((t.id === 'b-from' || t.id === 'b-to') && t.value) { bulk[t.id === 'b-from' ? 'from' : 'to'] = t.value; preselect(bulk); return renderEntry(); }
    if (t.id === 'f-date' && t.value) {
      draft.date = t.value;
      const k = typeForDate(draft.date, draft.typeSet || draft.id ? draft.type : null);
      if (!k) draft.free = true;                                   // anderer Wochentag → abweichender Termin
      else if (!draft.free && k !== draft.type) { draft.type = k; draft.items = defaultsFor(k); }
      renderEntry();
    }
    if (t.id === 'f-free') {
      draft.free = t.checked;
      if (!draft.free) { const sd = snapDay(draft.type, parse(draft.date)); if (sd) draft.date = iso(sd); }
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

  $('#bill').addEventListener('change', ev => {
    const t = ev.target;
    if ((t.id === 'r-from' || t.id === 'r-to') && t.value) { bill[t.id === 'r-from' ? 'from' : 'to'] = t.value; renderBill(); }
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
    if ((t.id === 'l-from' || t.id === 'l-to') && t.value) { listRange[t.id === 'l-from' ? 'from' : 'to'] = t.value; $('#l-count').textContent = listCountTxt(); return; }
    if (t.dataset.s === 'iban') t.value = ibanFmt(S.iban);
    if (t.dataset.s === 'bic') { S.bic = t.value.trim().toUpperCase(); t.value = S.bic; persist(); }
    if (t.dataset.rate) t.value = f2.format(S.rates[t.dataset.rate]);
    if (t.id === 'p-file' && t.files[0]) { importFile(t.files[0]); t.value = ''; }
  });
  longPress(prof, '.opt[data-pref]', el => editPlan(el.dataset.pref));
  prof.addEventListener('keydown', ev => { if (ev.target.id === 'p-newcat' && ev.key === 'Enter') { ev.preventDefault(); addCat(); } });
  prof.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.pq) { if (b.dataset.pq !== qualNow()) qualDialog(b.dataset.pq); return; }
    if (b.dataset.act === 'q-add') return qualDialog(null);
    if (b.dataset.qdel != null) {
      const snap = JSON.stringify({ S, E }), x = S.qhist[Number(b.dataset.qdel)];
      S.qhist.splice(Number(b.dataset.qdel), 1); S.qhist = cleanHist(S.qhist); S.qual = qualNow(); persist(); refreshQual();
      toast(`Wechsel ab ${dmy(parse(x.from))} entfernt`, () => restore(snap)); return;
    }
    if (b.dataset.pday) { profDay = b.dataset.pday; return renderProf(); }
    if (b.dataset.pref) {
      const k = b.dataset.pref, on = S.prefs.includes(k);
      if (on && S.prefs.length === 1) return toast('Mindestens ein Training muss ausgewählt bleiben.');
      S.prefs = ORDER.filter(x => (x === k ? !on : S.prefs.includes(x)));
      persist(); draft = null; bulk = null; flashSaved();
      const y = window.scrollY; renderProf(); window.scrollTo(0, y); return;
    }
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
        .then(ok => { if (!ok) return; S = DEFAULTS(); E = []; draft = null; bulk = null; bill = null; listRange = null; persist(); renderProf(); toast('Alle Daten gelöscht'); });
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
try { history.replaceState({ v: 'home' }, ''); } catch (err) { /* egal */ }
window.addEventListener('popstate', ev => {
  if (ignorePop) { ignorePop = false; return; }
  // offenes Fenster: nur das Fenster schließen und in der Ansicht bleiben
  if (closers.length) {
    closers.slice().forEach(c => c());
    if (view !== 'home') { try { history.pushState({ v: view }, ''); } catch (err) { /* egal */ } }
    return;
  }
  go((ev.state && ev.state.v) || 'home', { pop: true });
});
window.addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); installEvt = ev; if (view === 'home') renderHome(); });
window.addEventListener('appinstalled', () => { installEvt = null; render(); });
go('home');
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service Worker nicht registriert', err));
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
self.__TE = { get S() { return S; }, get E() { return E; }, pdfData: () => pdfData(), build: () => self.TEPDF.build(pdfData()) };
}
