// Tests für die Maule MX-7-235 HB-KCB im Schlepp (perf/aircraft/mx7.json, VERSION 11, Wunsch des Benutzers vom 06.12.2026).
// Grundlage ist allein das Supplement für Segelflugzeugschlepp (BAZL, 14.08.1989): Startstrecken mit Doppelsitzer (530 kg,
// Haupttabelle) und Einsitzer (303 kg, Zeile zur Information), nach Druckhöhe und Abweichung von ISA, Rollstrecke (GND RUN)
// und Abheben bis 15 m (AIRBORNE PHASE) getrennt; keine Landestrecke, keine Wind- und keine Nässekorrektur.
// Abschrift der Tabellen: tests/fixtures/mx7_supplement.json (aus der Abschrift des Planers, nicht aus mx7.json kopiert).
// Sollwerte der Rechenfälle H1–H7 und R1–R7 aus dem Plan, vor dem Eintragen unabhängig nachgerechnet (eigenes Skript
// nur aus der Abschrift, ohne perf.js). Nachtrag N1 (Entscheid des Benutzers zu F2): In der Kurzzeile der Maule färbt
// nur die Rollstrecke (charts.takeoff.teaserBasis «groundRoll»); die Karte bleibt unverändert.
// Aufruf im Repo-Root: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ui = require(path.join(ROOT, 'perf', 'perf-ui.js'));
const core = require(path.join(ROOT, 'perf', 'perf.js'));
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const { afmTables, afmGrids } = require('./helpers/afm.js');
const MX7 = readJson('perf/aircraft/mx7.json');
const C172D = readJson('perf/aircraft/c172d.json');
const P2010 = readJson('perf/aircraft/p2010.json');
const C152 = readJson('perf/aircraft/c152.json');
const P2008 = readJson('perf/aircraft/p2008.json');
const AF = readJson('perf/airfields/lszk.json');
const SUP = readJson('tests/fixtures/mx7_supplement.json');
const INDEX_RAW = readJson('perf/aircraft/index.json');
const LIST = ui.parseIndex(INDEX_RAW).list;
const clone = (o) => JSON.parse(JSON.stringify(o));
const OTHERS = { c172d: C172D, p2010: P2010, c152: C152, p2008: P2008 };

// 06.12.2026, 11:00 Uhr in Zürich
const NOW = Date.UTC(2026, 11, 6, 10, 0);
const MIN = 60000;
const ISA_COLS = ['ISA+0', 'ISA+10', 'ISA+20', 'ISA+30'];

/* ── Hilfen ────────────────────────────────────────────────── */

// Tabelle der Abschrift als [Höhenzeile][ISA-Spalte] für eine Spalte der Abschrift (0 GND RUN, 1 AIRBORNE, 2 V1r, 3 V2r)
function supGrid(kind, k) {
  return SUP.pressureAltitudeFt.map((_, i) => ISA_COLS.map((c) => SUP[kind].zellen[c][i][k]));
}
// Zellen wie in mx7.json: [Höhe][ISA] = [GND RUN, AIRBORNE PHASE]
function supCells(kind) {
  return SUP.pressureAltitudeFt.map((_, i) => ISA_COLS.map((c) => SUP[kind].zellen[c][i].slice(0, 2)));
}
function fingerprint(g) {
  let sum = 0, weighted = 0;
  g.forEach((row, i) => row.forEach((v, j) => { sum += v; weighted += v * (i * 4 + j + 1); }));
  return [Math.round(sum * 10) / 10, Math.round(weighted * 10) / 10];
}

function inputOf(t, q, dir, kt, wet, massKg) {
  const inp = { tempC: t, qnhHpa: q, windDirTrue: dir, windKt: kt, runwayWet: !!wet };
  if (massKg !== undefined) inp.massKg = massKg;
  return inp;
}
const afAt = (elevFt) => { const a = clone(AF); a.elevation.value = elevFt; return a; };

function wxPfa(over) {
  return Object.assign({
    src: 'pfa', srcLabel: 'MeteoSchweiz Pfäffikon ZH', time: NOW - 15 * MIN, ageMin: 15, stale: false,
    windKt: 8, windDir: 300, gustKt: null, tempC: 15, dewC: 4.1, humPct: 63, qnhHpa: 1013.25, qfeHpa: 956.4,
    rainMmH: 0, rain1hMm: 0
  }, over);
}
function fgzo(over) {
  return Object.assign({
    ok: true, fetched_at_utc: new Date(NOW - 14 * MIN).toISOString(), runway_condition: 'DRY', updated: '06.12.2026, 10:44'
  }, over);
}
// afmTag: false ausdrücklich, damit die Kurzzeile nicht von der Stellung TEASER_AFM_TAG abhängt
function parts(wx, over) {
  return ui.renderParts(Object.assign({
    dataState: 'ready', list: LIST, aircraft: MX7, airfield: AF, wx, fgzo: fgzo(), nowMs: NOW, detailsOpen: true, afmTag: false
  }, over));
}
const H1 = () => wxPfa();
// Sichtbarer Text: Tags weg, Entities auflösen, geschützte Leerzeichen und Leerraum zusammenfassen
function text(html) {
  return html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
}
const visible = (html) => html.replace(/<span class="perf-sr">[^<]*<\/span>/g, '');
const teaserText = (html) => text(visible(html)).replace(/ ,/g, ',');
function block(html, id) {
  const start = html.indexOf('<section class="perf-block" aria-label="Piste ' + id + '">');
  if (start < 0) return null;
  return html.slice(start, html.indexOf('</section>', start) + 10);
}
const calcOf = (html) => { const i = html.indexOf('<details class="perf-details"'); return i < 0 ? '' : html.slice(i, html.indexOf('</details>', i)); };
function assertClean(html, label) {
  ['undefined', 'NaN', 'null', '[object', 'Infinity'].forEach((w) => assert.ok(!html.includes(w), (label || '') + ': enthält ' + w));
}
const close = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-6, label + ': ' + a + ' statt ' + b);

/* ── 1. Abschrift ──────────────────────────────────────────── */

test('Maule Abschrift: Zellen von mx7.json gleich der Abschrift des Supplements (Doppelsitzer Haupttabelle, Einsitzer Variante)', () => {
  const t = MX7.charts.takeoff;
  assert.deepEqual(t.table.cells, supCells('doppelsitzer'));
  assert.equal(t.variants.length, 1);
  assert.equal(t.variants[0].id, 'einsitzer');
  assert.deepEqual(t.variants[0].table.cells, supCells('einsitzer'));
  assert.equal(SUP.doppelsitzer.segelflugzeugKg, 530);
  assert.equal(SUP.einsitzer.segelflugzeugKg, 303);
  assert.ok(t.labelDe.includes('Doppelsitzer') && t.labelDe.includes('530'), t.labelDe);
  assert.ok(t.variants[0].labelDe.includes('Einsitzer') && t.variants[0].labelDe.includes('303'));
});

test('Maule Abschrift: acht Fingerabdrücke (Summe; Summe mit Gewicht i·4 + j + 1) wie im Plan', () => {
  // i = Höhenzeile 0–3, j = ISA-Spalte 0–3
  assert.deepEqual([0, 1, 2, 3].map((k) => fingerprint(supGrid('einsitzer', k))),
    [[16039, 145966], [16558, 148083], [862.3, 7456.2], [1036.4, 8960.9]]);
  assert.deepEqual([0, 1, 2, 3].map((k) => fingerprint(supGrid('doppelsitzer', k))),
    [[21094, 191930], [17692, 158241], [876.8, 7581.9], [1053.9, 9112.6]]);
});

test('Maule Abschrift: streng steigend in Höhe und ISA-Spalte, Einsitzer überall kürzer, unsichere Ziffern wie gelesen', () => {
  ['einsitzer', 'doppelsitzer'].forEach((kind) => [0, 1, 2, 3].forEach((k) => {
    const g = supGrid(kind, k);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      if (i < 3) assert.ok(g[i + 1][j] > g[i][j], kind + ' ' + k + ' Höhe ' + i + '/' + j);
      if (j < 3) assert.ok(g[i][j + 1] > g[i][j], kind + ' ' + k + ' ISA ' + i + '/' + j);
    }
  }));
  [0, 1].forEach((k) => {
    const e = supGrid('einsitzer', k), d = supGrid('doppelsitzer', k);
    e.forEach((row, i) => row.forEach((v, j) => assert.ok(v < d[i][j], 'Einsitzer kürzer ' + k + ' ' + i + '/' + j)));
  });
  // Die markierten Zahlen stehen so in der Abschrift und in mx7.json (Einsitzer ISA+0 / 4000 ft halb abgeschnitten)
  assert.deepEqual(SUP.unsicher.map((u) => u.gelesen), [1008, 1050, 53.5, 64.3, 1173, 1213, 1253]);
  assert.deepEqual(MX7.charts.takeoff.variants[0].table.cells[2][0], [1008, 1050]);
  assert.deepEqual(MX7.charts.takeoff.table.cells[1][0][0], 1173);
  assert.deepEqual([MX7.charts.takeoff.table.cells[3][0][1], MX7.charts.takeoff.table.cells[3][2][1]], [1213, 1253]);
});

test('Maule Daten: Achsen, Einheit, Gewicht, Landung ohne Angabe, Liste und Prüfung des Kerns', () => {
  const axes = [
    { quantity: 'pressureAltitude', unit: 'ft', values: [0, 2000, 4000, 6000], read: 'linear', below: 'lowest', above: 'none' },
    { quantity: 'isaDeviation', unit: 'degC', values: [0, 10, 20, 30], read: 'linear', below: 'lowest', above: 'none' }
  ];
  const outputs = [{ id: 'groundRoll', unit: 'ft' }, { id: 'airbornePhase', unit: 'ft' }];
  [MX7.charts.takeoff.table, MX7.charts.takeoff.variants[0].table].forEach((t) => {
    assert.deepEqual(t.axes, axes);
    assert.deepEqual(t.outputs, outputs);
    assert.deepEqual(t.obstacle, { value: 50, unit: 'ft' });
  });
  assert.deepEqual(SUP.pressureAltitudeFt, axes[0].values);
  assert.deepEqual(SUP.isaPlusDegC, axes[1].values);
  assert.deepEqual([MX7.mass.kg, MX7.mass.lb, MX7.mass.role], [SUP.schleppflugzeugKg, SUP.schleppflugzeugLb, 'table']);
  assert.equal(MX7.charts.takeoff.lowerWeights, undefined);
  assert.equal(MX7.charts.takeoff.massRead, undefined);
  assert.deepEqual(MX7.charts.takeoff.corrections, [], 'keine Wind-, Belags- oder Nässekorrektur');
  assert.deepEqual(MX7.charts.takeoff.base, { surface: 'grass', surfaceCondition: 'dry' });
  assert.equal(MX7.charts.takeoff.teaserBasis, 'groundRoll');
  assert.deepEqual(Object.keys(MX7.charts.landing).sort(), ['noData', 'noteDe']);
  assert.equal(MX7.charts.landing.noData, true);
  assert.deepEqual(core.validateAircraft(MX7), { ok: true, errors: [] });
  // fünfter Eintrag der Auswahl, Standard bleibt die Cessna 172
  assert.equal(INDEX_RAW.default, 'c172d');
  assert.deepEqual(INDEX_RAW.aircraft[INDEX_RAW.aircraft.length - 1], { id: 'mx7', label: 'Maule MX-7-235', registrations: ['HB-KCB'], file: 'mx7.json' });
  assert.equal(MX7.id, 'mx7');
  assert.equal(MX7.label, 'Maule MX-7-235');
});

/* ── 2. Validierung (fail-closed) ──────────────────────────── */

// Jede Änderung muss bad-data ergeben; msg: Teil der erwarteten Fehlermeldung
function expectBad(name, base, mutate, msg) {
  const ac = clone(base);
  mutate(ac);
  const v = core.validateAircraft(ac);
  assert.equal(v.ok, false, name);
  if (msg) assert.ok(v.errors.some((e) => e.includes(msg)), name + ': ' + JSON.stringify(v.errors));
  const r = core.compute(ac, AF, inputOf(15, 1013.25, 300, 8, false));
  assert.equal(r.ok, false, name);
  assert.equal(r.error.code, 'bad-data', name);
}
// Starttabelle der Cessna 172 mit benannter Konfiguration und einer Variante (für Fälle neben lowerWeights)
const c172Variant = (ac) => ({ id: 'v', labelDe: 'Variante', shortDe: 'V', title: 't', ref: { figure: 'f' }, table: clone(ac.charts.takeoff.table) });

test('Maule Validierung: jede unzulässige Form der neuen Felder ergibt bad-data', () => {
  const T = (ac) => ac.charts.takeoff;
  expectBad('temperature und isaDeviation zusammen', MX7, (ac) => {
    T(ac).table.axes[0] = { quantity: 'temperature', unit: 'degC', values: [0, 10, 20, 30], read: 'linear', below: 'lowest', above: 'none' };
  }, 'temperature und isaDeviation zusammen');
  expectBad('overObstacle und airbornePhase zusammen', MX7, (ac) => {
    T(ac).table.outputs = [{ id: 'overObstacle', unit: 'ft' }, { id: 'airbornePhase', unit: 'ft' }];
  }, 'overObstacle und airbornePhase zusammen');
  expectBad('noData beim Start', MX7, (ac) => { ac.charts.takeoff = { noData: true, noteDe: 'x' }; }, 'charts.takeoff.noData nicht erlaubt');
  expectBad('noData false', MX7, (ac) => { ac.charts.landing.noData = false; }, 'charts.landing.noData nicht erlaubt');
  expectBad('noData ohne noteDe', MX7, (ac) => { delete ac.charts.landing.noteDe; }, 'charts.landing.noteDe fehlt');
  expectBad('noData mit weiterem Schlüssel', MX7, (ac) => { ac.charts.landing.table = clone(T(ac).table); }, 'neben noData nicht erlaubt');
  expectBad('variants bei der Landung', C172D, (ac) => {
    ac.charts.landing.labelDe = 'L'; ac.charts.landing.shortDe = 'L';
    ac.charts.landing.variants = [{ id: 'v', labelDe: 'V', shortDe: 'V', title: 't', ref: { figure: 'f' }, table: clone(ac.charts.landing.table) }];
  }, 'charts.landing.variants nur beim Start erlaubt');
  expectBad('variants zusammen mit lowerWeights', C172D, (ac) => {
    T(ac).labelDe = 'A'; T(ac).shortDe = 'A'; T(ac).variants = [c172Variant(ac)];
  }, 'zusammen mit lowerWeights nicht erlaubt');
  expectBad('fünf Varianten', MX7, (ac) => {
    const v = T(ac).variants[0];
    T(ac).variants = [0, 1, 2, 3, 4].map((i) => Object.assign(clone(v), { id: 'v' + i }));
  }, 'charts.takeoff.variants falsch');
  expectBad('leere Liste', MX7, (ac) => { T(ac).variants = []; }, 'charts.takeoff.variants falsch');
  expectBad('Variante ohne labelDe', MX7, (ac) => { delete T(ac).variants[0].labelDe; }, 'variants[0].labelDe oder shortDe fehlt');
  expectBad('Variante ohne ref.figure', MX7, (ac) => { T(ac).variants[0].ref = {}; }, 'variants[0].ref fehlt');
  expectBad('doppelte id', MX7, (ac) => { T(ac).variants.push(clone(T(ac).variants[0])); }, 'variants[1].id fehlt oder doppelt');
  expectBad('Variante mit anderen Achsen', MX7, (ac) => { T(ac).variants[0].table.axes[1].values = [0, 10, 20, 31]; },
    'Achsen oder Ausgaben anders als in der Haupttabelle');
  expectBad('Haupttabelle ohne labelDe bei Varianten', MX7, (ac) => { delete T(ac).labelDe; }, 'charts.takeoff.labelDe oder shortDe fehlt');
  expectBad('mass.role unbekannt', MX7, (ac) => { ac.mass.role = 'x'; }, 'mass.role unbekannt');
  expectBad('role table ohne noteDe', MX7, (ac) => { delete ac.mass.noteDe; }, 'mass.labelDe oder noteDe fehlt');
  expectBad('role table mit lowerWeights', MX7, (ac) => {
    delete T(ac).variants;
    T(ac).lowerWeights = [{ mass: { kg: 800, lb: 1764 }, title: 't', ref: { figure: 'f' }, table: clone(T(ac).table) }];
  }, 'lowerWeights und massRead nicht erlaubt');
  // Nachtrag N1: teaserBasis nur «groundRoll» und nur beim Start
  expectBad('teaserBasis unbekannt', MX7, (ac) => { T(ac).teaserBasis = 'x'; }, 'charts.takeoff.teaserBasis nicht erlaubt');
  expectBad('teaserBasis leer', MX7, (ac) => { T(ac).teaserBasis = ''; }, 'charts.takeoff.teaserBasis nicht erlaubt');
  expectBad('teaserBasis bei der Landung ohne Daten', MX7, (ac) => { ac.charts.landing.teaserBasis = 'groundRoll'; }, 'neben noData nicht erlaubt');
  expectBad('teaserBasis bei der Landung mit Tabelle', C172D, (ac) => { ac.charts.landing.teaserBasis = 'groundRoll'; }, 'charts.landing.teaserBasis nicht erlaubt');
});

test('Maule Validierung (VERSION 12): Anzeigetexte der Datei sind Texte bzw. Listen von Texten; bei role «table» ist cardWarnDe Pflicht', () => {
  // alle fünf ausgelieferten Dateien gültig
  [MX7, C172D, P2010, C152, P2008].forEach((ac) => assert.deepEqual(core.validateAircraft(ac), { ok: true, errors: [] }, ac.id));
  // gültig: benannte Startkonfiguration auch ohne Varianten (Text)
  const named = clone(C172D);
  named.charts.takeoff.labelDe = 'mit Variante';
  named.charts.takeoff.shortDe = 'Variante';
  assert.equal(core.validateAircraft(named).ok, true);
  expectBad('cardWarnDe als Liste', MX7, (ac) => { ac.cardWarnDe = [ac.cardWarnDe]; }, 'cardWarnDe kein Text');
  expectBad('cardWarnDe leer', MX7, (ac) => { ac.cardWarnDe = '  '; }, 'cardWarnDe kein Text');
  expectBad('cardWarnDe als Zahl bei der Cessna', C172D, (ac) => { ac.cardWarnDe = 5; }, 'cardWarnDe kein Text');
  expectBad('cardNotesDe als Text', MX7, (ac) => { ac.cardNotesDe = 'x'; }, 'cardNotesDe keine Liste von Texten');
  expectBad('cardNotesDe leer', MX7, (ac) => { ac.cardNotesDe = []; }, 'cardNotesDe keine Liste von Texten');
  expectBad('cardNotesDe mit leerem Text', C172D, (ac) => { ac.cardNotesDe = ['a', '']; }, 'cardNotesDe keine Liste von Texten');
  expectBad('detailNotesDe mit Zahl', MX7, (ac) => { ac.detailNotesDe = [5]; }, 'detailNotesDe keine Liste von Texten');
  expectBad('detailNotesDe als Text bei der Cessna', C172D, (ac) => { ac.detailNotesDe = 'x'; }, 'detailNotesDe keine Liste von Texten');
  expectBad('mass.labelDe als Zahl ohne role', C172D, (ac) => { ac.mass.labelDe = 5; }, 'mass.labelDe kein Text');
  expectBad('mass.labelDe nur Leerzeichen', MX7, (ac) => { ac.mass.labelDe = '   '; }, 'mass.labelDe kein Text');
  expectBad('mass.noteDe leer ohne role', C172D, (ac) => { ac.mass.noteDe = ''; }, 'mass.noteDe kein Text');
  expectBad('mass.noteDe nur Leerzeichen', MX7, (ac) => { ac.mass.noteDe = ' '; }, 'mass.noteDe kein Text');
  expectBad('Maule ohne cardWarnDe', MX7, (ac) => { delete ac.cardWarnDe; }, 'mass.role «table»: cardWarnDe fehlt');
  expectBad('cardWarnDE statt cardWarnDe', MX7, (ac) => { ac.cardWarnDE = ac.cardWarnDe; delete ac.cardWarnDe; }, 'mass.role «table»: cardWarnDe fehlt');
  expectBad('takeoff.labelDe als Zahl ohne Varianten', C172D, (ac) => { ac.charts.takeoff.labelDe = 5; }, 'charts.takeoff.labelDe kein Text');
  expectBad('takeoff.shortDe leer ohne Varianten', C172D, (ac) => { ac.charts.takeoff.shortDe = ''; }, 'charts.takeoff.shortDe kein Text');
  expectBad('landing.labelDe als Zahl', C172D, (ac) => { ac.charts.landing.labelDe = 7; }, 'charts.landing.labelDe kein Text');
  expectBad('landing.noteDe nur Leerzeichen', MX7, (ac) => { ac.charts.landing.noteDe = '   '; }, 'charts.landing.noteDe kein Text');
  // ohne diese Felder bleibt die Cessna gültig (keine Sperre unbekannter Schlüssel)
  const extra = clone(C172D);
  extra.unbekannt = 5;
  assert.equal(core.validateAircraft(extra).ok, true);
});

test('Maule Validierung: «über 15 m ≥ Rollstrecke» gilt weiter für Tabellen mit overObstacle, nicht für airbornePhase', () => {
  // Bei der Maule ist AIRBORNE PHASE oft kürzer als GND RUN (925 < 1010): gültig, weil über 15 m die Summe ist
  assert.ok(MX7.charts.takeoff.table.cells[0][0][1] < MX7.charts.takeoff.table.cells[0][0][0]);
  expectBad('Cessna: über 15 m kürzer als Rollstrecke', C172D, (ac) => {
    const c = ac.charts.takeoff.table.cells[0][0];
    c[1] = c[0] - 1;
  }, 'Strecke über Hindernis kürzer als Rollstrecke');
  // gültige Grenzfälle: Haupttabelle mit labelDe ohne Varianten, vier Varianten
  const four = clone(MX7);
  four.charts.takeoff.variants = [0, 1, 2, 3].map((i) => Object.assign(clone(MX7.charts.takeoff.variants[0]), { id: 'v' + i }));
  assert.equal(core.validateAircraft(four).ok, true);
  const one = clone(MX7);
  delete one.charts.takeoff.variants;
  assert.equal(core.validateAircraft(one).ok, true);
});

/* ── 3. Rechnung ───────────────────────────────────────────── */

// Sollwerte: je Piste [GND ft, AIRBORNE ft, Summe ft, Rollstrecke m, über 15 m m, exceeds Rollstrecke, exceeds über 15 m]
// für Doppelsitzer (d) und Einsitzer (e). kt: Gegenwind der Piste (0 ohne Wind).
const CASES = {
  H1: { inp: inputOf(15, 1013.25, 300, 8), pa: 1759, isa: 11.51718, dev: 3.5, rw: {
    30: { kt: 7, d: [1172.51155, 1022.706025, 2195.217575, 358, 670, false, true], e: [890.9267, 957.729025, 1848.655725, 272, 564, false, false] } } },
  H2: { inp: inputOf(28, 1008, null, 0), pa: 1903, isa: 11.23206, dev: 16.8, rw: {
    12: { kt: 0, d: [1253.5504, 1061.95296, 2315.50336, 383, 706, false, true], e: [953.15192, 993.88396, 1947.03588, 291, 594, false, true] },
    30: { kt: 0, d: [1253.5504, 1061.95296, 2315.50336, 383, 706, false, true], e: [953.15192, 993.88396, 1947.03588, 291, 594, false, false] } } },
  H3: { inp: inputOf(2, 1030, 120, 5, true), pa: 1305, isa: 12.4161, dev: -10.4, wet: true, rw: {
    12: { kt: 4, d: [1116.3575, 990.9025, 2107.26, 341, 643, false, true], e: [847.91, 927.9875, 1775.8975, 259, 542, false, true] } } },
  H4: { inp: inputOf(21.04, 1004.5, null, 0), pa: 1999, isa: 11.04198, dev: 10, rw: {
    12: { kt: 0, d: [1226.9215, 1050.951, 2277.8725, 374, 695, false, true], e: [932.94, 983.954, 1916.894, 285, 585, false, true] },
    30: { kt: 0, d: [1226.9215, 1050.951, 2277.8725, 374, 695, false, true], e: [932.94, 983.954, 1916.894, 285, 585, false, false] } } },
  H6: { inp: inputOf(10, 990, 304, 10), pa: 2400, isa: 10.248, dev: -0.2, rw: {
    30: { kt: 10, d: [1203.4, 1045.2, 2248.6, 367, 686, false, true], e: [914.4, 978.8, 1893.2, 279, 578, false, false] } } },
  H7: { inp: inputOf(14.93, 1013.25, 300, 8), pa: 1759, isa: 11.51718, dev: 3.5, rw: {
    30: { kt: 7, d: [1172.51155, 1022.706025, 2195.217575, 358, 670, false, true], e: [890.9267, 957.729025, 1848.655725, 272, 564, false, false] } } },
  R1: { inp: inputOf(41.5, 1013.25, 300, 8), pa: 1759, isa: 11.51718, dev: 30, rw: {
    30: { kt: 7, d: [1305.2865, 1084.673, 2389.9595, 398, 729, false, true], e: [992.504, 1015.396, 2007.9, 303, 613, false, false] } } },
  R3: { inp: inputOf(10, 1085, 304, 5), pa: -146, isa: 15.28908, dev: -5.2, rw: {
    30: { kt: 5, d: [1010, 925, 1935, 308, 590, false, false], e: [767, 866, 1633, 234, 498, false, false] } } },
  R4: { inp: inputOf(5, 1013.25, null, 0), af: afAt(6000), pa: 6000, isa: 3.12, dev: 1.9, rw: {
    12: { kt: 0, d: [1477.55, 1216.8, 2694.35, 451, 822, false, true], e: [1123.46, 1138.61, 2262.07, 343, 690, false, true] },
    30: { kt: 0, d: [1477.55, 1216.8, 2694.35, 451, 822, false, true], e: [1123.46, 1138.61, 2262.07, 343, 690, false, true] } } }
};

function checkPhase(p, exp, kt, wet, label) {
  assert.equal(p.ok, true, label);
  close(p.lookup.values.groundRoll, exp[0], label + ' GND');
  close(p.lookup.values.airbornePhase, exp[1], label + ' AIRBORNE');
  close(p.lookup.values.overObstacle, exp[2], label + ' Summe');
  close(p.final.overObstacle, exp[2], label + ' Summe ohne Zuschlag');
  assert.deepEqual(p.m, { groundRoll: exp[3], overObstacle: exp[4] }, label + ' m');
  assert.deepEqual(p.exceeds, { groundRoll: exp[5], overObstacle: exp[6] }, label + ' exceeds');
  assert.equal(p.wind.applied, false, label + ' Wind nie angerechnet');
  assert.equal(p.wind.noRule, kt > 0, label + ' noRule');
  assert.equal(p.wetFactorMissing, !!wet, label + ' Nässe');
  assert.deepEqual(p.factors, [], label + ' Faktoren');
  assert.equal(p.surface, null, label + ' Belag');
}

test('Maule Rechnung: H1–H4, H6, H7, R1, R3, R4 – Druckhöhe, ISA, Abweichung, ft-Werte, Meter, exceeds, Wind, Nässe, Landung', () => {
  Object.keys(CASES).forEach((name) => {
    const c = CASES[name];
    const r = core.compute(MX7, c.af || AF, c.inp);
    assert.equal(r.ok, true, name + ' ' + JSON.stringify(r.error));
    assert.equal(r.pressureAltitudeTableFt, c.pa, name + ' Druckhöhe');
    close(r.isa.tempC, c.isa, name + ' ISA');
    assert.equal(r.isa.deviationC, c.dev, name + ' Abweichung');
    const computed = r.runways.filter((rw) => rw.computed).map((rw) => rw.id);
    assert.deepEqual(computed, Object.keys(c.rw), name + ' Pisten');
    Object.keys(c.rw).forEach((id) => {
      const rw = r.runways.find((x) => x.id === id), e = c.rw[id];
      assert.equal(rw.wind.kt, e.kt, name + ' ' + id + ' Gegenwind');
      checkPhase(rw.takeoff, e.d, e.kt, c.wet, name + ' ' + id + ' Doppelsitzer');
      assert.equal(rw.takeoffVariants.length, 1);
      assert.equal(rw.takeoffVariants[0].id, 'einsitzer');
      checkPhase(rw.takeoffVariants[0].takeoff, e.e, e.kt, c.wet, name + ' ' + id + ' Einsitzer');
      assert.equal(rw.landing.ok, false, name + ' Landung');
      assert.equal(rw.landing.reason, 'no-data', name + ' Landung');
      assert.equal(rw.landing.availableM, AF.runways.find((x) => x.id === id).landingAvailable.value);
    });
  });
});

test('Maule Rechnung: H7 rundet die Abweichung auf (3,41 → 3,5), nicht kaufmännisch; H3 und H6 kälter als ISA in Spalte ISA+0', () => {
  const r7 = core.compute(MX7, AF, CASES.H7.inp);
  assert.ok(14.93 - r7.isa.tempC < 3.45, 'gerundet wäre 3,4');
  assert.equal(r7.isa.deviationC, 3.5);
  [CASES.H3, CASES.H6, CASES.R3].forEach((c) => {
    const r = core.compute(MX7, c.af || AF, c.inp);
    const lk = r.runways.find((x) => x.computed).takeoff.lookup;
    assert.ok(r.isa.deviationC < 0);
    assert.deepEqual(lk.axes.map((a) => a.quantity), ['pressureAltitude', 'isaDeviation']);
    assert.equal(lk.axes[1].input, r.isa.deviationC);
  });
});

test('Maule Rechnung: über ISA+30 (H5 42 °C, R2 41,6 °C) und über 6000 ft (R5) kein Wert; Rand ISA+30 gilt noch (R1)', () => {
  let r = core.compute(MX7, AF, inputOf(42, 1013.25, 300, 8));
  assert.equal(r.ok, false);
  assert.deepEqual(r.error, { code: 'above-range', above: [{ quantity: 'isaDeviation', unit: 'degC', value: 30.5, max: 30 }] });
  assert.deepEqual(r.isa, { tempC: r.isa.tempC, deviationC: 30.5 });
  r = core.compute(MX7, AF, inputOf(41.6, 1013.25, 300, 8));
  assert.equal(r.error.code, 'above-range');
  assert.equal(r.error.above[0].value, 30.1);
  r = core.compute(MX7, afAt(6001), inputOf(5, 1013.25, null, 0));
  assert.equal(r.error.code, 'above-range');
  assert.deepEqual(r.error.above.map((a) => [a.quantity, a.value, a.max]), [['pressureAltitude', 6001, 6000]]);
  assert.equal(core.compute(MX7, AF, CASES.R1.inp).ok, true);
});

test('Maule Rechnung: Gewicht über 880 kg above-mass, darunter die Tabelle für 880 kg (R6); über 40 kt Gegenwind kein Wert (R7)', () => {
  assert.deepEqual(core.compute(MX7, AF, inputOf(15, 1013.25, 300, 8, false, 881)).error, { code: 'above-mass', massKg: 881, maxKg: 880 });
  const base = core.compute(MX7, AF, CASES.H1.inp), light = core.compute(MX7, AF, inputOf(15, 1013.25, 300, 8, false, 700));
  assert.deepEqual(light.runways, base.runways);
  const r = core.compute(MX7, AF, inputOf(15, 1013.25, 304, 45));
  const rw = r.runways.find((x) => x.id === '30');
  assert.deepEqual([rw.takeoff.ok, rw.takeoff.reason, rw.takeoffVariants[0].takeoff.ok, rw.takeoffVariants[0].takeoff.reason],
    [false, 'headwind-limit', false, 'headwind-limit']);
  assert.equal(rw.landing.reason, 'no-data');
});

test('Maule Rechnung: res.isa und takeoffVariants nur bei der Maule, nicht bei den vier bestehenden Mustern', () => {
  Object.keys(OTHERS).forEach((id) => {
    const r = core.compute(OTHERS[id], AF, inputOf(15, 1013.25, 300, 8));
    assert.equal(r.ok, true, id);
    assert.equal('isa' in r, false, id);
    r.runways.forEach((rw) => assert.equal('takeoffVariants' in rw, false, id + ' ' + rw.id));
    const e = core.compute(OTHERS[id], AF, inputOf(70, 1013.25, 300, 8));
    assert.equal('isa' in e, false, id + ' Fehler');
  });
});

/* ── 4. Anzeige ────────────────────────────────────────────── */

test('Maule Kurzzeile H1 (Nachtrag N1): drei Elemente, nur die Rollstrecke, grün, ohne «über 15 m» und ohne Landung', () => {
  const p = parts(H1());
  assert.equal(p.teaser, '<span class="perf-t-head">Maule MX-7-235 · Piste&nbsp;30</span>' +
    '<span class="perf-t-cfg">mit Doppelsitzer im Schlepp (530 kg)</span>' +
    '<span class="perf-t-row">Rollstrecke: <span class="perf-nw">Start <b>358&nbsp;m</b></span></span>');
  assert.equal(teaserText(p.teaser), 'Maule MX-7-235 · Piste 30 mit Doppelsitzer im Schlepp (530 kg) Rollstrecke: Start 358 m');
  ['perf-amber', 'perf-red', 'über 15', 'Landung', '670'].forEach((w) => assert.ok(!p.teaser.includes(w), w));
  // Karte trotz grüner Kurzzeile: über 15 m im Pistenblock amber, Feststellung darunter
  const b = block(p.body, '30');
  assert.ok(b.includes('<td><span class="perf-amber">670&nbsp;m</span></td>'), b);
  assert.ok(b.includes('<div class="perf-finding perf-amber">Start mit Doppelsitzer im Schlepp (530 kg): Strecke über 15 m länger als die verfügbare Länge.</div>'), b);
});

test('Maule Kurzzeile: R3 grün, H2 windstill (beide Pisten), H5 Fehlerzeile, Rollstrecke zu lang rot', () => {
  let t = parts(wxPfa({ tempC: 10, qnhHpa: 1085, windDir: 304, windKt: 5 })).teaser;
  assert.equal(teaserText(t), 'Maule MX-7-235 · Piste 30 mit Doppelsitzer im Schlepp (530 kg) Rollstrecke: Start 308 m');
  assert.ok(!t.includes('perf-amber') && !t.includes('perf-red'));
  t = parts(wxPfa({ tempC: 28, qnhHpa: 1008, windDir: null, windKt: 0 })).teaser;
  assert.equal(teaserText(t), 'Maule MX-7-235 · windstill mit Doppelsitzer im Schlepp (530 kg) Rollstrecke: Start 383 m');
  assert.ok(!t.includes('perf-amber') && !t.includes('über 15'), t);
  t = parts(wxPfa({ tempC: 42 })).teaser;
  assert.equal(t, '<span class="perf-t-head">Start- und Landestrecke · Maule MX-7-235</span><span class="perf-t-state">' + ui.TEASER.aboveRange + '</span>');
  // Testplatz: verfügbare Startstrecke 300 m auf Piste 30, Eingaben H1 (Rollstrecke 358 m) → rot wie bei allen Mustern
  const short = clone(AF);
  short.runways.find((r) => r.id === '30').takeoffAvailable.value = 300;
  t = parts(H1(), { airfield: short }).teaser;
  assert.ok(t.includes('<span class="perf-nw">Start <b class="perf-red">358&nbsp;m</b><span class="perf-sr"> ' + ui.TEASER.srRed + '</span></span>'), t);
  assert.ok(!t.includes('perf-amber') && !t.includes('über 15'), t);
});

test('Maule Kurzzeile Gegenprobe: dieselbe Datei ohne teaserBasis zeigt amber mit «über 15 m» (allgemeine Regel unverändert)', () => {
  const ac = clone(MX7);
  delete ac.charts.takeoff.teaserBasis;
  assert.equal(core.validateAircraft(ac).ok, true);
  const t = parts(H1(), { aircraft: ac }).teaser;
  assert.equal(teaserText(t), 'Maule MX-7-235 · Piste 30 mit Doppelsitzer im Schlepp (530 kg) Rollstrecke: Start 358 m, über 15 m 670 m');
  assert.ok(t.includes('<b class="perf-amber">358&nbsp;m</b>') && t.includes('<b class="perf-amber">670&nbsp;m</b>'), t);
  // die Karte ist mit und ohne das Feld gleich
  assert.equal(parts(H1(), { aircraft: ac }).body, parts(H1()).body);
});

test('Maule Karte H1: Gewichtssatz statt Feld, Kopf, gelber Kasten, Pistenblock mit drei Zeilen, Notizen, Pflichthinweis', () => {
  const p = parts(H1());
  assertClean(p.mass + p.body + p.teaser, 'H1');
  assert.ok(!p.mass.includes('<input'), 'kein Gewichtsfeld');
  assert.ok(p.mass.includes('<div class="perf-mass-one">' + MX7.mass.noteDe + '</div>'), p.mass);
  assert.ok(p.body.startsWith('<div class="perf-head">Start im Flugzeugschlepp, Schleppflugzeug 880&nbsp;kg (1\'940&nbsp;lb) · 3-Blatt-Propeller McCauley B3D32C414</div>'), p.body.slice(0, 300));
  const warn = '<div class="perf-cond perf-warn" role="note">' + MX7.cardWarnDe + '</div>';
  assert.ok(p.body.includes(warn) && p.body.indexOf(warn) < p.body.indexOf('<div class="perf-grid">'), 'gelber Kasten vor den Pistenblöcken');
  const b = block(p.body, '30');
  assert.ok(b.includes('<span class="perf-wind">Gegenwind 7&nbsp;kt, nicht angerechnet</span>'), b);
  assert.ok(b.includes('<tbody><tr><th scope="row" class="perf-th-cfg">Start<span class="perf-th-sub">Doppelsitzer 530 kg</span></th>' +
    '<td>358&nbsp;m</td><td><span class="perf-amber">670&nbsp;m</span></td><td>625&nbsp;m</td></tr>' +
    '<tr><th scope="row" class="perf-th-cfg">Start<span class="perf-th-sub">Einsitzer 303 kg</span></th>' +
    '<td>272&nbsp;m</td><td>564&nbsp;m</td><td>625&nbsp;m</td></tr>' +
    '<tr><th scope="row">Landung</th><td class="perf-na" colspan="3">keine Angabe im AFM</td></tr></tbody>'), b);
  assert.ok(!p.body.includes('laut AFM nicht möglich'), 'kein «Start mit … kg laut AFM nicht möglich»');
  assert.equal(block(p.body, '12'), null, 'nur die Gegenwindpiste');
  // VERSION 12 (Befund 3 des Prüfers): die Landung ohne Angabe im AFM ergibt keine Feststellung, auch keinen «Rechenfehler»
  const findings = (h) => h.match(/<div class="perf-finding [^"]*">[^<]*<\/div>/g) || [];
  assert.ok(!p.body.includes('Rechenfehler'), 'kein Rechenfehler');
  assert.deepEqual(findings(b), ['<div class="perf-finding perf-amber">Start mit Doppelsitzer im Schlepp (530\u00a0kg): Strecke über 15 m länger als die verfügbare Länge.</div>']);
  const calm = parts(wxPfa({ tempC: 28, qnhHpa: 1008, windDir: null, windKt: 0 })).body;
  assert.ok(!calm.includes('Rechenfehler'));
  assert.deepEqual([findings(block(calm, '12')).length, findings(block(calm, '30')).length], [2, 1]);
  assert.ok(findings(block(calm, '12'))[1].includes('Start mit Einsitzer im Schlepp (303\u00a0kg): Strecke über 15 m länger'), findings(block(calm, '12'))[1]);
  assert.ok(p.body.includes('<div class="perf-hint">' + MX7.cardNotesDe.join(' ') + '</div>'));
  assert.ok(p.body.endsWith('<div class="perf-foot">' + ui.TEXT.advice + '</div>'));
});

test('Maule Rechenweg H1: Eingaben mit ISA, Ausschnitt mit Abheben bis 15 m, Wertzeile, Windzeile, Landung, Lesehilfe, Weitere Angaben', () => {
  const calc = calcOf(parts(H1()).body);
  const s = text(calc);
  assert.ok(s.includes("Eingaben: Gewicht 880 kg (einziges Gewicht der Tabellen) · Druckhöhe 1'759 ft (QNH 1013,3 hPa, Platzhöhe 1'759 ft) · Temperatur 15,0 °C = ISA+3,5 °C · Piste trocken gerechnet"), s);
  assert.ok(s.includes('Start mit Doppelsitzer im Schlepp (530 kg) · Schlepp-Supplement, Ziffer 3.1'), s);
  assert.ok(s.includes('Start mit Einsitzer im Schlepp (303 kg) · Schlepp-Supplement, Ziffer 3.1'), s);
  assert.ok(s.indexOf('mit Doppelsitzer') < s.indexOf('mit Einsitzer') && s.indexOf('mit Einsitzer') < s.indexOf('Landung Das Flughandbuch'), s);
  assert.equal(s.split('AFM-Tabelle in ft: oben Rollstrecke (Ground Run), unten Abheben bis 15 m (Airborne Phase), blau die Eingabe oder der abgelesene Wert').length - 1, 2, s);
  // Ausschnitt: unten AIRBORNE PHASE wie gedruckt (925, 953, 1026, 1051), nicht die Summe
  assert.deepEqual(afmGrids(calc), [
    " ‖ ISA+0 °C | [ISA+3,5 °C] | ISA+10 °C ‖ 0 ft: 1'010/925 | ~ | 1'070/953 ‖ [1'759 ft]: ~ | *≈1'172,51/≈1'022,71* | ~ ‖ 2'000 ft: 1'173/1'026 | ~ | 1'227/1'051",
    " ‖ ISA+0 °C | [ISA+3,5 °C] | ISA+10 °C ‖ 0 ft: 767/866 | ~ | 813/892 ‖ [1'759 ft]: ~ | *890,9267/≈957,73* | ~ ‖ 2'000 ft: 891/961 | ~ | 933/984"
  ]);
  assert.ok(s.includes("interpoliert für 1'759 ft / ISA+3,5 °C; über 15 m = Rollstrecke + ≈1'022,71 ft ≈1'172,51 ft ≈2'195,22 ft"), s);
  assert.equal(s.split('Gegenwind 7 kt: nicht angerechnet (das AFM nennt keine Windkorrektur)').length - 1, 2, s);
  assert.ok(s.includes('in Meter (× 0,3048) 357,39 m 669,11 m aufgerundet 358 m 670 m'), s);
  assert.ok(s.includes('in Meter (× 0,3048) 271,56 m 563,48 m aufgerundet 272 m 564 m'), s);
  assert.ok(s.includes('Landung Das Flughandbuch und seine Supplemente enthalten keine Landestrecken.'), s);
  assert.ok(s.includes('Druckhöhe und Abweichung von ISA linear interpoliert. Unter dem kleinsten Tabellenwert gilt dieser, über dem grössten gibt es keinen Wert. ' +
    'ISA: 15 °C minus 1,98 °C je 1000 ft Druckhöhe. Rundung zur längeren Strecke: Druckhöhe auf ganze ft aufgerundet, Abweichung von ISA auf 0,1 °C aufgerundet, ' +
    'Ergebnis aufgerundet. Gegenwind nicht angerechnet: Das AFM nennt keine Windkorrektur. AFM-Tabellen für Gras, ohne Belagszuschlag. ' +
    'Nicht berücksichtigt: Pistenneigung. Kein eigener Sicherheitszuschlag.'), s);
  assert.ok(s.endsWith('Weitere Angaben: ' + text(MX7.detailNotesDe.join(' '))), s.slice(-600));
  assert.ok(!s.includes('V1r') && !s.includes('ktas'), 'keine Geschwindigkeiten');
});

test('Maule H3 nass: Zustandskasten nur zum Start, Rechenweg mit Nässezeile und nur Spalte ISA+0', () => {
  const p = parts(wxPfa({ tempC: 2, qnhHpa: 1030, windDir: 120, windKt: 5 }), { fgzo: fgzo({ runway_condition: 'WET' }) });
  assertClean(p.body, 'H3');
  const box = /<div class="perf-cond perf-warn" role="note"><div>(.*?)<\/div><\/div>/.exec(p.body);
  assert.ok(box, p.body.slice(0, 1500));
  assert.ok(box[1].includes('Start: Das AFM nennt für nasses Gras keinen Wert; die Strecke kann deutlich länger sein.'), box[1]);
  assert.ok(!box[1].includes('Landung'), box[1]);
  const b = block(p.body, '12');
  assert.ok(text(b).includes('Start Doppelsitzer 530 kg 341 m 643 m 520 m Start Einsitzer 303 kg 259 m 542 m 520 m Landung keine Angabe im AFM'), text(b));
  const calc = calcOf(p.body);
  assert.equal(calc.split('<tr><td class="perf-steps-note" colspan="3">' + ui.TEXT.calcNoWet + '</td></tr>').length - 1, 2);
  afmTables(calc).forEach((g) => assert.deepEqual(g.cols.map((c) => [c.label, c.blue]), [['ISA+0 °C', true]]));
  assert.ok(text(calc).includes('Temperatur 2,0 °C = ISA−10,4 °C'), text(calc));
});

test('Maule H5 und R7: Fehlertext über ISA+30 wörtlich; über 40 kt Striche und bestehender Text', () => {
  let p = parts(wxPfa({ tempC: 42 }));
  assert.ok(p.body.includes('Temperatur 42,0&nbsp;°C (ISA+30,5&nbsp;°C) liegt über dem Tabellenbereich des AFM (bis ISA+30&nbsp;°C) – kein Wert.'), p.body);
  assert.ok(!p.body.includes('perf-block'));
  p = parts(wxPfa({ windDir: 304, windKt: 45 }));
  const b = block(p.body, '30');
  assertClean(b, 'R7');
  assert.equal((b.match(/<td>–<\/td>/g) || []).length, 4, b);
  assert.ok(b.includes('<td class="perf-na" colspan="3">keine Angabe im AFM</td>'));
  assert.equal(b.split('Gegenwind 45&nbsp;kt: ausserhalb des Bereichs, in dem die Windkorrektur des AFM sinnvoll ist. Kein Wert.').length - 1, 1, b);
  assert.equal(teaserText(p.teaser), 'Maule MX-7-235 · Piste 30 mit Doppelsitzer im Schlepp (530 kg) Rollstrecke: Start kein Wert');
});

test('Maule Anzeige: sauber in allen Fällen, Texte aus den Daten escaped, Lesehilfe der vier bestehenden Muster unverändert', () => {
  [H1(), wxPfa({ tempC: 28, qnhHpa: 1008, windDir: null, windKt: 0 }), wxPfa({ tempC: -25, qnhHpa: 1040 }), wxPfa({ windDir: 34, windKt: 6 }),
    wxPfa({ windDir: null, windKt: 2.5 }), wxPfa({ rain1hMm: 0.4 })].forEach((wx, i) => {
    const p = parts(wx);
    assertClean(p.sel + p.mass + p.body + p.teaser, 'Fall ' + i);
  });
  const evil = clone(MX7);
  evil.cardWarnDe = 'Achtung <b>fett</b>';
  evil.cardNotesDe = ['<i>x</i>'];
  evil.detailNotesDe = ['<script>y</script>'];
  evil.charts.takeoff.labelDe = 'mit <u>Doppel</u>';
  evil.charts.takeoff.variants[0].shortDe = '<s>E</s>';
  evil.mass.noteDe = '<img src=x>';
  const p = parts(H1(), { aircraft: evil });
  const all = p.mass + p.body + p.teaser;
  ['<b>fett', '<i>x', '<script>', '<u>', '<s>E', '<img'].forEach((w) => assert.ok(!all.includes(w), w));
  assert.ok(p.body.includes('Achtung &lt;b&gt;fett&lt;/b&gt;') && p.teaser.includes('mit &lt;u&gt;Doppel&lt;/u&gt;'));
  // VERSION 12 (Befund 4 des Prüfers): jeder Anzeigetext der Datei mit <b>, an jeder Stelle, an der er erscheint, escaped.
  // Windstill (H2): Auf Piste 12 hat auch der Einsitzer eine Feststellung, so erscheint variants[].labelDe im Pistenblock.
  const B = { 'cardWarnDe': 'W', 'cardNotesDe.0': 'N', 'detailNotesDe.0': 'D', 'mass.labelDe': 'ML', 'mass.noteDe': 'MN',
    'charts.takeoff.labelDe': 'TL', 'charts.takeoff.shortDe': 'TS', 'charts.takeoff.variants.0.labelDe': 'VL',
    'charts.takeoff.variants.0.shortDe': 'VS', 'charts.landing.noteDe': 'LN' };
  const bold = clone(MX7);
  Object.keys(B).forEach((k) => {
    const keys = k.split('.'), last = keys.pop();
    keys.reduce((o, x) => o[x], bold)[last] = 'x <b>' + B[k] + '</b> y';
  });
  assert.equal(core.validateAircraft(bold).ok, true);
  const q = parts(wxPfa({ tempC: 28, qnhHpa: 1008, windDir: null, windKt: 0 }), { aircraft: bold });
  const out = q.mass + q.body + q.teaser;
  // die Seite selbst setzt Zahlen in <b>; roh darf keiner der Datentexte erscheinen
  Object.keys(B).forEach((k) => assert.ok(!out.includes('<b>' + B[k] + '</b>'), 'roh: ' + k));
  const esc = (k) => 'x &lt;b&gt;' + B[k] + '&lt;/b&gt; y';
  Object.keys(B).forEach((k) => assert.ok(out.includes(esc(k)), k));
  // an den einzelnen Stellen: Kopf (mass.labelDe), Gewichtssatz (mass.noteDe), Pistenblock und Rechenweg (Varianten-labelDe),
  // Landung im Rechenweg (landing.noteDe)
  assert.ok(q.body.startsWith('<div class="perf-head">' + esc('mass.labelDe') + ' 880&nbsp;kg'), q.body.slice(0, 200));
  assert.ok(q.mass.includes('<div class="perf-mass-one">' + esc('mass.noteDe') + '</div>'));
  assert.ok(block(q.body, '12').includes('<div class="perf-finding perf-amber">Start ' + esc('charts.takeoff.variants.0.labelDe') + ': Strecke über 15 m'), block(q.body, '12'));
  const qc = calcOf(q.body);
  assert.ok(qc.includes('<th colspan="3" scope="rowgroup">Start ' + esc('charts.takeoff.variants.0.labelDe') + ' <span class="perf-steps-src">'), qc);
  assert.ok(qc.includes('<tr><td class="perf-steps-note" colspan="3">' + esc('charts.landing.noteDe') + '</td></tr>'), qc);
  assert.ok(qc.includes(esc('detailNotesDe.0')) && q.body.includes('<div class="perf-hint">' + esc('cardNotesDe.0') + ' ' + MX7.cardNotesDe[1]));
  Object.keys(OTHERS).forEach((id) => {
    const h = calcOf(parts(H1(), { aircraft: OTHERS[id] }).body);
    assert.ok(h.includes(ui.TEXT.calcRound), id);
    assert.ok(!h.includes('ISA:') && !h.includes('Weitere Angaben'), id);
  });
});

/* ── 5. Ablauf im Browser (nachgebautes window/document wie tests/perf-ui.test.js) ── */

function fakeEl(env, id) {
  return {
    id, html: '', style: {}, listeners: {}, children: [], details: null, select: null, input: null, err: null, open: false,
    get innerHTML() { return this.children.length ? this.children.map((c) => c.innerHTML).join('') : this.html; },
    set innerHTML(v) {
      this.html = String(v);
      this.details = this.html.includes('<details class="perf-details"') ? { open: this.html.includes('<details class="perf-details" open>') } : null;
      const s = /<select id="perf-ac"[^>]*>(.*?)<\/select>/.exec(this.html);
      this.select = null;
      if (s) {
        const opts = [...s[1].matchAll(/<option value="([^"]*)"( selected)?>/g)];
        const pick = opts.find((o) => o[2]) || opts[0];
        this.select = { id: 'perf-ac', value: pick ? pick[1] : '' };
      }
      this.input = /<input id="perf-mass-in"[^>]*>/.test(this.html) ? fakeInput(env) : null;
      this.err = this.html.includes('<div class="perf-mass-err" id="perf-mass-err" role="alert"></div>') ? { textContent: '' } : null;
    },
    querySelector(q) {
      if (q === 'details.perf-details') return this.details;
      if (q === 'select') return this.select;
      if (q === 'input') return this.input;
      if (q === '.perf-mass-err') return this.err;
      return null;
    },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    appendChild(c) { this.children.push(c); if (c.id) env.nodes[c.id] = c; return c; },
    getAttribute: (n) => (n === 'data-airfield' ? 'lszk' : null)
  };
}
function fakeInput(env) {
  let value = '';
  return {
    id: 'perf-mass-in', attrs: {}, selectionStart: 0, selectionEnd: 0,
    get value() { return value; },
    set value(v) { value = String(v); },
    setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; },
    setAttribute(n, v) { this.attrs[n] = String(v); },
    getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; },
    env
  };
}
function fakeBrowser(opts) {
  opts = opts || {};
  const env = {
    clock: NOW, fetchUrls: [], nodes: {}, store: Object.assign({}, opts.store),
    files: {
      'perf/aircraft/index.json': INDEX_RAW, 'perf/airfields/lszk.json': AF, 'perf/aircraft/c172d.json': C172D,
      'perf/aircraft/p2010.json': P2010, 'perf/aircraft/c152.json': C152, 'perf/aircraft/p2008.json': P2008,
      'perf/aircraft/mx7.json': MX7, 'data/fgzo_status.json': fgzo()
    }
  };
  const card = fakeEl(env, 'perf-card'), content = fakeEl(env, 'perf-content');
  const box = fakeEl(env, 'perf-box'), teaser = fakeEl(env, 'perf-teaser-text');
  box.style.display = 'none';
  [card, content, box, teaser].forEach((el) => { env.nodes[el.id] = el; });
  const styles = [];
  const doc = {
    readyState: 'interactive', hidden: false, activeElement: null,
    head: { appendChild: (el) => { styles.push(el); } },
    getElementById: (id) => (id === 'perf-style' ? styles.find((s) => s.id === 'perf-style') || null : env.nodes[id] || null),
    createElement: (tag) => (tag === 'style' ? { tagName: 'STYLE', id: '', textContent: '' } : fakeEl(env, '')),
    addEventListener: () => {}
  };
  const win = {
    document: doc, LSZK_WX: opts.initialWx,
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(env.store, k) ? env.store[k] : null),
      setItem: (k, v) => { env.store[k] = String(v); },
      removeItem: (k) => { delete env.store[k]; }
    },
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    setInterval: () => 1, setTimeout: () => 1,
    fetch: (url) => {
      env.fetchUrls.push(url);
      const data = env.files[url.split('?')[0]];
      if (data === undefined) return Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(new Error('404')) });
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(clone(data)) });
    }
  };
  Object.assign(env, { win, doc, card, content, box, teaser });
  Object.defineProperty(env, 'sel', { get: () => env.nodes['perf-sel'] || null });
  Object.defineProperty(env, 'mass', { get: () => env.nodes['perf-mass'] || null });
  return env;
}
async function settle() { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); }
function choose(env, id) {
  const s = env.sel.querySelector('select');
  s.value = id;
  env.sel.listeners.change({ target: s });
}
const shown = (env) => text(env.content.innerHTML);

test('Maule boot: Wechsel Cessna 172 → Maule → Cessna 172; Gewichtsfeld nur bei der Cessna; gespeicherte Wahl mx7 gilt beim nächsten Start', async (t) => {
  t.mock.method(Date, 'now', () => NOW);
  const env = fakeBrowser();
  ui.boot(env.win);
  await settle();
  env.win.LszkPerf.update(H1());
  await settle();
  assert.equal((env.content.innerHTML.match(/<option /g) || []).length, 5);
  assert.ok(env.content.innerHTML.includes('<option value="mx7">Maule MX-7-235</option>'));
  assert.ok(env.mass.querySelector('input'), 'Cessna mit Gewichtsfeld');
  assert.equal(env.mass.querySelector('input').value, '1157');
  choose(env, 'mx7');
  await settle();
  assert.equal(env.store['lszk-perf-aircraft'], 'mx7');
  assert.ok(env.fetchUrls.some((u) => u.startsWith('perf/aircraft/mx7.json?t=')));
  assert.equal(env.mass.querySelector('input'), null, 'Maule ohne Gewichtsfeld');
  assert.ok(env.mass.innerHTML.includes('<span class="perf-nw">HB-KCB</span>') && env.mass.innerHTML.includes(MX7.mass.noteDe));
  let s = shown(env);
  assert.ok(s.includes('Start Doppelsitzer 530 kg 358 m 670 m 625 m') && s.includes('Landung keine Angabe im AFM'), s);
  assert.equal(teaserText(env.teaser.innerHTML.replace(/<span class="perf-t-tag">[^<]*<\/span>/g, '')),
    'Maule MX-7-235 · Piste 30 mit Doppelsitzer im Schlepp (530 kg) Rollstrecke: Start 358 m');
  // nächster Seitenaufruf mit der gespeicherten Wahl
  const next = fakeBrowser({ store: { 'lszk-perf-aircraft': 'mx7' }, initialWx: H1() });
  ui.boot(next.win);
  await settle();
  assert.ok(next.content.innerHTML.includes('<option value="mx7" selected>Maule MX-7-235</option>'));
  assert.ok(shown(next).includes('Start Einsitzer 303 kg 272 m 564 m 625 m'), shown(next));
  // zurück zur Cessna 172: wieder ein Feld mit dem Höchstgewicht
  choose(env, 'c172d');
  await settle();
  assert.equal(env.store['lszk-perf-aircraft'], 'c172d');
  assert.ok(env.mass.querySelector('input'), 'Cessna wieder mit Gewichtsfeld');
  assert.equal(env.mass.querySelector('input').value, '1157');
  s = shown(env);
  assert.ok(!s.includes('Doppelsitzer') && s.includes("Maximales Abfluggewicht 1'157 kg"), s);
});
