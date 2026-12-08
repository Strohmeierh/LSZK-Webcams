// Paket 1 (08.12.2026), Seite LSZK: Kameras (Status vor Bild, Adresse mit t=lastChange, Statusausfall, Ladefehler,
// Erstladung), Lader mit letztem gutem Stand (Start aus dem Speicher, Fehlabruf, Schnittstelle des Rechners, eine
// Open-Meteo-Abfrage), «Jetzt»-Zeile gleich Pistendiagramm, Chips ohne Wind-Chip, Verbindungszeile, Minutentakt,
// Rückkehr in den Tab, Sonnenzeile mit Betriebsschluss (fgzoSchluss), alt-Texte und Schrift; dazu Mutationsproben.
// Kamerateil: Ausschnitt der Seite mit gestelltem DOM, Bildern, Zeitgebern und fetch. Übriges: das ganze Hauptskript
// mit gestelltem DOM (Rauchtest), gestellter Uhr, localStorage und Netz; für den Test hängt es eine Liste interner
// Funktionen an window.__t (nur im ausgewerteten Text, nicht in der Datei).
// Aufruf im Repo-Root: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
function cut(from, to, src) {
  src = src || SRC;
  const a = src.indexOf(from);
  if (a < 0 || src.indexOf(from, a + 1) >= 0) throw new Error('Anker in index.html fehlt oder ist nicht eindeutig: ' + from);
  const b = src.indexOf(to, a);
  if (b < 0) throw new Error('Endanker in index.html fehlt: ' + to);
  return src.slice(a, b);
}
// Vom Job geschriebene Datendateien (data/*.json, metar-lszk.json) nie aus dem Repo lesen: der Bot überschreibt sie laufend.
// Eingefroren unter tests/fixtures/paket1/ mit dem Stand von 3d7f0fb (08.12.2026), Dateiname wie im Repo.
const datei = (p) => fs.readFileSync(path.join(__dirname, 'fixtures', 'paket1', path.basename(p)), 'utf8');
const clone = (o) => JSON.parse(JSON.stringify(o));
const MIN = 60000;
const NOW = Date.parse('2026-12-08T13:40:00Z');                 // 14:40 in Zürich; eingefrorene Datendateien vom selben Tag
const GRAU = '#64748b', GRUEN = '#10b981', GELB = '#f59e0b', ROT = '#ef4444';
const tick = async (n) => { for (let i = 0; i < (n || 8); i++) await new Promise((r) => setImmediate(r)); };
function mkStore(init) {
  const m = new Map(Object.entries(init || {}));
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
const eintrag = (t, d) => JSON.stringify({ v: 1, t, d });

/* ════════ Kameras ════════ */
const CAM_CODE = cut('    var P1 = { ', '    /* ── Sonnenzeile mit Restzeit');
const K1 = 'https://wsrv.nl/?url=fgzo.ch/webcam/images/fgzo.jpg', K2 = 'https://wsrv.nl/?url=fgzo.ch/webcam/images/fgzo2.jpg';
const ANZEIGE = '&w=900&h=506&fit=cover&output=webp&q=75';
function classes(init) {
  const s = new Set(init);
  return { add: (...c) => c.forEach((x) => s.add(x)), remove: (...c) => c.forEach((x) => s.delete(x)), contains: (c) => s.has(c), list: () => [...s].sort() };
}
function camEnv(o) {
  o = o || {};
  const clock = { now: o.now || NOW };
  class TickDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }
  function card(src, lspv) {
    const dot = { classList: classes(['status-dot']), title: '' };
    const header = { dot, ts: null };
    header.querySelector = (sel) => (sel === '.cam-timestamp' ? header.ts : (sel === '.status-dot' ? dot : null));
    header.insertBefore = (span) => { header.ts = span; };
    header.appendChild = (span) => { header.ts = span; };
    const container = { classList: classes(['media-container']) };
    const c = { querySelector: header.querySelector };
    const img = {
      tagName: 'IMG', attrs: lspv ? { 'data-cam': lspv } : { 'data-src': src }, dataset: {}, style: {},
      classList: classes(lspv ? ['live-cam', 'lspv-cam'] : ['live-cam']), src: 'data:image/gif;base64,R0lG',
      getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; },
      closest(sel) { return sel === '.cam-card' ? c : (sel === '.media-container' ? container : null); }
    };
    return { img, header, dot, container };
  }
  const cams = [card(K1), card(K2)];
  if (o.lspv) cams.push(card(null, 'cam1'));                  // Wangen-Lachen (5-Minuten-Raster, ohne Status)
  const created = [], pending = [], intervals = [], timers = [], listeners = {}, calls = [];
  class FakeImage { constructor() { this.srcs = []; created.push(this); } set src(v) { this.srcs.push(v); } get src() { return this.srcs[this.srcs.length - 1]; } }
  let ioCb = null;
  class IO { constructor(cb) { ioCb = cb; } observe() {} }
  const lastEl = { textContent: '–' };
  const document = {
    hidden: false, getElementById: (id) => (id === 'last-refresh' ? lastEl : null), createElement: () => ({ className: '', textContent: '', title: '' }),
    querySelectorAll: (sel) => (sel === '.cam-header' ? cams.map((c) => c.header) : (sel === 'img.live-cam' ? cams.map((c) => c.img) : [])),
    addEventListener: (ev, f) => { listeners[ev] = f; }
  };
  const store = o.store || mkStore();
  const env = {
    Image: FakeImage, Date: TickDate, IntersectionObserver: IO, document, localStorage: store,
    fetch: (url) => new Promise((res, rej) => pending.push({ url, res, rej })),
    setInterval: (f, ms) => intervals.push({ f, ms }),
    setTimeout: (f, ms) => { timers.push({ f, ms, aktiv: true }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].aktiv = false; },
    ai: { loadedAt: clock.now }, wxLoadedAt: 0,
    loadAi: () => calls.push('loadAi'), loadWetter: () => calls.push('loadWetter'), loadOpenMeteo: () => calls.push('loadOpenMeteo'),
    renderBriefing: () => calls.push('renderBriefing'), renderSun: () => calls.push('renderSun')
  };
  new Function(...Object.keys(env), o.code || CAM_CODE).call({}, ...Object.values(env));
  const api = {
    clock, cams, created, pending, intervals, timers, listeners, lastEl, store, calls,
    img: (i) => cams[i].img, ts: (i) => (cams[i].header.ts ? cams[i].header.ts.textContent : null), dot: (i) => cams[i].dot,
    show: () => ioCb(cams.map((c) => ({ isIntersecting: true, target: c.img }))),
    hide: (i) => ioCb([{ isIntersecting: false, target: cams[i].img }]),
    // Statusabfrage beantworten: Objekt = HTTP 200, null = HTTP 503 (status: die nächste; antwort: eine bestimmte)
    antwort: async (p, s) => {
      assert.ok(p && p.url.startsWith('data/cam-status.json?t='), 'erwartet Statusabfrage, nicht ' + (p && p.url));
      p.res(s === null ? { ok: false, status: 503, json: () => Promise.reject(new Error('503')) } : { ok: true, status: 200, json: () => Promise.resolve(clone(s)) });
      await tick();
    },
    status: (s) => api.antwort(pending.shift(), s),
    lspvBilder: () => created.filter((i) => /cams\.lspv/.test(i.src)),
    wsrvBilder: () => created.filter((i) => !/cams\.lspv/.test(i.src)),
    takt: async (s) => { intervals.find((x) => x.ms === 90000).f(); await api.status(s); },
    fire: async (ms) => { timers.forEach((t) => { if (t.aktiv && t.ms === ms) { t.aktiv = false; t.f(); } }); await tick(); }
  };
  return api;
}
const ST = (a, b) => ({ [K1]: { hash: 'a', lastChange: a, source: 'origin' }, [K2]: { hash: 'b', lastChange: b, source: 'origin' } });
const T1 = NOW - 12 * MIN, T2 = NOW - 3 * MIN;

async function camStatusVorBild(code) {
  const e = camEnv({ code });
  e.show();
  await tick();
  assert.equal(e.created.length, 0, 'kein Bild vor dem Status');
  await e.status(ST(T1, T2));
  assert.equal(e.created.length, 2);
  assert.equal(e.created[0].src, K1 + ANZEIGE + '&t=' + T1, 'Adresse mit der Änderungszeit');
  assert.equal(e.created[1].src, K2 + ANZEIGE + '&t=' + T2);
  e.created.forEach((i) => i.onload());
  assert.deepEqual([e.img(0).src, e.img(0).dataset.loadedChange, e.ts(0), e.dot(0).classList.list()],
    [e.created[0].src, String(T1), 'vor 12 min', ['age-yellow', 'status-dot']]);
  assert.notEqual(e.lastEl.textContent, '–', 'Letzter Refresh gesetzt');
  assert.ok(e.store.m.has('lszk-p1-cam'), 'Status gespeichert');
  // unveränderter Status: kein neues Bild, nur das Alter
  e.clock.now += 2 * MIN;
  await e.takt(ST(T1, T2));
  assert.equal(e.created.length, 2, 'unverändert: kein neues Bild');
  assert.equal(e.ts(0), 'vor 14 min');
  return e;
}
test('Kameras: erst der Status, dann das Bild; Adresse endet auf &t=<lastChange>; unveränderter Status lädt nicht', () => camStatusVorBild());

async function camStatusFehler(code) {
  const e = await camStatusVorBild(code);
  const refresh = e.lastEl.textContent;
  e.lastEl.textContent = 'MARKE';
  for (let n = 1; n <= 2; n++) {
    e.clock.now += 90000;
    await e.takt(null);
    assert.equal(e.created.length, 2, n + '. Statusfehler: kein Bild lädt');
    assert.equal(e.lastEl.textContent, 'MARKE', 'Letzter Refresh bleibt');
    assert.equal(e.img(0).src, e.created[0].src, 'Bild bleibt');
  }
  assert.equal(e.ts(0), 'vor 17 min', 'Alter neu gerechnet');
  // dritter Fehlschlag in Folge: wieder zeitgesteuert mit frischer Adresse
  e.clock.now += 90000;
  await e.takt(null);
  assert.equal(e.created.length, 4, 'dritter Fehler lädt zeitgesteuert');
  assert.equal(e.created[2].src, K1 + ANZEIGE + '&t=' + e.clock.now);
  assert.equal(e.lastEl.textContent, 'MARKE');
  // Status wieder da: Zähler zurück, Adresse wieder mit lastChange
  e.created.slice(2).forEach((i) => i.onload());
  e.clock.now += 90000;
  await e.takt(ST(T1 + 9 * MIN, T2));
  assert.equal(e.created.length, 5);
  assert.equal(e.created[4].src, K1 + ANZEIGE + '&t=' + (T1 + 9 * MIN));
  assert.notEqual(e.lastEl.textContent, 'MARKE');
  assert.ok(refresh);
}
test('Kameras: Statusausfall lädt kein Bild, «Letzter Refresh» bleibt, Alter neu; ab dem dritten Fehlschlag zeitgesteuert', () => camStatusFehler());

async function camLadefehler(code) {
  const e = await camStatusVorBild(code);
  const alt = e.created[0].src;
  e.clock.now += 90000;
  const T3 = e.clock.now - MIN;
  await e.takt(ST(T3, T2));
  assert.equal(e.created.length, 3);
  const f = e.created[2];
  assert.equal(f.src, K1 + ANZEIGE + '&t=' + T3);
  assert.ok(e.img(0).classList.contains('loaded'), 'angezeigtes Bild bleibt beim Nachladen');
  f.onerror();
  assert.deepEqual(f.srcs, [K1 + ANZEIGE + '&t=' + T3, K1 + ANZEIGE + '&t=' + e.clock.now], 'einmal sofort mit frischer Adresse nachgefasst');
  f.onerror();
  assert.equal(e.img(0).src, alt, 'altes Bild bleibt');
  assert.equal(e.img(0).dataset.loadError, '1');
  assert.deepEqual(e.dot(0).classList.list(), ['age-red', 'status-dot'], 'Punkt rot');
  assert.equal(e.dot(0).title, 'Bild konnte nicht geladen werden – angezeigt wird das Bild von 14:28');
  assert.equal(e.ts(0), 'vor 15 min', 'Alter des angezeigten Bildes (14:28), nicht des Status (14:42)');
  // nächster Takt: erneuter Versuch, Erfolg löscht den Fehler
  e.clock.now += 90000;
  await e.takt(ST(T3, T2));
  assert.equal(e.created.length, 4);
  e.created[3].onload();
  assert.deepEqual([e.img(0).dataset.loadError, e.dot(0).title, e.ts(0), e.img(0).dataset.loadedChange], ['', '', 'vor 2 min', String(T3)]);
  // ohne angezeigtes Bild: Ersatzbild wie bisher
  const n = camEnv({ code });
  n.show();
  await n.status(ST(T1, T2));
  n.created[0].onerror();
  n.created[0].onerror();
  assert.ok(n.img(0).src.startsWith('data:image/svg+xml'), 'Ersatzbild');
  assert.notEqual(n.img(0).dataset.loadError, '1');
}
test('Kameras: Ladefehler fasst einmal nach; altes Bild bleibt, Punkt rot mit Hinweis, Alter des angezeigten Bildes; ohne Bild Ersatzbild', () => camLadefehler());

test('Kameras ohne Statuseintrag wie bisher: Adresse mit der Uhrzeit, Alter unbekannt; Notschalter bildZeit', async () => {
  const e = camEnv();
  e.show();
  await e.status({});
  assert.equal(e.created[0].src, K1 + ANZEIGE + '&t=' + NOW);
  e.created[0].onload();
  assert.deepEqual([e.ts(0), e.dot(0).classList.list()], ['', ['age-unknown', 'status-dot']]);
  // P1.bildZeit = false: Adresse mit der Uhrzeit, Alter weiter aus dem Status
  const b = camEnv({ code: CAM_CODE.replace('speicher: true, bildZeit: true,', 'speicher: true, bildZeit: false,') });
  b.show();
  await b.status(ST(T1, T2));
  assert.equal(b.created[0].src, K1 + ANZEIGE + '&t=' + NOW);
  b.created[0].onload();
  assert.deepEqual([b.ts(0), b.img(0).dataset.loadedChange], ['vor 12 min', String(T1)]);
});

test('Kameras: Erstladung mit gespeichertem Status bis 15 min sofort, älter nach 2 s mit dem gespeicherten, ohne Speicher mit der Uhrzeit', async () => {
  const T0 = NOW - 20 * MIN;                                   // Statusdatei lebt (jüngstes lastChange bis 30 min)
  const frisch = camEnv({ store: mkStore({ 'lszk-p1-cam': eintrag(NOW - 10 * MIN, ST(T0, T0)) }) });
  frisch.show();
  await tick();
  assert.equal(frisch.created.length, 2, 'sofort, vor der Antwort');
  assert.equal(frisch.created[0].src, K1 + ANZEIGE + '&t=' + T0);
  frisch.created[0].onload();
  assert.equal(frisch.ts(0), 'vor 20 min', 'Alter aus dem gespeicherten Status');
  const alt = camEnv({ store: mkStore({ 'lszk-p1-cam': eintrag(NOW - 20 * MIN, ST(T0, T0)) }) });
  alt.show();
  await tick();
  assert.equal(alt.created.length, 0, 'wartet auf den Status');
  assert.ok(alt.timers.some((t) => t.ms === 2000));
  await alt.fire(2000);
  assert.equal(alt.created.length, 2, 'nach 2 s');
  assert.equal(alt.created[0].src, K1 + ANZEIGE + '&t=' + T0, 'mit dem gespeicherten Status jeden Alters');
  const ohne = camEnv();
  ohne.show();
  await ohne.fire(2000);
  assert.equal(ohne.created[0].src, K1 + ANZEIGE + '&t=' + NOW, 'ohne Speicher wie bisher');
  // kommt der Status später doch noch: das laufende Laden hat keinen Stand, darum gleich ein Versuch mit lastChange (M2)
  await ohne.status(ST(T1, T2));
  assert.deepEqual(ohne.created.slice(2).map((i) => i.src), [K1 + ANZEIGE + '&t=' + T1, K2 + ANZEIGE + '&t=' + T2]);
});

async function camSperre(code) {
  const e = await camStatusVorBild(code);
  e.clock.now += 90000;
  await e.takt(ST(NOW, T2));
  assert.equal(e.created.length, 3);
  e.clock.now += 30000;
  await e.takt(ST(NOW, T2));
  assert.equal(e.created.length, 3, 'derselbe Stand: unter 60 s kein zweiter Versuch');
  e.clock.now += 5000;
  await e.takt(ST(NOW + MIN, T2));
  assert.equal(e.created.length, 4, 'neuerer Stand: sofort ein neuer Versuch, auch unter 60 s');
  assert.equal(e.created[3].src, K1 + ANZEIGE + '&t=' + (NOW + MIN));
  e.created[2].onload();                                      // überholte Antwort
  assert.equal(e.img(0).src, e.created[0].src, 'überholte Antwort ohne Wirkung');
  e.created[3].onload();
  assert.equal(e.img(0).dataset.loadedChange, String(NOW + MIN));
  e.created[2].onerror();                                     // überholter Fehlschlag
  e.created[2].onerror();
  assert.deepEqual([e.img(0).dataset.loadError, e.img(0).src], ['', e.created[3].src], 'überholter Fehlschlag ohne Wirkung');
  return e;
}
async function camRueckkehr(code) {
  const e = await camSperre(code);
  // Rückkehr: Kameras, Messwerte nach 5 min, Prognose, «Jetzt»-Zeile und Sonnenzeile; das Briefing erst nach 10 min
  e.calls.length = 0;
  e.listeners.visibilitychange();
  assert.ok(e.pending.some((p) => p.url.startsWith('data/cam-status.json?t=')));
  assert.deepEqual(e.calls, ['loadOpenMeteo', 'renderBriefing', 'renderSun']);
  e.clock.now = NOW + 10 * MIN + 1;                           // ai.loadedAt = NOW
  e.calls.length = 0;
  e.listeners.visibilitychange();
  assert.deepEqual(e.calls, ['loadAi', 'loadOpenMeteo', 'renderBriefing', 'renderSun']);
}
test('Kameras: Laufnummer gegen überholte Antworten; Sperre 60 s nur für denselben Stand; Rückkehr in den Tab, Briefing nach 10 min', () => camRueckkehr());

test('Kameras: gespeicherter Status A lädt noch, Status B mit neuerem Stand kommt: sofort ein neuer Versuch (M2)', async () => {
  const T0 = NOW - 5 * MIN;
  const e = camEnv({ store: mkStore({ 'lszk-p1-cam': eintrag(NOW - 2 * MIN, ST(T0, T0)) }) });
  e.show();
  await tick();
  assert.equal(e.created.length, 2, 'sofort mit dem gespeicherten Status');
  await e.status(ST(T0 + 3 * MIN, T0));
  assert.equal(e.created.length, 3, 'neuer Stand für K1: nicht bis zum nächsten Takt warten');
  assert.equal(e.created[2].src, K1 + ANZEIGE + '&t=' + (T0 + 3 * MIN));
  e.created[0].onload();
  assert.equal(e.img(0).dataset.p1Bild, undefined, 'überholt');
  e.created[2].onload();
  assert.equal(e.img(0).dataset.loadedChange, String(T0 + 3 * MIN));
  // K2 lädt noch mit demselben Stand: der Takt startet keinen zweiten Versuch
  e.clock.now += 30000;
  await e.takt(ST(T0 + 3 * MIN, T0));
  assert.equal(e.created.length, 3);
});

async function camUeberholt(code) {
  const e = await camStatusVorBild(code);
  e.clock.now += 90000;
  e.intervals.find((x) => x.ms === 90000).f();                 // Takt: Abruf A
  e.clock.now += 5000;
  e.listeners.visibilitychange();                              // Rückkehr: Abruf B
  const [a, b] = [e.pending.shift(), e.pending.shift()];
  await e.antwort(b, ST(T1 + 10 * MIN, T2));
  assert.equal(e.created.length, 3);
  e.created[2].onload();
  await e.antwort(a, ST(T1, T2));                              // die ältere Antwort zuletzt
  assert.equal(e.created.length, 3, 'kein Bild mit dem älteren Stand');
  assert.equal(e.img(0).dataset.loadedChange, String(T1 + 10 * MIN));
  assert.equal(JSON.parse(e.store.m.get('lszk-p1-cam')).d[K1].lastChange, T1 + 10 * MIN, 'Speicher hält den neueren Status');
  e.clock.now += 90000;
  await e.takt(ST(T1 + 10 * MIN, T2));
  assert.equal(e.created.length, 3, 'camStatus nicht zurückgefallen: nichts nachzuladen');
  assert.equal(e.ts(0), 'vor 7 min');
}
test('Kameras: Takt und Rückkehr überlappen, die ältere Antwort kommt zuletzt: Status und Speicher fallen nicht zurück (M3)', () => camUeberholt());

async function camRueckfall(code) {
  const e = camEnv({ code });
  e.show();
  await e.status(null);                                        // Erstabruf scheitert
  assert.equal(e.lastEl.textContent, '–', '«Letzter Refresh» bleibt beim gescheiterten Erstabruf');
  await e.fire(2000);
  assert.equal(e.created.length, 2);
  e.created.forEach((i) => i.onload());
  // dreimal kurz nacheinander in den Tab zurück, alles scheitert: kein Rückfall nach Sekunden
  for (let n = 0; n < 3; n++) {
    e.clock.now += 5000;
    e.listeners.visibilitychange();
    await e.status(null);
  }
  assert.equal(e.created.length, 2, 'vier Fehlschläge in 15 s: kein Rückfall');
  // zwei Takte nach dem ersten Fehlschlag: Rückfall mit frischer Adresse
  e.clock.now = NOW + 2 * 90000;
  await e.takt(null);
  assert.equal(e.created.length, 4, 'nach zwei Takten');
  assert.equal(e.created[2].src, K1 + ANZEIGE + '&t=' + e.clock.now);
  e.created.slice(2).forEach((i) => i.onload());
  // Erfolg setzt den Zähler zurück: danach erst wieder drei Fehlschläge über zwei Takte
  e.clock.now += 90000;
  await e.takt(ST(T1, T2));
  assert.equal(e.created.length, 6);
  e.created.slice(4).forEach((i) => i.onload());
  assert.notEqual(e.lastEl.textContent, '–');
  for (let n = 1; n <= 2; n++) {
    e.clock.now += 90000;
    await e.takt(null);
    assert.equal(e.created.length, 6, n + '. Fehlschlag nach einem Erfolg: kein Rückfall');
  }
  e.clock.now += 90000;
  await e.takt(null);
  assert.equal(e.created.length, 8, 'dritter Fehlschlag, zwei Takte nach dem ersten: Rückfall');
}
test('Kameras: Rückfall erst nach drei Fehlschlägen über 1,5 Takte (Rückkehr zählt, löst ihn nicht nach Sekunden aus); Erfolg setzt zurück', () => camRueckfall());

async function camRueckfallGrenze(code) {
  const e = await camStatusVorBild(code);
  // (a) Fehlschläge bei t0, t0 + 90 s und t0 + 180 s − 10 s: der dritte trifft etwas früh ein und zählt
  const t0 = e.clock.now + 90000;
  e.clock.now = t0;
  await e.takt(null);
  e.clock.now = t0 + 90000;
  await e.takt(null);
  assert.equal(e.created.length, 2, 'zwei Fehlschläge: kein Rückfall');
  e.clock.now = t0 + 170000;
  await e.takt(null);
  assert.equal(e.created.length, 4, 'dritter Fehlschlag 10 s vor dem zweiten Takt: Rückfall');
  assert.equal(e.created[2].src, K1 + ANZEIGE + '&t=' + (t0 + 170000));
  e.created.slice(2).forEach((i) => i.onload());
  e.clock.now += 90000;
  await e.takt(ST(T1, T2));                                     // Erfolg setzt zurück
  const n = e.created.length;
  // (b) drei Fehlschläge innerhalb von 60 s: kein Rückfall
  const t1 = e.clock.now + 90000;
  for (const d of [0, 30000, 60000]) {
    e.clock.now = t1 + d;
    await e.takt(null);
  }
  assert.equal(e.created.length, n, 'drei Fehlschläge in 60 s: kein Rückfall');
  e.clock.now += 90000;
  await e.takt(ST(T1, T2));
  // (c) zwei Fehlschläge über drei Takte: kein Rückfall
  const t2 = e.clock.now + 90000;
  e.clock.now = t2;
  await e.takt(null);
  e.clock.now = t2 + 3 * 90000;
  await e.takt(null);
  assert.equal(e.created.length, n, 'zwei Fehlschläge über drei Takte: kein Rückfall');
  e.clock.now += 90000;
  await e.takt(ST(T1, T2));
  // (d) drei Fehlschläge über 90 s (Takt, Rückkehr in den Tab nach 30 s, nächster Takt): unter 1,5 Takten, kein Rückfall
  const t3 = e.clock.now + 90000;
  e.clock.now = t3;
  await e.takt(null);
  e.clock.now = t3 + 30000;
  e.listeners.visibilitychange();
  await e.status(null);
  e.clock.now = t3 + 90000;
  await e.takt(null);
  assert.equal(e.created.length, n, 'drei Fehlschläge über 90 s: kein Rückfall');
  e.clock.now = t3 + 134000;
  e.listeners.visibilitychange();
  await e.status(null);
  assert.equal(e.created.length, n, 'vierter Fehlschlag nach 134 s: noch kein Rückfall');
  e.clock.now = t3 + 135000;
  e.listeners.visibilitychange();
  await e.status(null);
  assert.equal(e.created.length, n + 2, 'nach 135 s (1,5 Takte): Rückfall');
}
test('Kameras: Rückfallgrenze 1,5 Takte: drei Fehlschläge bei t0, +90 s, +170 s ja; drei in 60 s nein; zwei über drei Takte nein; drei über 90 s nein', () => camRueckfallGrenze());

async function camStartUeberholt(code) {
  const TA = T1 - 10 * MIN, TB = T1;
  const e = camEnv({ code });
  e.show();
  const a = e.pending.shift();                                  // Statusabruf beim Start hängt
  await e.fire(2000);
  assert.equal(e.created.length, 2);
  e.created.forEach((i) => i.onload());
  e.clock.now += 90000;
  await e.takt(ST(TB, T2));                                     // späterer Abruf: Stand B
  assert.equal(e.created.length, 4);
  e.created.slice(2).forEach((i) => i.onload());
  assert.equal(e.img(0).src, K1 + ANZEIGE + '&t=' + TB);
  await e.antwort(a, ST(TA, T2 - MIN));                         // Antwort A des Startabrufs kommt zuletzt
  assert.equal(e.created.length, 4, 'kein Bild mit dem Stand A');
  assert.deepEqual([e.img(0).src, e.img(0).dataset.loadedChange], [K1 + ANZEIGE + '&t=' + TB, String(TB)]);
  assert.equal(e.ts(0), 'vor 13 min', 'Alter aus Stand B');
  e.clock.now += 90000;
  await e.takt(ST(TB, T2));
  assert.equal(e.created.length, 4, 'B bleibt gültig: nichts nachzuladen');
}
test('Kameras: Startabruf hängt, ein späterer liefert Stand B; die Antwort A des Startabrufs danach ändert nichts (N04)', () => camStartUeberholt());

async function camHaengt(code) {
  const e = await camStatusVorBild(code);
  e.clock.now += 90000;
  const start = e.clock.now;
  await e.takt(ST(NOW, T2));                                    // Ladevorgang hängt: weder onload noch onerror
  assert.equal(e.created.length, 3);
  e.clock.now = start + 59000;
  await e.takt(ST(NOW, T2));
  assert.equal(e.created.length, 3, 'gleicher Stand, unter 60 s: kein neues Bild');
  e.clock.now = start + 60000;
  await e.takt(ST(NOW, T2));
  assert.equal(e.created.length, 4, 'gleicher Stand, nach 60 s: neuer Versuch');
  assert.equal(e.created[3].src, K1 + ANZEIGE + '&t=' + NOW);
}
test('Kameras: hängender Ladevorgang mit gleichem Stand: unter 60 s kein neues Bild, danach ein neuer Versuch (N07)', () => camHaengt());

async function camUnsichtbar(code) {
  const e = await camStatusVorBild(code);
  e.clock.now += 90000;
  const TA = e.clock.now - 2 * MIN;
  await e.takt(ST(TA, T2));                                     // Bild mit Stand A wird angefordert
  assert.equal(e.created.length, 3);
  e.hide(0);                                                    // Karte verlässt den sichtbaren Bereich
  e.clock.now += 30000;
  const TB = e.clock.now - 10000;
  await e.takt(ST(TB, T2));                                     // Status wechselt auf B, die Karte lädt nicht (unsichtbar)
  assert.equal(e.created.length, 3);
  e.created[2].onload();                                        // das Bild mit Stand A kommt
  assert.equal(e.img(0).dataset.loadedChange, String(TA), 'Stand, mit dem das Bild angefordert wurde');
  assert.equal(e.ts(0), 'vor 2 min', 'Alter aus Stand A, nicht aus B');
  e.show();
  e.clock.now += 90000;
  await e.takt(ST(TB, T2));
  assert.equal(e.created.length, 4, 'beim nächsten Durchgang wird B nachgeladen');
  assert.equal(e.created[3].src, K1 + ANZEIGE + '&t=' + TB);
}
test('Kameras: Bild mit Stand A kommt, nachdem der Status (Karte unsichtbar) auf B wechselte: Alter aus A, B wird nachgeladen (K15)', () => camUnsichtbar());

async function camListe(code) {
  const e = await camStatusVorBild(code);
  const gespeichert = e.store.m.get('lszk-p1-cam');
  e.lastEl.textContent = 'MARKE';
  for (const liste of [[], [{ hash: 'a', lastChange: NOW }]]) {
    e.clock.now += 90000;
    await e.takt(liste);
    assert.equal(e.created.length, 2, 'Liste gilt nicht als Status: kein Bild lädt');
    assert.equal(e.lastEl.textContent, 'MARKE', '«Letzter Refresh» rückt nicht vor');
    assert.equal(e.store.m.get('lszk-p1-cam'), gespeichert, 'Speicher bleibt');
    assert.equal(e.img(0).dataset.loadedChange, String(T1));
  }
}
test('Kameras: Statusdatei als Liste ([] oder [...]) gilt nicht als Erfolg (K18)', () => camListe());

async function camLspvHaengt(code) {
  const e = camEnv({ code, lspv: true });
  e.show();                                                     // Wangen-Lachen lädt sofort; der Versuch hängt
  assert.equal(e.lspvBilder().length, 1);
  await e.status(ST(T1, T2));
  e.wsrvBilder().forEach((i) => i.onload());
  e.clock.now = NOW + 59000;
  await e.takt(ST(T1, T2));
  assert.equal(e.lspvBilder().length, 1, 'unter 60 s kein zweiter Versuch');
  e.clock.now = NOW + 60000;
  await e.takt(ST(T1, T2));
  assert.equal(e.lspvBilder().length, 2, 'nach 60 s ein neuer Versuch');
}
test('Wangen-Lachen: läuft ein Ladevorgang, startet unter 60 s kein zweiter, danach schon (N09)', () => camLspvHaengt());

async function camStehend(code) {
  const alt = NOW - 180 * MIN;
  const e = camEnv({ code });
  e.show();
  await e.status(ST(alt, alt - MIN));
  assert.equal(e.created[0].src, K1 + ANZEIGE + '&t=' + NOW, 'Statusdatei steht: Adresse mit der Uhrzeit');
  e.created.forEach((i) => i.onload());
  assert.deepEqual([e.ts(0), e.dot(0).classList.list()], ['vor 3 h', ['age-red', 'status-dot']], 'Alter bleibt ehrlich');
  e.clock.now += 90000;
  await e.takt(ST(alt, alt - MIN));
  assert.equal(e.created.length, 2, 'kein zusätzliches Laden im Takt');
  // Grenze: jüngstes lastChange genau 30 min alt -> lebt (eine lebende Kamera genügt); 1 ms älter -> steht
  const g = camEnv({ code });
  g.show();
  await g.status(ST(NOW - 30 * MIN, NOW - 90 * MIN));
  assert.deepEqual([g.created[0].src, g.created[1].src], [K1 + ANZEIGE + '&t=' + (NOW - 30 * MIN), K2 + ANZEIGE + '&t=' + (NOW - 90 * MIN)]);
  const h = camEnv({ code });
  h.show();
  await h.status(ST(NOW - 30 * MIN - 1, NOW - 90 * MIN));
  assert.deepEqual([h.created[0].src, h.created[1].src], [K1 + ANZEIGE + '&t=' + NOW, K2 + ANZEIGE + '&t=' + NOW]);
  h.created[0].onload();
  assert.equal(h.ts(0), 'vor 30 min');
  // Erstladung aus dem Speicher mit stehendem Status: ebenfalls mit der Uhrzeit
  const s = camEnv({ code, store: mkStore({ 'lszk-p1-cam': eintrag(NOW - 5 * MIN, ST(alt, alt)) }) });
  s.show();
  await tick();
  assert.equal(s.created[0].src, K1 + ANZEIGE + '&t=' + NOW);
  s.created[0].onload();
  assert.equal(s.ts(0), 'vor 3 h');
}
test('Kameras: stehende Statusdatei (jüngstes lastChange über 30 min): Adresse mit der Uhrzeit, Alter ehrlich, kein Nachladen im Takt (M1)', () => camStehend());

async function camLspv(code) {
  const e = camEnv({ code, lspv: true });
  const li = e.img(2), box = e.cams[2].container;
  e.show();
  assert.equal(e.lspvBilder().length, 1, 'Wangen-Lachen lädt ohne Status');
  e.lspvBilder()[0].onload();
  const erstes = li.src;
  assert.ok(box.classList.contains('loaded') && li.dataset.p1Bild === '1');
  await e.status(ST(T1, T2));
  e.wsrvBilder().forEach((i) => i.onload());
  // neues 5-Minuten-Raster, aber der Status scheitert: Wangen-Lachen lädt nicht
  e.clock.now += 5 * MIN;
  await e.takt(null);
  assert.equal(e.lspvBilder().length, 1, 'Statusausfall: kein Laden');
  // Status wieder da: lädt, das angezeigte Bild bleibt dabei stehen
  e.clock.now += 90000;
  await e.takt(ST(T1, T2));
  assert.equal(e.lspvBilder().length, 2);
  assert.ok(box.classList.contains('loaded') && li.classList.contains('loaded'), 'Bild bleibt beim Nachladen');
  // alle sechs Raster scheitern: altes Bild bleibt, Punkt rot mit Hinweis
  for (let n = 1; n <= 6; n++) e.lspvBilder()[n].onerror();
  assert.equal(e.lspvBilder().length, 7);
  assert.equal(li.src, erstes, 'Fehler ersetzt das angezeigte Bild nicht');
  assert.deepEqual([li.dataset.loadError, e.dot(2).classList.list(), e.dot(2).title],
    ['1', ['age-red', 'status-dot'], 'Bild konnte nicht geladen werden – angezeigt wird das Bild von 14:40']);
  const z = new Date(NOW);                                     // Zeitangabe der Karte in der Zeitzone des Geräts
  assert.equal(e.ts(2), p2(z.getDate()) + '.12.2026 ' + p2(z.getHours()) + ':40');
}
test('Wangen-Lachen: Statusausfall lädt nicht, Nachladen ohne Leerbild, Fehler lässt das angezeigte Bild stehen', () => camLspv());

/* ════════ Hauptskript (Rauchtest mit Speicher) ════════ */
const MAIN_RAW = cut('  (function () {\n    /* ── Dropdown Menü', '\n  // ===== OGN Fluganalyse');
const ENDE = MAIN_RAW.lastIndexOf('  })();');
const EXPORT = '    window.__t = { renderAll: renderAll, renderBriefing: renderBriefing, briefing: function () { return briefing; }, wxEmpty: wxEmpty,' +
  ' renderSun: renderSun, fgzoSchluss: fgzoSchluss, openBrfModal: openBrfModal, loadWetter: loadWetter, loadOpenMeteo: loadOpenMeteo,' +
  ' loadAi: loadAi, ai: function () { return ai; }, foehnAus: foehnAus };\n';
const MAIN = MAIN_RAW.slice(0, ENDE) + EXPORT + MAIN_RAW.slice(ENDE);
const PFA_URL = 'https://data.geo.admin.ch/ch.meteoschweiz.ogd-smn/pfa/ogd-smn_pfa_t_now.csv';
const SMN_URL = 'https://data.geo.admin.ch/ch.meteoschweiz.messwerte-aktuell/VQHA80.csv';
const p2 = (n) => String(n).padStart(2, '0');
// Stationsdatei PFA (seit 00:00 UTC, «DD.MM.YYYY HH:MM» UTC) und VQHA80 («YYYYMMDDHHMM»): 20 km/h aus 212°, Böe 30 km/h, QNH 1033,4
const W = '5.2;75;1.0;20.0;30.0;212;1033.4;965.1;0.0';
function pfaCsv(endMs, w) {
  const z = ['station_abbr;reference_timestamp;tre200s0;ure200s0;tde200s0;fu3010z0;fu3010z1;dkl010z0;pp0qnhs0;prestas0;rre150z0'];
  for (let t = Date.UTC(2026, 11, 8); t <= endMs; t += 10 * MIN) {
    const d = new Date(t);
    z.push('PFA;' + p2(d.getUTCDate()) + '.' + p2(d.getUTCMonth() + 1) + '.' + d.getUTCFullYear() + ' ' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ';' + (w || W));
  }
  return z.join('\n') + '\n';
}
function vqCsv(tMs, w) {
  const d = new Date(tMs), s = d.getUTCFullYear() + p2(d.getUTCMonth() + 1) + p2(d.getUTCDate()) + p2(d.getUTCHours()) + p2(d.getUTCMinutes());
  return 'Station/Location;Date;tre200s0;ure200s0;tde200s0;fu3010z0;fu3010z1;dkl010z0;pp0qnhs0;prestas0;rre150z0\n' +
    'KLO;' + s + ';6.0;70;1.0;10.0;15.0;250;1033.0;960.0;0.0\nPFA;' + s + ';' + (w || W) + '\n';
}
// Open-Meteo wie mit forecast_days=2 und den 16 Feldern, 48 h ab 08.12. 00:00 Ortszeit
function omAntwort(wind) {
  const time = [];
  for (let i = 0; i < 48; i++) time.push('2026-12-' + (i < 24 ? '08' : '09') + 'T' + p2(i % 24) + ':00');
  const v = { wind_speed_10m: wind || 5, wind_direction_10m: 200, wind_gusts_10m: 9, precipitation_probability: 10, precipitation: 0, cloud_cover: 30,
    cape: 20, weather_code: 1, temperature_2m: 6, dew_point_2m: 1, temperature_850hPa: 2, temperature_700hPa: -7, temperature_500hPa: -24,
    geopotential_height_850hPa: 1520, geopotential_height_700hPa: 3050, geopotential_height_500hPa: 5640 };
  const hourly = { time };
  Object.keys(v).forEach((k) => { hourly[k] = time.map(() => v[k]); });
  return { latitude: 47.38, longitude: 8.76, utc_offset_seconds: 3600, timezone: 'Europe/Zurich', elevation: 536, hourly_units: {}, hourly };
}
const OM_FELDER = ['wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'precipitation_probability', 'precipitation', 'cloud_cover', 'cape',
  'weather_code', 'temperature_2m', 'dew_point_2m', 'temperature_850hPa', 'temperature_700hPa', 'temperature_500hPa',
  'geopotential_height_850hPa', 'geopotential_height_700hPa', 'geopotential_height_500hPa'];
// Netz: eingefrorene Datendateien vom 08.12.2026 (Speck seit 08:28 UTC ohne Empfang), Messwerte bis 13:30 UTC
function netzOk(url, w) {
  if (url === PFA_URL) return pfaCsv(Date.parse('2026-12-08T13:20:00Z'), w);
  if (url === SMN_URL) return vqCsv(Date.parse('2026-12-08T13:30:00Z'), w);
  if (url.startsWith('https://api.open-meteo.com/')) return omAntwort();
  for (const [vor, p] of [['data/cam-status.json?t=', 'data/cam-status.json'], ['data/ai_status.json?t=', 'data/ai_status.json'],
    ['data/dabs.json?t=', 'data/dabs.json'], ['data/lszk_latest.json?t=', 'data/lszk_latest.json'], ['metar-lszk.json?t=', 'metar-lszk.json'],
    ['data/metar_foehn.json?t=', 'data/metar_foehn.json'], ['data/fgzo_status.json?t=', 'data/fgzo_status.json']]) {
    if (url.startsWith(vor)) return JSON.parse(datei(p));
  }
  return null;
}
function smoke(o) {
  o = o || {};
  const ids = {};
  for (const m of SRC.slice(0, SRC.indexOf('<script>')).matchAll(/<([a-z0-9]+)\b([^>]*?)\bid="([^"]+)"([^>]*)>/g)) ids[m[3]] = m[1];
  const els = {};
  function elem(id) {
    const attrs = {}, cls = new Set();
    let html = '';
    return {
      id, tagName: ((ids[id]) || 'div').toUpperCase(), textContent: '', title: '', dataset: {}, style: { setProperty() {} },
      get innerHTML() { return html; }, set innerHTML(v) { html = String(v); },
      classList: {
        add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), contains: (c) => cls.has(c),
        toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : !!f; if (on) cls.add(c); else cls.delete(c); return on; }
      },
      setAttribute: (n, v) => { attrs[n] = String(v); }, getAttribute: (n) => (n in attrs ? attrs[n] : null), removeAttribute: (n) => { delete attrs[n]; },
      addEventListener() {}, appendChild() {}, focus() {}, scrollIntoView() {}, closest: () => null,
      querySelector: () => elem(null), querySelectorAll: () => []
    };
  }
  const listeners = {};
  const document = {
    hidden: false, readyState: 'complete', head: elem(null), body: elem(null), documentElement: elem(null),
    getElementById: (id) => (Object.prototype.hasOwnProperty.call(ids, id) ? (els[id] = els[id] || elem(id)) : null),
    querySelectorAll: () => [], querySelector: () => null, getElementsByClassName: () => [],
    addEventListener: (ev, f) => { listeners[ev] = f; }, createElement: () => elem(null)
  };
  const clock = { now: o.now || NOW };
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }
  const fetched = [], errors = [], intervals = [], limits = [];
  let letzteMs = null;                                         // p1Abruf stellt den Zeitgeber unmittelbar vor fetch
  const console = { warn: (...a) => errors.push('warn ' + a.join(' ')), error: (...a) => errors.push('error ' + a.join(' ')), log() {} };
  const netz = o.netz || netzOk;
  const fetch = (url) => {
    fetched.push(url);
    limits.push([url, letzteMs]);
    letzteMs = null;
    const antwort = (v) => {
      if (v === 'haengt') return new Promise(() => {});
      if (v === null || v === undefined) return Promise.reject(new Error('kein Netz: ' + url));
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(typeof v === 'string' ? JSON.parse(v) : clone(v)),
        text: () => Promise.resolve(typeof v === 'string' ? v : JSON.stringify(v)) });
    };
    const v = netz(url);
    return v instanceof Promise ? v.then(antwort) : antwort(v);
  };
  const window = { console, matchMedia: () => ({ matches: false }), open() {}, addEventListener() {} };
  const store = o.store || mkStore();
  const env = {
    window, document, fetch, console, Date: FakeDate, localStorage: store,
    setInterval: (f, ms) => { intervals.push({ f, ms }); return intervals.length; }, setTimeout: (f, ms) => { letzteMs = ms; return 0; }, clearTimeout() {},
    IntersectionObserver: class { observe() {} }, requestAnimationFrame: () => 0, Image: class {}, Blob: class {}, URL: { createObjectURL: () => 'blob:x' }
  };
  // im Browser sind Eigenschaften von window globale Namen (etwa toggleWx), hier über with (window)
  new Function(...Object.keys(env), 'with (window) {\n' + (o.main || MAIN) + '\n}')(...Object.values(env));
  return { window, document, els, fetched, limits, errors, store, clock, intervals, listeners, t: window.__t,
    bar: () => (els['briefing-bar'] ? els['briefing-bar'].innerHTML : ''), wx: () => els['wx-content'].innerHTML };
}
const txt = (h) => h.replace(/<[^>]*>/g, '');
function jetzt(bar) {
  const m = /<div class="(brf-jetzt(?: brf-alt)?)"><span class="brf-dot" style="background:(#[0-9a-f]{6})"><\/span>(.*?)<\/div>/.exec(bar);
  return m ? { cls: m[1], dot: m[2], text: txt(m[3]), html: m[3] } : null;
}
const netzZeile = (bar) => { const m = /<div class="brf-netz">(.*?)<\/div>/.exec(bar); return m ? m[1] : ''; };
const PFA_ZEIT = Date.parse('2026-12-08T13:30:00Z');
const FRISCH = 'Wind 212°/11 kt, Böen 16 · Seitenwind 11 kt · Piste 12 · QNH 1033 · vor 10 min';
const ALLE = '(Messwerte, Prognose, Briefing, DABS, Kameras, Platzstatus, METAR)';

test('Rauchtest: Start ohne Speicher, alles geladen: Schnittstelle, «Jetzt»-Zeile, keine Verbindungszeile, ein Open-Meteo-Abruf, Speicher gefüllt', async () => {
  const rej = [], onRej = (e) => rej.push(e);
  process.on('unhandledRejection', onRej);
  try {
    const s = smoke({ store: mkStore({ 'lszk-wx-open': '1' }) });       // Panel offen: toggleWx ruft loadOpenMeteo ebenfalls
    assert.ok(s.wx().includes('Lade Wetterdaten…'), 'ohne Speicher wie bisher');
    await tick(20);
    assert.deepEqual(s.errors, []);
    assert.deepEqual(rej, []);
    const w = s.window.LSZK_WX;
    assert.deepEqual([w.src, w.time, w.ageMin, w.stale, Math.round(w.windKt * 10) / 10, w.windDir, w.qnhHpa], ['pfa', PFA_ZEIT, 10, false, 10.8, 212, 1033.4]);
    const j = jetzt(s.bar());
    assert.deepEqual([j.cls, j.dot, j.text], ['brf-jetzt', GELB, FRISCH]);
    assert.ok(j.html.includes('<span style="color:' + ROT + '">Seitenwind 11 kt</span>'), 'Seitenwind in der Farbe des Diagramms');
    assert.equal(netzZeile(s.bar()), '', 'alles geglückt: keine Verbindungszeile');
    // Chips ohne Wind-Chip; Erklärfenster mit Wind-Eintrag
    const chips = [...s.bar().matchAll(/<span class="brf-chip">(.*?)<\/span><\/span>|<span class="brf-chip"><span[^>]*><\/span>(.*?)<\/span>/g)].map((m) => txt(m[0]));
    assert.ok(chips.length >= 3, chips.join(' | '));
    assert.ok(!chips.some((c) => /^(Böen|Wind)\b/.test(c)), 'kein Wind-Chip: ' + chips.join(' | '));
    assert.ok(chips.some((c) => c.startsWith('Platz')) && chips.some((c) => c.startsWith('CAPE')), chips.join(' | '));
    s.t.openBrfModal();
    assert.ok(s.els['brf-modal-content'].innerHTML.includes('Wind / Böen am Platz'), 'Wind-Eintrag im Erklärfenster');
    // genau ein Open-Meteo-Abruf mit allen 16 Feldern und 48 h
    const om = s.fetched.filter((u) => u.startsWith('https://api.open-meteo.com/'));
    assert.equal(om.length, 1, om.join('\n'));
    assert.ok(om[0].includes('&forecast_days=2&wind_speed_unit=kn&timezone=Europe%2FZurich') && !om[0].includes('forecast_hours'), om[0]);
    assert.deepEqual(/hourly=([^&]+)/.exec(om[0])[1].split(',').sort(), OM_FELDER.slice().sort());
    assert.ok(s.els['om-content'].innerHTML.includes('<td>14:00</td>') && !s.els['om-content'].innerHTML.includes('<td>13:00</td>'), 'Trend ab der laufenden Stunde');
    assert.ok(!s.els['om-content'].innerHTML.includes('Stand'), 'frisch ohne «Stand»');
    assert.equal(s.els['thermik-card'].style.display, '');
    // Speicher: je Quelle ein Eintrag, Messwerte gekürzt
    for (const k of ['cam', 'ai', 'dabs', 'fgzo', 'pfa', 'smn', 'speck', 'metar', 'foehn', 'fc']) assert.ok(s.store.m.has('lszk-p1-' + k), k);
    const pfa = JSON.parse(s.store.m.get('lszk-p1-pfa'));
    assert.equal(pfa.d.split('\n').length, 25, 'Kopfzeile plus 24 Zeilen');
    assert.deepEqual(Object.keys(JSON.parse(s.store.m.get('lszk-p1-speck')).d.current), ['lastReceived']);
    assert.ok(s.els['sunrise-bar'].textContent.endsWith(' · Betriebsschluss 16:39, noch 1 h 59'), s.els['sunrise-bar'].textContent);
  } finally {
    process.removeListener('unhandledRejection', onRej);
  }
});

test('Start aus dem Speicher vor dem ersten Abruf; Fehlabruf behält den Stand mit «Keine Verbindung»; Messzeit bleibt die echte', async () => {
  const a = smoke();
  await tick(20);
  // Neustart 5 min später, Netz hängt: alles steht sofort aus dem Speicher da
  const b = smoke({ store: a.store, now: NOW + 5 * MIN, netz: () => 'haengt' });
  assert.ok(!b.wx().includes('Lade Wetterdaten'), 'kein «Lade Wetterdaten…»');
  assert.ok(b.wx().includes('MeteoSchweiz Pfäffikon&nbsp;ZH:</a>'), 'Messwerte aus dem Speicher');
  assert.deepEqual([b.window.LSZK_WX.src, b.window.LSZK_WX.time, b.window.LSZK_WX.ageMin, b.window.LSZK_WX.stale], ['pfa', PFA_ZEIT, 15, false]);
  assert.equal(jetzt(b.bar()).text, FRISCH.replace('vor 10 min', 'vor 15 min'));
  assert.equal(netzZeile(b.bar()), 'Gespeicherter Stand 14:40 – wird aktualisiert …');
  assert.ok(b.els['om-content'].innerHTML.includes('Open-Meteo</a> · Stand 14:40</div>'), 'Prognose aus dem Speicher mit Stand');
  assert.ok(b.els['thermik-content'].innerHTML.includes('Vorhersage: Open-Meteo · Stand 14:40'));
  assert.ok(b.bar().includes('Platz '), 'Platzstatus aus dem Speicher');
  // Neustart, Netz weg: Werte bleiben, Verbindungszeile nennt alle Gruppen
  const c = smoke({ store: a.store, now: NOW + 5 * MIN, netz: () => null });
  await tick(20);
  assert.deepEqual(c.errors, []);
  assert.deepEqual([c.window.LSZK_WX.src, c.window.LSZK_WX.time], ['pfa', PFA_ZEIT]);
  assert.equal(jetzt(c.bar()).text, FRISCH.replace('vor 10 min', 'vor 15 min'));
  assert.equal(netzZeile(c.bar()), '⚠ Keine Verbindung – Stand 14:40 ' + ALLE);
  assert.ok(c.wx().includes('MeteoSchweiz Pfäffikon&nbsp;ZH:</a>'));
  assert.equal(c.els['om-card'].style.display, '', 'Prognose bleibt');
  // laufende Seite: ein Fehlabruf lässt die Anzeige stehen
  let aus = false;
  const d = smoke({ netz: (u) => (aus ? null : netzOk(u)) });
  await tick(20);
  aus = true;
  d.clock.now += 6 * MIN;
  await d.t.loadWetter();
  await tick(20);
  assert.ok(d.wx().includes('MeteoSchweiz Pfäffikon&nbsp;ZH:</a>'), 'Messwerte bleiben');
  assert.deepEqual([d.window.LSZK_WX.src, d.window.LSZK_WX.time, d.window.LSZK_WX.ageMin], ['pfa', PFA_ZEIT, 16]);
  assert.equal(jetzt(d.bar()).text, FRISCH.replace('vor 10 min', 'vor 16 min'));
  assert.equal(netzZeile(d.bar()), '⚠ Keine Verbindung – Stand 14:40 (Messwerte, Platzstatus, METAR)');
  assert.ok(d.bar().includes('Platz '), 'Platzstatus bleibt');
  aus = false;
  d.clock.now += MIN;
  await d.t.loadWetter();
  await tick(20);
  assert.equal(netzZeile(d.bar()), '', 'wieder da: Zeile weg');
});

test('Veraltet: Schnittstelle des Rechners wird stale, «Jetzt»-Zeile grau ohne Seitenwind; über 60 min keine Daten; Minutentakt', async () => {
  const a = smoke();
  await tick(20);
  // Neustart nach 40 min (Messung 50 min alt), Netz weg
  const b = smoke({ store: a.store, now: NOW + 40 * MIN, netz: () => null });
  await tick(20);
  assert.deepEqual([b.window.LSZK_WX.src, b.window.LSZK_WX.time, b.window.LSZK_WX.ageMin, b.window.LSZK_WX.stale], ['pfa', PFA_ZEIT, 50, true]);
  let j = jetzt(b.bar());
  assert.deepEqual([j.cls, j.dot, j.text], ['brf-jetzt brf-alt', GRAU, 'Wind 212°/11 kt, Böen 16 · QNH 1033 · veraltet, Stand 14:30']);
  // nach 70 min: MeteoSchweiz gilt als ausgefallen, Speck auch -> keine aktuellen Daten
  const c = smoke({ store: a.store, now: NOW + 60 * MIN, netz: () => null });
  await tick(20);
  assert.deepEqual([c.window.LSZK_WX.src, c.window.LSZK_WX.stale], [null, true]);
  assert.equal(jetzt(c.bar()).text, 'Wind: keine aktuellen Daten');
  // nach Ablauf von keep (120 min) gibt es keinen Stand mehr
  const e = smoke({ store: a.store, now: NOW + 125 * MIN, netz: () => 'haengt' });
  assert.ok(e.wx().includes('Lade Wetterdaten…'));
  assert.equal(e.store.m.has('lszk-p1-pfa'), false, 'abgelaufener Eintrag gelöscht');
  // Minutentakt: die laufende Seite zeichnet die Leiste ohne Netz neu
  const m = smoke();
  await tick(20);
  const takt = m.intervals.find((x) => x.ms === 60000);
  assert.ok(takt, 'Minutentakt');
  m.clock.now += 6 * MIN;
  takt.f();
  assert.equal(jetzt(m.bar()).text, FRISCH.replace('vor 10 min', 'vor 16 min'));
  m.clock.now += 30 * MIN;
  takt.f();
  j = jetzt(m.bar());
  assert.deepEqual([j.cls, j.text], ['brf-jetzt brf-alt', 'Wind 212°/11 kt, Böen 16 · QNH 1033 · veraltet, Stand 14:30']);
  const n = m.fetched.length;
  takt.f();
  assert.equal(m.fetched.length, n, 'Minutentakt ohne Netz');
});

test('Rückkehr in den Tab: Kameras, Messwerte nach 5 min, Prognose mit eigener Sperre; Laufnummer der Messwerte', async () => {
  const s = smoke();
  await tick(20);
  const zaehle = (p) => s.fetched.filter((u) => u.startsWith(p)).length;
  s.clock.now += 6 * MIN;
  s.listeners.visibilitychange();
  await tick(20);
  assert.deepEqual([zaehle('data/cam-status.json'), zaehle('data/lszk_latest.json'), zaehle('https://api.open-meteo.com/')], [2, 2, 1]);
  s.clock.now += 10 * MIN;
  s.listeners.visibilitychange();
  await tick(20);
  assert.deepEqual([zaehle('data/lszk_latest.json'), zaehle('https://api.open-meteo.com/')], [3, 2], 'nach 16 min auch die Prognose');
  // zwei Abrufe überlappen: die ältere Antwort überschreibt die neuere nicht
  let n = 0, freigeben;
  const gehalten = new Promise((r) => { freigeben = r; });
  const t = smoke({ netz: (u) => (u === SMN_URL && n++ === 0
    ? gehalten.then(() => vqCsv(Date.parse('2026-12-08T13:35:00Z'), '5.2;75;1.0;20.0;30.0;90;1033.4;965.1;0.0')) : netzOk(u)) });
  await tick(20);
  assert.equal(t.window.LSZK_WX, undefined, 'erster Abruf hängt noch');
  t.clock.now += MIN;
  await t.t.loadWetter();
  await tick(20);
  assert.deepEqual([t.window.LSZK_WX.windDir, t.window.LSZK_WX.time], [212, PFA_ZEIT]);
  freigeben();
  await tick(20);
  assert.deepEqual([t.window.LSZK_WX.windDir, t.window.LSZK_WX.time], [212, PFA_ZEIT], 'überholte Antwort ohne Wirkung');
  assert.equal(jetzt(t.bar()).text, FRISCH.replace('vor 10 min', 'vor 11 min'));
});

/* ── Nachbesserung: Briefing, DABS und Prognose (Speicher, Fehlabruf, Laufnummern, Chips), Zeitlimits ── */
const AI_REPO = JSON.parse(datei('data/ai_status.json')), DABS_REPO = JSON.parse(datei('data/dabs.json'));
const chipsVon = (bar) => [...bar.matchAll(/<span class="brf-chip">.*?<\/span>(.*?)<\/span>/g)].map((m) => txt(m[1]));
async function briefingSpeicher(main) {
  const a = smoke({ main });
  await tick(20);
  assert.deepEqual([a.t.ai().data, a.t.ai().dabs], [AI_REPO, DABS_REPO]);
  // Start aus dem Speicher, Netz hängt: Briefing und DABS stehen sofort da
  const b = smoke({ main, store: a.store, now: NOW + 5 * MIN, netz: () => 'haengt' });
  assert.deepEqual([b.t.ai().data, b.t.ai().dabs], [AI_REPO, DABS_REPO], 'Briefing und DABS aus dem Speicher');
  // Fehlabruf ohne Speicher (Eintrag abgelaufen oder gesperrt): der angezeigte Stand bleibt
  let aus = false;
  const c = smoke({ main, netz: (u) => (aus ? null : netzOk(u)) });
  await tick(20);
  c.store.m.delete('lszk-p1-ai');
  c.store.m.delete('lszk-p1-dabs');
  aus = true;
  c.clock.now += 11 * MIN;
  await c.t.loadAi();
  await tick(20);
  assert.deepEqual([c.t.ai().data, c.t.ai().dabs], [AI_REPO, DABS_REPO], 'Fehlabruf verwirft den Stand nicht');
}
test('Briefing und DABS: Start aus dem Speicher; ein Fehlabruf ohne Speicher verwirft den angezeigten Stand nicht', () => briefingSpeicher());

async function laufnummern(main) {
  // je Quelle hält das Netz die erste Antwort zurück; sie kommt erst nach der zweiten und darf nichts ändern
  const frei = {}, n = {};
  const alt = { ai: Object.assign(clone(AI_REPO), { generated_utc: '2026-12-08T05:00:00Z', alt: true }), dabs: Object.assign(clone(DABS_REPO), { alt: true }) };
  const halten = (key, url, wert) => {
    n[key] = (n[key] || 0) + 1;
    return n[key] === 1 ? new Promise((r) => { frei[key] = () => r(wert); }) : netzOk(url);
  };
  const s = smoke({ main, netz: (u) => (u.startsWith('data/ai_status.json') ? halten('ai', u, alt.ai)
    : u.startsWith('data/dabs.json') ? halten('dabs', u, alt.dabs)
      : u.startsWith('https://api.open-meteo.com/') ? halten('fc', u, omAntwort(30)) : netzOk(u)) });
  await tick(20);
  s.clock.now += 61000;
  await s.t.loadAi();
  await s.t.loadOpenMeteo();
  await tick(20);
  assert.deepEqual([s.t.ai().data, s.t.ai().dabs], [AI_REPO, DABS_REPO]);
  const om = s.els['om-content'].innerHTML;
  assert.ok(om.includes('<td>14:00</td>'));
  frei.ai(); frei.dabs(); frei.fc();
  await tick(20);
  assert.deepEqual([s.t.ai().data, s.t.ai().dabs], [AI_REPO, DABS_REPO], 'ältere Antworten ohne Wirkung');
  assert.equal(s.els['om-content'].innerHTML, om, 'Prognose bleibt beim neueren Stand');
  assert.deepEqual([JSON.parse(s.store.m.get('lszk-p1-ai')).d, JSON.parse(s.store.m.get('lszk-p1-fc')).d.hourly.wind_speed_10m[0]], [AI_REPO, 5]);
}
test('Laufnummern Briefing, DABS und Prognose: eine ältere Antwort, die zuletzt kommt, ändert weder Anzeige noch Speicher', () => laufnummern());

async function prognoseWeg(main) {
  let aus = false;
  const s = smoke({ main, netz: (u) => (aus ? null : netzOk(u)) });
  await tick(20);
  let chips = chipsVon(s.bar());
  assert.ok(chips.some((c) => c.startsWith('CAPE')) && chips.some((c) => c.startsWith('Regen')) && chips.some((c) => c.startsWith('Thermik')), chips.join(' | '));
  s.store.m.delete('lszk-p1-fc');                              // ohne gespeicherten Stand
  aus = true;
  s.clock.now += 16 * MIN;
  await s.t.loadOpenMeteo();
  await tick(20);
  chips = chipsVon(s.bar());
  assert.ok(!chips.some((c) => /^(CAPE|Gewitter|Regen|Thermik)/.test(c)), 'Prognose weg: ihre Chips auch: ' + chips.join(' | '));
  assert.deepEqual([s.els['om-card'].style.display, s.els['thermik-card'].style.display], ['none', 'none']);
  assert.ok(chips.some((c) => c.startsWith('Platz')), 'die übrigen Chips bleiben');
}
test('Prognose fällt ohne Speicher weg: Karten und ihre Chips (CAPE, Regen, Thermik) verschwinden, die übrigen bleiben', () => prognoseWeg());

function zeitlimits(main) {
  const s = smoke({ main, netz: () => 'haengt' });
  const ms = (vor) => s.limits.filter(([u]) => u.startsWith(vor)).map(([, m]) => m);
  assert.deepEqual([ms(PFA_URL), ms(SMN_URL)], [[8000], [8000]], 'MeteoSchweiz 8 s');
  for (const vor of ['data/cam-status.json', 'data/ai_status.json', 'data/dabs.json', 'data/lszk_latest.json', 'metar-lszk.json',
    'data/metar_foehn.json', 'data/fgzo_status.json', 'https://api.open-meteo.com/']) {
    assert.deepEqual(ms(vor), [15000], vor + ': 15 s');
  }
}
test('Zeitlimits in der Seite: MeteoSchweiz 8 s, eigene Dateien und Open-Meteo 15 s', () => zeitlimits());

/* ── Nachbesserung LSZK: Föhn, Grenzen im Minutentakt, Punkt der «Jetzt»-Zeile, Start mit altem Speicher ── */
function foehnGrenze(main) {
  const s = smoke({ main, netz: () => 'haengt' }), d = JSON.parse(datei('data/metar_foehn.json'));
  const obs = Math.min(Date.parse(d.sued.obs_utc), Date.parse(d.nord.obs_utc));
  assert.equal(s.t.foehnAus(d, obs + 120 * MIN).obs.getTime(), obs, 'genau 120 min: gilt');
  assert.deepEqual(s.t.foehnAus(d, obs + 120 * MIN + 1), { sued: null, nord: null, obs: null }, 'älter: keine Anzeige');
}
test('Föhn-Index: genau 120 min alt gilt noch, älter nicht', () => foehnGrenze());

async function minutentakt(main) {
  const m = smoke({ main });
  await tick(20);
  const takt = m.intervals.find((x) => x.ms === 60000);
  const sonne = () => m.els['sunrise-bar'].textContent;
  assert.ok(sonne().endsWith(' · Betriebsschluss 16:39, noch 1 h 59'), sonne());
  m.clock.now = NOW + 6 * MIN;
  takt.f();
  assert.ok(sonne().endsWith(' · Betriebsschluss 16:39, noch 1 h 53'), 'Minutentakt zeichnet die Sonnenzeile: ' + sonne());
  const auf = (ms) => { m.clock.now = ms; takt.f(); return jetzt(m.bar()); };
  let j = auf(PFA_ZEIT + 45 * MIN - 1);
  assert.deepEqual([j.cls, j.text], ['brf-jetzt', FRISCH.replace('vor 10 min', 'vor 44 min')]);
  j = auf(PFA_ZEIT + 45 * MIN);
  assert.deepEqual([j.cls, j.dot, j.text], ['brf-jetzt brf-alt', GRAU, 'Wind 212°/11 kt, Böen 16 · QNH 1033 · veraltet, Stand 14:30'], 'genau 45 min: veraltet');
  j = auf(PFA_ZEIT + 60 * MIN);
  assert.equal(j.text, 'Wind 212°/11 kt, Böen 16 · QNH 1033 · veraltet, Stand 14:30', 'genau 60 min: noch der Wert');
  j = auf(PFA_ZEIT + 60 * MIN + 1);
  assert.deepEqual([j.cls, j.text], ['brf-jetzt brf-alt', 'Wind: keine aktuellen Daten'], 'über 60 min: keine Daten');
}
test('Minutentakt: Sonnenzeile neu; «Jetzt»-Zeile genau ab 45 min veraltet, über 60 min «keine aktuellen Daten»', () => minutentakt());

async function punktAlter(main) {
  const W_RUHIG = '5.2;75;1.0;10.0;15.0;212;1033.4;965.1;0.0';     // 5 kt, Böe 8 kt: grün, solange die Messung frisch ist
  const m = smoke({ main, netz: (u) => netzOk(u, W_RUHIG) });
  await tick(20);
  const takt = m.intervals.find((x) => x.ms === 60000);
  assert.equal(jetzt(m.bar()).dot, GRUEN);
  m.clock.now = PFA_ZEIT + 30 * MIN;
  takt.f();
  assert.equal(jetzt(m.bar()).dot, GRUEN, 'genau 30 min: noch grün');
  m.clock.now = PFA_ZEIT + 31 * MIN;
  takt.f();
  const j = jetzt(m.bar());
  assert.deepEqual([j.cls, j.dot], ['brf-jetzt', GRAU], 'über 30 min: nie grün, auch ohne neuen Abruf');
}
test('Punkt der «Jetzt»-Zeile: zwischen zwei Abrufen nach über 30 min nicht mehr grün (Alter mit der Uhr von jetzt)', () => punktAlter());

async function startAlt(main) {
  const a = smoke({ main });
  await tick(20);
  // Messung 60 min alt: daraus entsteht noch eine Anzeige
  const b = smoke({ main, store: a.store, now: PFA_ZEIT + 60 * MIN, netz: () => 'haengt' });
  assert.ok(b.wx().includes('MeteoSchweiz Pfäffikon&nbsp;ZH:</a>'), 'genau 60 min: aus dem Speicher');
  // 61 bis 120 min: der Speicher gilt noch (keep), liefert aber keine Werte mehr: Start wie ohne Speicher
  for (const min of [61, 90, 119]) {
    const c = smoke({ main, store: a.store, now: PFA_ZEIT + min * MIN, netz: () => 'haengt' });
    assert.ok(c.store.m.has('lszk-p1-pfa'), min + ' min: Eintrag noch da');
    assert.ok(c.wx().includes('Lade Wetterdaten…') && !c.wx().includes('keine aktuellen Daten'), min + ' min: ' + c.wx().slice(0, 120));
    assert.equal(jetzt(c.bar()), null, min + ' min: keine «Jetzt»-Zeile bis zur Antwort');
    assert.equal(c.window.LSZK_WX, undefined);
  }
}
test('Start mit 60 bis 120 min altem Messwert-Speicher: ohne Werte wie ohne Speicher (kein «keine aktuellen Daten» bis zur Antwort)', () => startAlt());

/* ── Verbindungszeile nach Kamera- und Briefing-Fehler, Sperre der Prognose nach einem Fehlschlag, 10-min-Takt ── */
async function netzNachAbruf(main) {
  let aus = false;
  const s = smoke({ main, netz: (u) => (aus ? null : netzOk(u)) });
  await tick(20);
  assert.equal(netzZeile(s.bar()), '');
  aus = true;
  s.clock.now += 90000;
  s.intervals.find((x) => x.ms === 90000).f();               // Kameratakt scheitert; kein anderer Anlass zum Zeichnen
  await tick(20);
  assert.equal(netzZeile(s.bar()), '⚠ Keine Verbindung – Stand 14:40 (Kameras)', 'nach dem Kamerafehler nachgeführt');
  s.clock.now += MIN;
  await s.t.loadAi();
  await tick(20);
  assert.equal(netzZeile(s.bar()), '⚠ Keine Verbindung – Stand 14:40 (Briefing, DABS, Kameras)', 'nach dem Briefingfehler nachgeführt');
}
test('Verbindungszeile wird nach einem Kamera- und einem Briefing-Fehlabruf sofort nachgeführt (P1.nachAbruf)', () => netzNachAbruf());

async function prognoseSperre(main) {
  let n = 0;
  const s = smoke({ main, netz: (u) => (u.startsWith('https://api.open-meteo.com/') && n++ === 0 ? null : netzOk(u)) });
  await tick(20);
  const om = () => s.fetched.filter((u) => u.startsWith('https://api.open-meteo.com/')).length;
  assert.equal(om(), 1);
  s.clock.now += 59000;
  s.t.loadOpenMeteo();
  assert.equal(om(), 1, 'unter 60 s nach dem Fehlschlag kein neuer Versuch');
  s.clock.now += 2000;
  await s.t.loadOpenMeteo();
  await tick(20);
  assert.equal(om(), 2, 'nach 60 s ein neuer Versuch (nicht erst nach 15 min)');
  assert.ok(s.els['om-content'].innerHTML.includes('<td>14:00</td>'));
  s.clock.now += 14 * MIN;
  s.t.loadOpenMeteo();
  assert.equal(om(), 2, 'nach Erfolg 15 min Ruhe');
}
test('Prognose: nach einem Fehlschlag frühestens nach 60 s ein neuer Versuch, nach Erfolg 15 min Ruhe', () => prognoseSperre());

async function zehnMinTakt(main) {
  const s = smoke({ main });
  await tick(20);
  const zaehle = (p) => s.fetched.filter((u) => u.startsWith(p)).length;
  const vorher = [PFA_URL, SMN_URL, 'data/lszk_latest.json', 'data/fgzo_status.json', 'data/ai_status.json', 'https://api.open-meteo.com/'].map(zaehle);
  s.clock.now += 16 * MIN;
  s.intervals.find((x) => x.ms === 600000).f();
  await tick(20);
  const nachher = [PFA_URL, SMN_URL, 'data/lszk_latest.json', 'data/fgzo_status.json', 'data/ai_status.json', 'https://api.open-meteo.com/'].map(zaehle);
  assert.deepEqual(nachher, vorher.map((x) => x + 1), '10-min-Takt: Messwerte, Platzstatus, Briefing und Prognose');
  assert.equal(s.window.LSZK_WX.ageMin, 26, 'Messwerte neu ausgewertet');
}
test('10-min-Takt lädt Messwerte (MeteoSchweiz, Speck, FGZO), Briefing und Prognose', () => zehnMinTakt());

/* ── Böe ohne Richtung nicht im Diagramm; «Regen am Platz» nur mit frischer Regenmessung ── */
const chipTexte = (bar) => [...bar.matchAll(/<span class="brf-chip">(.*?)<\/span><\/span>|<span class="brf-chip"><span[^>]*><\/span>(.*?)<\/span>/g)].map((m) => txt(m[0]));
function boeOhneRichtung(main) {
  const s = smoke({ main, netz: () => 'haengt' });
  const el = s.els['wx-content'];
  const zeig = (q, kt, dir, gust) => {
    const w = s.t.wxEmpty(q);
    Object.assign(w, { windKt: kt, windDir: dir, gustKt: gust, qnh: 1020.6, zeit: new Date(NOW - 15 * MIN), zeitAelteste: new Date(NOW - 15 * MIN), alterMin: 15, alterMaxMin: 15 });
    s.t.renderAll(el, w, null, null);
    return { html: el.innerHTML, text: jetzt(s.bar()).text, rwy: s.t.briefing().rwy };
  };
  const STILL = 'Bevorzugte Piste: <span style="color:var(--text);">Windstill</span>';
  for (const [label, q, kt, gust, text, kachel] of [
    ['MeteoSchweiz 0,5 kt, Böe 8', 'pfa', 0.5, 8, 'Windstill, Böen 8 · QNH 1020 · vor 15 min', 'Böenspitze (1&nbsp;s)'],
    ['MeteoSchweiz 0,5 kt, Böe 20', 'pfa', 0.5, 20, 'Windstill, Böen 20 · QNH 1020 · vor 15 min', 'Böenspitze (1&nbsp;s)'],
    ['MeteoSchweiz 1 kt, Böe 20', 'pfa', 1, 20, 'Windstill, Böen 20 · QNH 1020 · vor 15 min', 'Böenspitze (1&nbsp;s)'],
    ['Ersatz Speck 0,5 kt, Böe 8', 'speck', 0.5, 8, 'Windstill, Böen 8 (Ersatz Speck) · vor 15 min', 'Böen (10&nbsp;min)']]) {
    const r = zeig(q, kt, null, gust);
    assert.ok(r.html.includes(STILL), label + ': Diagramm «Windstill»');
    assert.ok(!r.html.includes('Böen quer'), label + ': keine Böe gegen eine erfundene Richtung');
    assert.equal(r.rwy.hasGust, false, label + ': briefing.rwy ohne Böe wie das Diagramm');
    assert.equal(r.text, text, label + ': «Jetzt»-Zeile nennt die Böe weiter');
    assert.ok(r.html.includes(kachel), label + ': Böen-Kachel bleibt');
  }
  // mit echter Richtung weiter mit «Böen quer»
  let r = zeig('pfa', 0.5, 300, 8);
  assert.ok(r.html.includes(STILL) && r.html.includes('Böen quer: 1 km/h / 1 kt'), 'still mit Richtung 300°');
  assert.equal(r.rwy.hasGust, true);
  r = zeig('pfa', 5, 30, 20);
  assert.ok(r.html.includes('Böen quer: 37 km/h / 20 kt'), '30°, Böe 20 kt');
  r = zeig('speck', 0.5, 300, 8);
  assert.ok(r.html.includes('Böen quer: 1 km/h / 1 kt'), 'Speck mit Richtung');
}
test('Pistendiagramm: Windstille ohne Richtung mit Böe ohne «Böen quer» (MeteoSchweiz und Speck), mit Richtung weiter mit', () => boeOhneRichtung());

async function regenFrisch(main) {
  const W_REGEN = '5.2;75;1.0;20.0;30.0;212;1033.4;965.1;0.4';     // 0,4 mm in 10 min
  let aus = false;
  const m = smoke({ main, netz: (u) => (aus ? null : netzOk(u, W_REGEN)) });
  await tick(20);
  aus = true;                                                       // ab jetzt ohne Netz: nur der Minutentakt zeichnet
  const takt = m.intervals.find((x) => x.ms === 60000);
  const chips = (ms) => { m.clock.now = ms; takt.f(); return chipTexte(m.bar()); };
  let c = chips(PFA_ZEIT + 44 * MIN);
  assert.ok(c.includes('Regen am Platz') && !c.some((x) => /^Regen \d+ %$/.test(x)), '44 min: ' + c.join(' | '));
  c = chips(PFA_ZEIT + 45 * MIN - 1);
  assert.ok(c.includes('Regen am Platz'), 'knapp unter 45 min: ' + c.join(' | '));
  for (const min of [45, 50]) {
    c = chips(PFA_ZEIT + min * MIN);
    assert.ok(!c.includes('Regen am Platz'), min + ' min: kein «Regen am Platz»: ' + c.join(' | '));
    assert.ok(c.includes('Regen 10 %'), min + ' min: Regenwahrscheinlichkeit: ' + c.join(' | '));
  }
  m.t.openBrfModal();
  assert.ok(!m.els['brf-modal-content'].innerHTML.includes('Niederschlag'), 'auch nicht im Erklärfenster');
  // Stand aus dem Speicher, 50 min alt, Netz hängt
  const b = smoke({ main, store: m.store, now: PFA_ZEIT + 50 * MIN, netz: () => 'haengt' });
  assert.equal(jetzt(b.bar()).cls, 'brf-jetzt brf-alt');
  c = chipTexte(b.bar());
  assert.ok(!c.includes('Regen am Platz') && c.includes('Regen 10 %'), 'Speicher 50 min: ' + c.join(' | '));
  // ohne lesbare Messzeit: gilt als veraltet; Speck mit eigener Messzeit frisch
  const el = b.els['wx-content'];
  const w = b.t.wxEmpty('pfa');
  Object.assign(w, { windKt: 4, windDir: 300, qnh: 1020, rain10: 0.4, rainMmH: 2.4, rainZeit: new Date(b.clock.now - 5 * MIN), zeit: new Date(b.clock.now - 5 * MIN), alterMin: 5 });
  b.t.renderAll(el, w, null, null);
  assert.ok(chipTexte(b.bar()).includes('Regen am Platz'), 'frische Regen-Messzeit: ' + chipTexte(b.bar()).join(' | '));
  assert.equal(b.t.briefing().wx, w);
  w.rainZeit = null;                                                // die Wetterkachel braucht die Zeit: nur das Briefing neu zeichnen
  b.t.renderBriefing();
  assert.ok(!chipTexte(b.bar()).includes('Regen am Platz'), 'ohne Regen-Messzeit');
  w.rainZeit = new Date('kaputt');
  b.t.renderBriefing();
  assert.ok(!chipTexte(b.bar()).includes('Regen am Platz'), 'unlesbare Regen-Messzeit');
  const sp = b.t.wxEmpty('speck');
  Object.assign(sp, { windKt: 4, windDir: 300, qnh: 1018, rainMmH: 2, zeit: new Date(b.clock.now - 5 * MIN), alterMin: 5 });
  b.t.renderAll(el, sp, null, null);
  assert.ok(chipTexte(b.bar()).includes('Regen am Platz'), 'Speck mit frischer Messzeit');
}
test('«Regen am Platz» nur bei einer Regenmessung unter 45 min (Uhr von jetzt), sonst Regenwahrscheinlichkeit', () => regenFrisch());

/* ── Mutationsproben am Hauptskript ── */
function mainMutiert(from, to) {
  assert.equal(MAIN.split(from).length - 1, 1, 'Mutationsstelle nicht eindeutig: ' + from);
  return MAIN.replace(from, to);
}
test('Mutationsproben Hauptskript: Speicher, Fehlabruf, Laufnummern, Chips, Zeitlimits, Föhn, Grenzen, Punkt, Start mit altem Speicher', async () => {
  const cases = [
    ['Start: Briefing und DABS nicht aus dem Speicher', mainMutiert('      if (g && aiObj(g.d)) ai.data = g.d;\n', ''), briefingSpeicher],
    ['Fehlabruf Briefing verwirft den Stand', mainMutiert('if (r.d) ai.data = r.d; else if (ai.data === undefined) ai.data = null;', 'ai.data = r.d;'), briefingSpeicher],
    ['Fehlabruf DABS verwirft den Stand', mainMutiert('if (r.d) ai.dabs = r.d; else if (ai.dabs === undefined) ai.dabs = null;', 'ai.dabs = r.d;'), briefingSpeicher],
    ['ohne Laufnummer Briefing', mainMutiert('if (seq === aiSeq) {', 'if (true) {'), laufnummern],
    ['ohne Laufnummer DABS', mainMutiert('if (seq !== dabsSeq) return; ', ''), laufnummern],
    ['ohne Laufnummer Prognose', mainMutiert('        if (seq !== omSeq) return;\n', ''), laufnummern],
    ['Prognose weg: Chips bleiben', mainMutiert('delete briefing.capeMax; delete briefing.hasTs; delete briefing.rainProb;', ''), prognoseWeg],
    ['Prognose weg: Thermik-Chip bleibt', mainMutiert('        delete briefing.thermik;\n', ''), prognoseWeg],
    ['MeteoSchweiz mit 15 s', mainMutiert('p1Text(PFA_URL, WX_TIMEOUT_MS)', 'p1Text(PFA_URL, P1.ms)'), zeitlimits],
    ['eigene Datei mit 1 h', mainMutiert("p1Json('data/fgzo_status.json?t=' + Date.now(), P1.ms)", "p1Json('data/fgzo_status.json?t=' + Date.now(), 3600000)"), zeitlimits],
    ['Föhn ohne Altersgrenze', mainMutiert('      if (now - obs > FOEHN_MAX_AGE_MIN * 60000) return none;\n', ''), foehnGrenze],
    ['Minutentakt ohne Sonnenzeile', mainMutiert('      renderBriefing();\n      renderSun();\n    }, 60000);', '      renderBriefing();\n    }, 60000);'), minutentakt],
    ['veraltet erst über 45 min', mainMutiert('veraltet: alter >= WX_STALE_MIN', 'veraltet: alter > WX_STALE_MIN'), minutentakt],
    ['Obergrenze 60 min entfernt', mainMutiert('if (alter === null || alter > (w.ersatz ? SPECK_MAX_AGE_MIN : PFA_MAX_AGE_MIN)) return null;',
      'if (alter === null || (w.ersatz && alter > SPECK_MAX_AGE_MIN)) return null;'), minutentakt],
    ['Punkt mit dem Alter vom Ladezeitpunkt', mainMutiert('var gLate = !bw.ersatz && gAlter !== null && gAlter > PFA_LATE_MIN;',
      'var gLate = !bw.ersatz && bw.alterMin !== null && bw.alterMin > PFA_LATE_MIN;'), punktAlter],
    ['Verbindungszeile nicht nachgeführt (L16)', mainMutiert('P1.nachAbruf = function () { renderBriefing(); };', 'P1.nachAbruf = function () {};'), netzNachAbruf],
    ['Prognose: Fehlabruf sperrt 15 min (L20)', mainMutiert('if (r.ok) omLastLoad = r.t;', 'omLastLoad = Date.now();'), prognoseSperre],
    ['Prognose: keine 60-s-Sperre', mainMutiert('      if (now - omVersuch < 60000) return;   // ein Abruf läuft oder scheiterte eben: frühestens nach 60 s\n', ''), prognoseSperre],
    ['10-min-Takt ohne Messwerte (L25)', mainMutiert('      loadOpenMeteo();\n      loadWetter();\n      loadAi();\n    }, 600000);', '      loadOpenMeteo();\n      loadAi();\n    }, 600000);'), zehnMinTakt],
    ['Böe ohne Richtung im Diagramm', mainMutiert('var diagWgst = (wdir !== null && wgstKt !== null) ? wgstKt : 0;', 'var diagWgst = wgstKt !== null ? wgstKt : 0;'), boeOhneRichtung],
    ['Regen am Platz ohne Altersbedingung', mainMutiert('if (bRain > 0 && bRainFrisch) {', 'if (bRain > 0) {'), regenFrisch],
    ['Start zeichnet jeden gespeicherten Messwert',mainMutiert('      var mess = !!wxMess(r, now).quelle;\n', "      var mess = !!(r.pfa.d || r.smn.d || r.speck.d);\n"), startAlt]
  ];
  for (const [label, code, check] of cases) {
    let caught = false;
    try { await check(code); } catch (err) { caught = true; }
    assert.ok(caught, 'Mutante nicht erkannt: ' + label);
  }
});

test('«Jetzt»-Zeile gleich Pistendiagramm für ein Raster aus Richtung und Stärke; ohne Richtung «Richtung fehlt»', async () => {
  const s = smoke({ netz: () => 'haengt' });
  const el = s.els['wx-content'];
  for (let dir = 10; dir <= 360; dir += 25) {
    for (const kt of [0.4, 1.4, 1.6, 3, 5.5, 8, 12.3, 18, 27, 40]) {
      for (const gust of [null, kt + 6]) {
        const w = s.t.wxEmpty('pfa');
        Object.assign(w, { windKt: kt, windDir: dir, gustKt: gust, qnh: 1020.6, zeit: new Date(NOW - 15 * MIN), zeitAelteste: new Date(NOW - 15 * MIN), alterMin: 15, alterMaxMin: 15 });
        s.t.renderAll(el, w, null, null);
        const svg = el.innerHTML, j = jetzt(s.bar()), label = dir + '°/' + kt + '/' + gust;
        const pref = /Bevorzugte Piste: <span style="color:var\(--text\);">(.*?)<\/span>/.exec(svg)[1];
        const quer = /Seitenwindkomponente<\/text><text [^>]*fill="(#[0-9a-f]{6})">(\d+) km\/h \/ (\d+) kt<\/text>/.exec(svg);
        if (pref === 'Windstill') {
          assert.ok(j.text.startsWith('Windstill') && !j.text.includes('Seitenwind') && !j.text.includes('Piste'), label + ': ' + j.text);
          continue;
        }
        const pfeil = /font-weight="bold" fill="#[0-9a-f]{6}">(\d+) kt<\/text>/.exec(svg);
        const m = /^Wind (\d{3})°\/(\d+) kt(?:, Böen (\d+))? · <?.*?Seitenwind (\d+) kt · Piste (\d\d) · QNH 1020 · vor 15 min$/.exec(j.text);
        assert.ok(m, label + ': ' + j.text);
        assert.equal(+m[1] % 360, dir % 360, label);
        assert.equal(m[2], pfeil[1], label + ' kt');
        assert.equal(m[4], quer[3], label + ' Seitenwind');
        assert.ok(j.html.includes('<span style="color:' + quer[1] + '">Seitenwind '), label + ' Farbe');
        assert.equal(m[5], pref, label + ' Piste');
      }
    }
  }
  // ohne Richtung ab 2 kt: kein Diagramm, «Richtung fehlt»
  const w = s.t.wxEmpty('pfa');
  Object.assign(w, { windKt: 6, windDir: null, gustKt: null, qnh: 1020.6, zeit: new Date(NOW - 15 * MIN), alterMin: 15 });
  s.t.renderAll(el, w, null, null);
  assert.ok(el.innerHTML.includes('Keine aktuellen<br>Winddaten'));
  assert.equal(jetzt(s.bar()).text, 'Wind 6 kt, Richtung fehlt · QNH 1020 · vor 15 min');
  // Ersatz Speck: Zusatz, kein QNH, Punkt nie grün
  const sp = s.t.wxEmpty('speck');
  Object.assign(sp, { windKt: 4, windDir: 300, gustKt: 7, qnh: 1018, zeit: new Date(NOW - 5 * MIN), alterMin: 5 });
  s.t.renderAll(el, sp, null, null);
  const j = jetzt(s.bar());
  assert.deepEqual([j.dot, j.text], [GRAU, 'Wind 300°/4 kt, Böen 7 (Ersatz Speck) · Seitenwind 1 kt · Piste 30 · vor 5 min']);
  // Speck über 30 min: gilt nicht mehr
  s.clock.now += 26 * MIN;
  s.t.renderBriefing();
  assert.equal(jetzt(s.bar()).text, 'Wind: keine aktuellen Daten');
  // Messzeit in der Zukunft
  const z = s.t.wxEmpty('pfa');
  Object.assign(z, { windKt: 4, windDir: 300, qnh: 1018, zeit: new Date(s.clock.now + 20 * MIN), alterMin: -20 });
  s.t.renderAll(el, z, null, null);
  assert.equal(jetzt(s.bar()).text, 'Messzeit unplausibel');
});

/* ── LSZK: Betriebsschluss in der Sonnenzeile ── */
const ISO = (ms) => new Date(ms).toISOString().replace('.000Z', '+00:00');
function platz(over) {
  return Object.assign({ ok: true, fetched_at_utc: ISO(NOW - 10 * MIN), ampel: 'gruen', status: 'OPEN', traffic: 'LOW TRAFFIC', closing: '16:50',
    runway_condition: 'DRY', updated: '08.12.2026, 07:14', flaeche: 'offen', flaeche_grund: null }, over);
}
test('fgzoSchluss: nur «HH:MM», nicht CLOSED, Abruf von heute; Stand ab 45 min; Sonnenzeile mit Restzeit', () => {
  const s = smoke({ netz: () => 'haengt' });
  const f = (p, now) => s.t.fgzoSchluss(p, now === undefined ? NOW : now);
  assert.deepEqual(f(platz()), { wort: 'Betriebsschluss', min: 1010, stand: null });
  assert.deepEqual(f(platz({ fetched_at_utc: ISO(NOW - 44 * MIN) })).stand, null);
  assert.deepEqual(f(platz({ fetched_at_utc: ISO(NOW - 45 * MIN) })).stand, NOW - 45 * MIN);
  assert.deepEqual(f(platz({ flaeche: 'gesperrt', flaeche_grund: 'nur Helikopterbetrieb', ampel: 'gelb' })).min, 1010, 'nur Heli: Schluss bleibt');
  for (const [label, p] of [['CLOSED', platz({ status: 'CLOSED', closing: '16:50' })], ['CLSD', platz({ status: 'RWY CLSD' })],
    ['ohne closing', platz({ closing: null })], ['Text', platz({ closing: 'ca. 17 Uhr' })], ['mit LT', platz({ closing: '16:50 LT' })],
    ['H:MM', platz({ closing: '9:30' })], ['gestern', platz({ fetched_at_utc: '2026-12-07T22:50:00+00:00' })], ['ohne Abrufzeit', platz({ fetched_at_utc: null })],
    ['kaputt', platz({ fetched_at_utc: 'kaputt' })], ['null', null], ['undefined', undefined], ['Liste', []]]) {
    assert.equal(f(p), null, label);
  }
  // Tageswechsel in Zürich: Abruf 23:50 Uhr gilt um 00:10 Uhr nicht mehr
  assert.equal(f(platz({ fetched_at_utc: '2026-12-08T22:50:00+00:00' }), Date.parse('2026-12-08T23:10:00Z')), null);
  // Sonnenzeile
  const bar = () => s.els['sunrise-bar'].textContent;
  const b = s.t.briefing();
  b.platz = platz({ closing: '16:39' });
  s.t.renderSun();
  assert.match(bar(), /^☀ Aufgang \d\d:\d\d {2}· {2}Untergang \d\d:\d\d \(Lokal\) · Betriebsschluss 16:39, noch 1 h 59$/);
  b.platz = platz({ closing: '16:39', fetched_at_utc: '2026-12-08T12:31:00+00:00' });
  s.t.renderSun();
  assert.ok(bar().endsWith(' · Betriebsschluss 16:39 (Stand 13:31), noch 1 h 59'), bar());
  b.platz = platz({ status: 'CLOSED' });
  s.t.renderSun();
  assert.match(bar(), /^☀ Aufgang \d\d:\d\d {2}· {2}Untergang \d\d:\d\d \(Lokal\)$/);
  s.clock.now = Date.parse('2026-12-08T15:45:00Z');
  b.platz = platz({ closing: '16:39', fetched_at_utc: ISO(s.clock.now - 5 * MIN) });
  s.t.renderSun();
  assert.ok(bar().endsWith(' · Betriebsschluss 16:39, beendet'), bar());
  s.clock.now = Date.parse('2026-12-08T05:30:00Z');             // 06:30, vor Sonnenaufgang
  b.platz = platz({ closing: '16:39', fetched_at_utc: ISO(s.clock.now - 5 * MIN) });
  s.t.renderSun();
  assert.ok(bar().endsWith(' (Lokal) · Betriebsschluss 16:39'), bar());
});

test('Punkt 9 und 14: Systemschrift; alt-Texte der Speck-Kameras passen zum Titel; CSS der neuen Zeilen; keine Thermik-Abfrage mehr', () => {
  assert.ok(SRC.includes("      --font:        system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;\n"));
  const karte = (href) => {
    const a = SRC.indexOf('<a href="' + href + '"');
    return SRC.slice(a, SRC.indexOf('</div>\n      </div>', a));
  };
  const runway = karte('https://fgzo.ch/webcam/images/fgzo.jpg'), tank = karte('https://fgzo.ch/webcam/images/fgzo2.jpg');
  assert.ok(runway.includes('>Speck – Runway 30</a>') && runway.includes('alt="Speck Runway 30"'), runway);
  assert.ok(tank.includes('>Speck – Tankstelle</a>') && tank.includes('alt="Speck Tankstelle"'), tank);
  assert.ok(!SRC.includes('Pistenanfang 30"'));
  for (const css of ['    .brf-jetzt { ', '    .brf-jetzt.brf-alt { ', '    .brf-teil { white-space: nowrap; }', '    .brf-netz { ']) assert.ok(SRC.includes(css), css);
  assert.ok(!/loadThermik|TH_URL|thLastLoad|forecast_hours|fetchFoehn/.test(SRC));
  assert.ok(!/\bfetch\(/.test(cut('    function loadWetter() {', '    function findValue(')), 'Messwerte nur über den Kern');
  assert.ok(SRC.includes("    var P1 = { site: 'lszk', tz: 'Europe/Zurich', rwy: { deg: 124, lo: '12', hi: '30' }, ms: 15000,"));
});

/* ── Mutationsproben der Seite: jede Änderung muss ein Test bemerken ── */
function camMutiert(from, to) {
  assert.equal(CAM_CODE.split(from).length - 1, 1, 'Mutationsstelle nicht eindeutig: ' + from);
  return CAM_CODE.replace(from, to);
}
test('Mutationsproben Kameras: t=lastChange, Statusfehler, Ersatzbild, Alter, Rückfall, Laufnummern, Sperre, stehende Statusdatei, Wangen-Lachen', async () => {
  const cases = [
    ['t=lastChange zurück auf Date.now()', camMutiert('? e.lastChange : now);', '? now : now);'), camStatusVorBild],
    ['Statusfehler liefert {}', camMutiert("return p1Quelle('cam', p1Json('data/cam-status.json?t=' + Date.now(), P1.ms), camObjekt);",
      "return fetch('data/cam-status.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; })" +
      ".catch(function () { return {}; }).then(function (d) { return { d: d, t: Date.now(), ok: true }; });"), camStatusFehler],
    ['onerror setzt immer das Ersatzbild', camMutiert("if (img.dataset.p1Bild === '1') {\n          img.dataset.loadError = '1';", "if (false) {\n          img.dataset.loadError = '1';"), camLadefehler],
    ['Alter aus dem Status statt aus dem angezeigten Bild', camMutiert('var lc = shown || (entry && entry.lastChange) || 0;', 'var lc = (entry && entry.lastChange) || 0;'), camLadefehler],
    ['zeitgesteuert schon nach dem ersten Fehler', camMutiert('return camFehler >= 3 && Date.now() - camFehlerSeit >= 1.5 * REFRESH_MS;', 'return camFehler >= 1;'), camStatusFehler],
    ['Rückfall ohne Zeitbedingung', camMutiert('return camFehler >= 3 && Date.now() - camFehlerSeit >= 1.5 * REFRESH_MS;', 'return camFehler >= 3;'), camRueckfall],
    ['Rückfall ohne Zeitbedingung (Grenze)', camMutiert('return camFehler >= 3 && Date.now() - camFehlerSeit >= 1.5 * REFRESH_MS;', 'return camFehler >= 3;'), camRueckfallGrenze],
    ['Rückfall erst nach 2 Takten', camMutiert('>= 1.5 * REFRESH_MS;', '>= 2 * REFRESH_MS;'), camRueckfallGrenze],
    ['Rückfall erst nach 20 Takten', camMutiert('>= 1.5 * REFRESH_MS;', '>= 20 * REFRESH_MS;'), camRueckfallGrenze],
    ['Rückfall schon nach 1 Takt', camMutiert('>= 1.5 * REFRESH_MS;', '>= 1 * REFRESH_MS;'), camRueckfallGrenze],
    ['loadedChange aus dem Status bei onload (K15)', camMutiert('        img.dataset.loadedChange = stand;\n',
      "        var e2 = camStatus[base];\n        img.dataset.loadedChange = (e2 && e2.lastChange) ? String(e2.lastChange) : '';\n"), camUnsichtbar],
    ['Status als Liste gilt als gültig (K18)', camMutiert("function camObjekt(d) { return !!d && typeof d === 'object' && !Array.isArray(d); }",
      "function camObjekt(d) { return !!d && typeof d === 'object'; }"), camListe],
    ['Startabruf ohne Laufnummer (N04)',camMutiert('        if (seq !== camSeq) { resolve(); return; }   // überholt\n', ''), camStartUeberholt],
    ['Sperre ohne 60-s-Grenze (N07)', camMutiert('if (img.p1Laeuft && now - img.p1Laeuft < 60000 && img.p1LaeuftStand === stand) return;',
      'if (img.p1Laeuft && img.p1LaeuftStand === stand) return;'), camHaengt],
    ['Wangen-Lachen ohne Sperre (N09)', camMutiert('      if (img.p1Laeuft && now - img.p1Laeuft < 60000) return;\n', ''), camLspvHaengt],
    ['Fehlerzähler wird nie zurückgesetzt', camMutiert('if (r.ok) { camStatus = r.d; camFehler = 0; camFehlerSeit = 0; }', 'if (r.ok) { camStatus = r.d; }'), camRueckfall],
    ['gescheiterter Erstabruf setzt «Letzter Refresh»', camMutiert('        if (r.ok && lastEl) lastEl.textContent = nowStr();\n      });\n    });',
      '        if (lastEl) lastEl.textContent = nowStr();\n      });\n    });'), camRueckfall],
    ['kein Nachfassen', camMutiert('if (!nachgefasst) {', 'if (false) {'), camLadefehler],
    ['onerror ohne Prüfung der Laufnummer', camMutiert('        if (img.p1Nr !== nr) return;\n        if (!nachgefasst)', '        if (!nachgefasst)'), camSperre],
    ['Sperre 60 s auch bei neuerem Stand', camMutiert(' && img.p1LaeuftStand === stand) return;', ') return;'), camSperre],
    ['Rückkehr lädt das Briefing nie', camMutiert('      if (Date.now() - ai.loadedAt > 600000) loadAi();\n', ''), camRueckkehr],
    ['ohne Laufnummer des Kamerastatus', camMutiert('        if (seq !== camSeq) return;        // überholt\n', ''), camUeberholt],
    ['stehende Statusdatei nicht erkannt', camMutiert(' && camLebt(now)) ? e.lastChange', ') ? e.lastChange'), camStehend],
    ['Grenze 30 min verschoben', camMutiert('now - neu <= CAM_LEBT_MIN * 60000', 'now - neu < CAM_LEBT_MIN * 60000'), camStehend],
    ['Wangen-Lachen lädt trotz Statusausfall', camMutiert('if ((r.ok || zeit) && lspvNeedsReload(img)) loadLspv(img);', 'if (lspvNeedsReload(img)) loadLspv(img);'), camLspv],
    ['Wangen-Lachen: Fehler ersetzt das angezeigte Bild', camMutiert("if (img.dataset.p1Bild === '1') {\n            img.dataset.loadError = '1';", "if (false) {\n            img.dataset.loadError = '1';"), camLspv],
    ['Wangen-Lachen: Bild verschwindet beim Nachladen', camMutiert("      img.p1Laeuft = now;\n      if (img.dataset.p1Bild !== '1') {", '      img.p1Laeuft = now;\n      if (true) {'), camLspv]
  ];
  for (const [label, code, check] of cases) {
    let caught = false;
    try { await check(code); } catch (err) { caught = true; }
    assert.ok(caught, 'Mutante nicht erkannt: ' + label);
  }
});
