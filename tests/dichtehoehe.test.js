// Tests für den Rechenweg der Dichtehöhe (index.html). Wunsch vom 28.12.2026: In der Kachel "Dichtehöhe" öffnet ein
// Knopf "?" ein Fenster, das Schritt für Schritt zeigt, wie die Zahl aus den aktuellen Messwerten entsteht.
// Kachel und Fenster nutzen dieselbe Rechnung (daRechnung). Seit Version 2 (28.12.2026 abends) rechnet sie exakt nach
// ICAO-Standardatmosphäre für trockene Luft, die Druckhöhe ist dieselbe wie im Streckenrechner (perf/perf.js). Die
// frühere Faustformel steht im Fenster nur noch zum Vergleich.
// Der Test schneidet den Block aus index.html (wie hoehen-ft.test.js) und stellt für Fenster und Kachel ein kleines DOM.
// Aufruf im Repo-Root: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
function cut(from, to) {
  const a = SRC.indexOf(from);
  if (a < 0 || SRC.indexOf(from, a + 1) >= 0) throw new Error('Anker in index.html fehlt oder ist nicht eindeutig: ' + from);
  const b = SRC.indexOf(to, a);
  if (b < 0) throw new Error('Endanker in index.html fehlt: ' + to);
  return SRC.slice(a, b);
}
const TSD = cut('    function aiThousands(n) {', '    // DABS-Höhenband aus dem PDF');
const perf = require(path.join(__dirname, '..', 'perf', 'perf.js'));
const json = (...p) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'perf', ...p), 'utf8'));
const REIN = cut('    /* ── Dichtehöhe: Rechnung und Hilfe-Fenster', '    // Fenster zur Dichtehöhe: daStand setzt renderAll');
const FENSTER = cut('    // Fenster zur Dichtehöhe: daStand setzt renderAll', '    function renderAll(');
const KACHEL = cut('      // Dichtehöhe (Stationsdaten Temp + QNH)', '      // Wolkenbasis-Schätzung');
const QNHGANZ = cut('      var qnhGanz = ', '      var qnhVal = ');   // ganze hPa wie in der Kachel QNH
const MESSWERTE = cut('    var PFA_MAX_AGE_MIN ', '\n') + '\n' + cut('    var SPECK_MAX_AGE_MIN ', '\n') + '\n' +
  cut('    // Zahl aus einer CSV-Zelle', '    // Feste Schnittstelle für weitere Module') + cut('    function findValue(', '    /* ── Dichtehöhe: Rechnung');
const ZEITEN = cut('    function aiHM(d)', '\n') + '\n' + cut('    function aiDM(d)', '\n') + '\n';
const VERDRAHTUNG = cut('    // Rechenweg Dichtehöhe: Fenster schliessen per Hintergrund', '    renderAiButton();\n    loadAi();');

// Die reinen Funktionen brauchen ausser aiThousands nichts von der Seite
const P = new Function(TSD + REIN + '\nreturn { daRechnung: daRechnung, daFaust: daFaust, daFarbe: daFarbe, daZahl: daZahl, daHilfeHtml: daHilfeHtml,' +
  ' aiThousands: aiThousands, elev: DA_ELEV_FT };')();
const GRUEN = '#10b981', GELB = '#f59e0b', ROT = '#ef4444';
const text = (h) => h.replace(/<sup>/g, '^').replace(/<\/sup>/g, '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/ +/g, ' ').trim();   // <sup>x</sup> wird ^x
const stand = (tempC, qnh, extra) => Object.assign(P.daRechnung(P.elev, tempC, qnh),
  { speck: false, qnhGanz: Math.floor(qnh), zeitTemp: '14:20&nbsp;Uhr', zeitQnh: '14:30&nbsp;Uhr' }, extra);
// Unabhängige Referenz aus den ICAO-Grundgrössen: Dichte aus p / (R × T), nicht aus den gerundeten Exponenten der Seite
function referenz(elev, tempC, qnh) {
  const g = 9.80665, R = 287.05287, L = 0.0065, T0 = 288.15, RHO0 = 1.225, n = g / (R * L), ftVoll = T0 / L / 0.3048;
  const pa = Math.ceil(elev + ftVoll * (1 - Math.pow(qnh / 1013.25, 1 / n)) - 1e-9);
  const p = 1013.25 * Math.pow((T0 - L * pa * 0.3048) / T0, n);
  const rho = p * 100 / (R * (tempC + 273.15));
  return { pa, p, sigma: rho / RHO0, da: ftVoll * (1 - Math.pow(rho / RHO0, 1 / (n - 1))) };
}

/* ── Rechnung ── */
test('daRechnung: unabhängig gerechnete Sollwerte (Platz 1759 ft)', () => {
  assert.equal(P.elev, 1759);
  [ // tempC, QNH, Druckhöhe, Luftdruck, Dichteverhältnis, Dichtehöhe, Farbe
    [9, 1023.1, 1492, 959.80, 0.96739, 1129, GRUEN],
    [9, 1023.0, 1494, 959.73, 0.96732, 1131, GRUEN],
    [3.4, 1021.3, 1540, 958.12, 0.98525, 507, GRUEN],              // Wintertag
    [33, 1008, 1903, 945.48, 0.87826, 4369, GELB],                 // Sommertag
    [38, 1000, 2123, 937.89, 0.85720, 5171, ROT],                  // sehr heiss und tiefer Druck
    [-12, 1040, 1037, 975.85, 1.06266, -2092, GRUEN]               // sehr kalt und hoher Druck: negative Dichtehöhe
  ].forEach(([t, q, pa, p, sigma, da, farbe]) => {
    const r = P.daRechnung(1759, t, q), was = t + ' °C, ' + q + ' hPa';
    assert.deepEqual(Object.keys(r), ['elevFt', 'tempC', 'qnh', 'pressAlt', 'druck', 'sigma', 'densAlt']);
    assert.deepEqual([r.elevFt, r.tempC, r.qnh, r.pressAlt, r.druck.toFixed(2), r.sigma.toFixed(5), r.densAlt],
      [1759, t, q, pa, p.toFixed(2), sigma.toFixed(5), da], was);
    assert.equal(P.daFarbe(r.densAlt), farbe, was);
  });
});

test('daRechnung: bei ISA-Temperatur in der Druckhöhe ist die Dichtehöhe gleich der Druckhöhe', () => {
  const null0 = P.daRechnung(0, 15, 1013.25);
  assert.ok(null0.pressAlt === 0 && null0.densAlt === 0, 'Meereshöhe');
  for (let q = 9600; q <= 10500; q += 7) {
    const pa = P.daRechnung(1759, 0, q / 10).pressAlt;
    assert.equal(P.daRechnung(1759, 15 - 0.0065 * 0.3048 * pa, q / 10).densAlt, pa, 'QNH ' + q / 10);
  }
});

const raster = (f) => { let n = 0; for (let t = -200; t <= 380; t += 5) for (let q = 9850; q <= 10400; q += 5) { f(t / 10, q / 10); n++; } return n; };
test('daRechnung: Raster gegen die unabhängige Referenz (Dichte aus p / (R × T), Standarddichte 1,225 kg/m³)', () => {
  const n = raster((t, q) => {
    const r = P.daRechnung(1759, t, q), x = referenz(1759, t, q), was = t + ' °C, ' + q + ' hPa: ';
    if (r.pressAlt !== x.pa) assert.fail(was + 'Druckhöhe ' + r.pressAlt + ' statt ' + x.pa);
    if (Math.abs(r.druck - x.p) > 1e-4 || Math.abs(r.sigma - x.sigma) > 1e-6) assert.fail(was + 'Luftdruck oder Dichte');
    if (Math.abs(r.densAlt - x.da) > 0.51) assert.fail(was + r.densAlt + ' statt ' + x.da);
  });
  assert.equal(n, 117 * 111);
});

test('Druckhöhe der Kachel = Druckhöhe des Streckenrechners (perf/perf.js), gleiche Platzhöhe', () => {
  const af = json('airfields', 'lszk.json'), ac = json('aircraft', 'c172d.json');
  assert.equal(af.elevation.value, P.elev);
  for (let q = 90000; q <= 110000; q += 1) {                       // ganzer zulässiger Bereich in Schritten von 0,01 hPa
    const soll = Math.ceil(perf.pressureAltitudeFt(P.elev, q / 100) - perf.EPS), ist = P.daRechnung(P.elev, 9, q / 100).pressAlt;
    if (ist !== soll) assert.fail('QNH ' + q / 100 + ': ' + ist + ' statt ' + soll);
  }
  [985, 1000.4, 1013.2, 1013.25, 1023, 1023.1, 1040].forEach((q) => {   // und das Feld im Ergebnis der ganzen Rechnung
    const res = perf.compute(ac, af, { tempC: 9, qnhHpa: q, windDirTrue: 200, windKt: 3, runwayWet: false });
    assert.equal(res.pressureAltitudeTableFt, P.daRechnung(P.elev, 9, q).pressAlt, 'QNH ' + q);
  });
});

test('Umstellung von der Faustformel auf die exakte Rechnung: Grösse der Änderung begrenzt', () => {
  // Bis 28.12.2026 rechnete die Kachel mit 28 ft je hPa und 118,8 ft je °C. Diese Zahlen gelten nur um die Standard-
  // atmosphäre auf Meereshöhe: je weiter Temperatur und Druck davon weg sind, desto grösser der Fehler. Die Änderung ist
  // gewollt (gleich wie der Streckenrechner), darf aber nicht aus dem Rahmen fallen. Grösster Wert 277 ft bei −20 °C und 1016 hPa.
  let max = 0, wo = null;
  raster((t, q) => {
    const pa = 1759 + (1013.25 - q) * 28, frueher = Math.round(pa + 118.8 * (t - (15 - (pa / 1000 * 2))));
    const d = frueher - P.daRechnung(1759, t, q).densAlt;
    if (Math.abs(d) > Math.abs(max)) { max = d; wo = [t, q]; }
  });
  assert.deepEqual([max, wo], [277, [-20, 1016]]);
});

test('daFaust: Handrechnung mit 1013, 28 ft je hPa, 2 °C je 1000 ft und 120 ft je °C', () => {
  const f = P.daFaust(1759, 9, 1023);
  assert.deepEqual([f.pressAlt, f.isaTemp, f.densAlt], [1479, 12.04, 1114]);   // 12,042 vor der Weiterrechnung gerundet
  assert.deepEqual(P.daFaust(0, 15, 1013), { pressAlt: 0, isaTemp: 15, densAlt: 0 });
});

test('daFarbe: grün bis 3000 ft, gelb darüber, rot über 5000 ft', () => {
  assert.deepEqual([-500, 3000, 3001, 5000, 5001].map(P.daFarbe), [GRUEN, GRUEN, GELB, GELB, ROT]);
});

test('daZahl: Apostroph, Dezimalkomma, echtes Minus, nie "−0"', () => {
  assert.deepEqual([[1533.6, 0], [-1958, 0], [-12, 0], [0, 0], [-0.4, 0]].map((x) => P.daZahl(x[0], x[1])), ["1'534", "−1'958", '−12', '0', '0']);
  assert.deepEqual([[1021.3, 1], [-8.5328, 1], [15, 1], [-0.04, 1], [-0.06, 1], [0.9673906, 5]].map((x) => P.daZahl(x[0], x[1])), ['1021,3', '−8,5', '15,0', '0,0', '−0,1', '0,96739']);
});

/* ── Inhalt des Fensters ── */
test('daHilfeHtml: Ausgangswerte und vier Schritte mit eingesetzten Zahlen, Ergebnis wie in der Kachel', () => {
  const s = stand(9, 1023.1), h = P.daHilfeHtml(s), t = text(h);
  ["Platzhöhe 1'759 ft", 'QNH MeteoSchweiz Pfäffikon ZH, 14:30 Uhr, in der Kachel auf ganze hPa abgerundet 1023,1 hPa',
   'Temperatur MeteoSchweiz Pfäffikon ZH, 14:20 Uhr 9,0 °C',
   "1. Druckhöhe Druckhöhe = Platzhöhe + 145'442 ft × (1 − (QNH / 1013,25 hPa)^0,190263)",
   "1'759 + 145'442 × (1 − (1023,1 / 1013,25)^0,190263) = 1'492 ft Aufgerundet wie im Streckenrechner",
   "2. Luftdruck in der Druckhöhe Luftdruck = 1013,25 hPa × (1 − Druckhöhe / 145'442 ft)^5,25588",
   "1013,25 × (1 − 1'492 / 145'442)^5,25588 = 959,80 hPa Nach Standardatmosphäre. Das ist der Luftdruck am Platz (QFE).",
   '3. Dichteverhältnis Dichteverhältnis = (Luftdruck in der Druckhöhe / 1013,25 hPa) × (288,15 K / (Temperatur + 273,15))',
   '(959,80 / 1013,25) × (288,15 / (9,0 + 273,15)) = 0,96739 Luftdichte am Platz im Verhältnis zur Standarddichte auf Meereshöhe',
   "4. Dichtehöhe Dichtehöhe = 145'442 ft × (1 − Dichteverhältnis^0,234969)",
   "145'442 × (1 − 0,96739^0,234969) = 1'129 ft Grün bis 3'000 ft, gelb über 3'000 ft, rot über 5'000 ft"
  ].forEach((x) => assert.ok(t.includes(x), 'fehlt: ' + x + '\n' + t));
  assert.ok(h.includes('<b style="color:' + GRUEN + ';">' + P.aiThousands(s.densAlt) + '&nbsp;ft</b>'), h);
  assert.ok(!t.includes('Speck') && !t.includes('Messung'), t);
});

test('daHilfeHtml: Nachrechnen aus den angezeigten Zahlen trifft jeden Schritt, die Dichtehöhe auf ±1 ft', () => {
  const zahl = (x) => { const v = parseFloat(x.replace('−', '-').replace(/'/g, '').replace(',', '.')); assert.ok(isFinite(v), x); return v; };
  const N = "(−?[0-9',]+)";
  let max = 0;
  raster((tempC, qnh) => {
    const t = text(P.daHilfeHtml(stand(tempC, qnh)));
    const lies = (re) => { const m = new RegExp(re.replace(/N/g, N)).exec(t); assert.ok(m, re + '\n' + t); return m.slice(1).map(zahl); };
    const [elev, k1, q, q0, e1, pa] = lies("N \\+ N × \\(1 − \\(N / N\\)\\^N\\) = N ft");
    const [p0, paIn, k2, e2, p] = lies("N × \\(1 − N / N\\)\\^N = N hPa");
    const [pIn, p1, t0, tIn, null0, sigma] = lies("\\(N / N\\) × \\(N / \\(N \\+ N\\)\\) = N ");
    const [k3, sIn, e3, da] = lies(" N × \\(1 − N\\^N\\) = N ft");
    assert.deepEqual([paIn, pIn, sIn, tIn, q], [pa, p, sigma, tempC, qnh], 'Zwischenwerte unverändert übernommen');
    assert.equal(Math.ceil(elev + k1 * (1 - Math.pow(q / q0, e1))), pa, tempC + ' °C, ' + qnh + ' hPa: Druckhöhe');
    assert.ok(Math.abs(p0 * Math.pow(1 - paIn / k2, e2) - p) < 0.0051, 'Luftdruck');
    assert.ok(Math.abs(pIn / p1 * t0 / (tIn + null0) - sigma) < 0.000012, 'Dichteverhältnis');
    max = Math.max(max, Math.abs(Math.round(k3 * (1 - Math.pow(sIn, e3))) - da));
  });
  assert.ok(max <= 1, 'Dichtehöhe: ' + max + ' ft Unterschied');
});

test('daHilfeHtml: Ergebnis in der Ampelfarbe der Kachel, nur dort eine Farbe', () => {
  [[9, 1023.1, GRUEN, "1'129"], [33, 1008, GELB, "4'369"], [38, 1000, ROT, "5'171"]].forEach(([t, q, farbe, zahl]) => {
    const h = P.daHilfeHtml(stand(t, q));
    assert.ok(h.includes('<b style="color:' + farbe + ';">' + zahl + '&nbsp;ft</b>'), h);
    assert.equal(h.split('style="color:').length, 2, 'nur das Ergebnis ist gefärbt');
  });
});

test('daHilfeHtml: Faustformel zum Vergleich mit den Werten der Kacheln, Differenz mit Richtung', () => {
  const faust = (s) => { const t = text(P.daHilfeHtml(s)); return t.slice(t.indexOf('Faustformel zum Vergleich')); };
  const t = faust(stand(9, 1023.1));
  ['Druckhöhe ≈ Platzhöhe + (1013 − QNH) × 28 ft', "1'759 + (1013 − 1023) × 28 ≈ 1'479 ft",
   "ISA-Temperatur ≈ 15 °C − 2 °C × Druckhöhe / 1'000 ft", "15 − 2 × 1'479 / 1'000 ≈ 12,04 °C",
   'Dichtehöhe ≈ Druckhöhe + 120 ft × (Temperatur − ISA-Temperatur)', "1'479 + 120 × (9,0 − 12,04) ≈ 1'114 ft",
   'wie sie auch manche Online-Rechner zeigen',
   'Das sind 15 ft unter dem exakten Wert. Der Unterschied kommt vom QNH in ganzen hPa und von den gerundeten Faustzahlen (1013 hPa, 28 ft je hPa, 120 ft je °C). Die Kachel zeigt immer den exakten Wert.'
  ].forEach((x) => assert.ok(t.includes(x), 'fehlt: ' + x + '\n' + t));
  assert.ok(faust(stand(33, 1008)).includes("≈ 4'515 ft Das sind 146 ft über dem exakten Wert."), faust(stand(33, 1008)));
  assert.ok(faust(stand(15, 1013.25, { elevFt: 0, pressAlt: 0, densAlt: 0 })).includes('≈ 0 ft Das ist hier gleich viel wie der exakte Wert. Die Kachel zeigt immer den exakten Wert.'));
  assert.ok(faust(stand(9, 1018.6, { speck: true, qnhGanz: 1019 })).includes('Der Unterschied kommt vom Luftdruck in ganzen hPa und von'), 'Speck: nicht QNH');
});

test('daHilfeHtml: Faustformel geht beim Nachrechnen der angezeigten Zahlen immer exakt auf, auch für Speck', () => {
  const zahl = (x) => { const v = parseFloat(x.replace('−', '-').replace(/'/g, '').replace(',', '.')); assert.ok(isFinite(v), x); return v; };
  [false, true].forEach((speck) => raster((tempC, qnh) => {
    const ganz = speck ? Math.round(qnh) : Math.floor(qnh), was = tempC + ' °C, ' + qnh + ' hPa, Speck ' + speck;
    const t = text(P.daHilfeHtml(stand(tempC, qnh, { speck, qnhGanz: ganz }))), N = "(−?[0-9',]+)";
    const lies = (re) => { const m = new RegExp(re.replace(/N/g, N)).exec(t); assert.ok(m, re + '\n' + t); return m.slice(1).map(zahl); };
    const [elev, q0, q, f1, pa] = lies('N \\+ \\(N − N\\) × N ≈ N ft');
    const [t0, f2, paIsa, tsd, isa] = lies('N − N × \\(?N\\)? / N ≈ N °C');
    const [paDa, f3, temp, isaDa, da] = lies('N \\+ N × \\(N − \\(?N\\)?\\) ≈ N ft');
    assert.deepEqual([elev, q, paIsa, paDa, isaDa, temp], [1759, ganz, pa, pa, isa, tempC], was);
    const cent = (x) => Math.round(x * 100) / 100;                 // Gleitkommareste weg, die Zahlen haben höchstens 2 Stellen
    if (elev + (q0 - q) * f1 !== pa) assert.fail(was + ': Druckhöhe');
    if (cent(t0 - f2 * paIsa / tsd) !== isa) assert.fail(was + ': ISA');
    if (Math.round(cent(paDa + f3 * (temp - isaDa))) !== da) assert.fail(was + ': Dichtehöhe ' + da);
    const d = da - P.daRechnung(1759, tempC, qnh).densAlt;
    const soll = d === 0 ? 'Das ist hier gleich viel wie der exakte Wert.' : 'Das sind ' + P.aiThousands(Math.abs(d)) + ' ft ' + (d < 0 ? 'unter' : 'über') + ' dem exakten Wert.';
    if (!t.includes(soll)) assert.fail(was + ': Differenz, erwartet ' + soll);
  }));
});

test('daHilfeHtml: negative Temperatur und negative Dichtehöhe mit echtem Minus, Einheiten hängen an der Zahl', () => {
  const h = P.daHilfeHtml(stand(-12, 1040)), t = text(h);
  ['Temperatur MeteoSchweiz Pfäffikon ZH, 14:20 Uhr −12,0 °C', '(288,15 / (−12,0 + 273,15)) = 1,06266', "145'442 × (1 − 1,06266^0,234969) = −2'092 ft",
   "1'003 + 120 × (−12,0 − 12,99) ≈ −1'996 ft", 'Das sind 96 ft über dem exakten Wert.'].forEach((x) => assert.ok(t.includes(x), 'fehlt: ' + x + '\n' + t));
  assert.ok(!/-\d/.test(t), 'Bindestrich statt Minus: ' + t);
  assert.ok(!/\d (?:ft|hPa|°C|K|Uhr)\b/.test(h.replace(/<[^>]*>/g, '')) && !/\d °C/.test(h), 'normales Leerzeichen vor der Einheit: ' + h);
});

test('daHilfeHtml: Ersatzstation Speck nennt den Luftdruck wie die Kachel, ohne Uhrzeit bleibt die Herkunft', () => {
  const t = text(P.daHilfeHtml(stand(3.4, 1018.6, { speck: true, qnhGanz: 1019 })));
  ['Luftdruck (Speck) Station Speck, 14:30 Uhr, kein amtliches QNH und meist etwas tiefer, in der Kachel auf ganze hPa gerundet. Die Dichtehöhe ist damit nur ein grober Richtwert. 1018,6 hPa',
   'Temperatur Station Speck, 14:20 Uhr 3,4 °C',
   '(Luftdruck (Speck) / 1013,25 hPa)', '(1013 − Luftdruck (Speck)) × 28 ft', '(1013 − 1019) × 28'].forEach((x) => assert.ok(t.includes(x), 'fehlt: ' + x + '\n' + t));
  assert.ok(!t.includes('MeteoSchweiz') && !t.includes('abgerundet'), t);
  assert.ok(text(P.daHilfeHtml(stand(3.4, 1021.3, { zeitTemp: '', zeitQnh: '' }))).includes('Pfäffikon ZH, in der Kachel auf ganze hPa abgerundet 1021,3 hPa Temperatur MeteoSchweiz Pfäffikon ZH 3,4 °C'));
});

test('daHilfeHtml: ohne Messwerte ein Hinweis und keine Zahlen; Elemente ausgeglichen', () => {
  assert.equal(text(P.daHilfeHtml(null)), 'Keine aktuellen Messwerte');
  [null, stand(3.4, 1021.3), stand(-12, 1040, { speck: true })].forEach((s) => {
    const h = P.daHilfeHtml(s);
    ['div', 'span', 'b', 'sup'].forEach((x) => assert.equal((h.match(new RegExp('<' + x + '[ >]', 'g')) || []).length, h.split('</' + x + '>').length - 1, x + ': ' + h));
    assert.ok(!/undefined|NaN|null/.test(h), h);
  });
});

/* ── Kachel und Fenster mit kleinem DOM ── */
function seite() {
  const els = {}, tasten = [], andere = { offen: false };          // andere: ein weiteres Fenster (Ampel, KI, Kamera) ist offen
  function el(id) {
    const cls = new Set(), lst = [];
    return { id, innerHTML: '', scrollTop: 0, fokus: [], style: {}, lst,
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) },
      addEventListener: (ev, f) => { assert.equal(ev, 'click'); lst.push(f); }, focus(o) { this.fokus.push(o); },
      querySelector: (sel) => els[id + ' ' + sel] || null };
  }
  ['da-modal', 'da-modal-content', 'da-modal-close', 'da-modal-close2', 'da-modal .brf-modal-backdrop', 'da-modal .brf-modal-body']
    .forEach((id) => { els[id] = el(id); });
  const document = { body: el('body'), getElementById: (id) => els[id] || null,
    querySelector: (sel) => { assert.equal(sel, '.brf-modal.open, .lightbox.open'); return andere.offen ? {} : els['da-modal'].classList.contains('open') ? els['da-modal'] : null; },
    addEventListener: (ev, f) => { assert.equal(ev, 'keydown'); tasten.push(f); } };
  const window = {};
  const t = new Function('document', 'window', TSD + ZEITEN + MESSWERTE + REIN + FENSTER +
    '    function kachel(w) {\n      var temp = w.tempC, altim = w.qnh, pfa = w.quelle === \'pfa\', speck = w.quelle === \'speck\';\n' + QNHGANZ + KACHEL + '      return daHtml;\n    }\n' + VERDRAHTUNG +
    '\nreturn { kachel: kachel, daModalOpen: daModalOpen, renderDaModal: renderDaModal, smnRows: smnRows, pfaWx: pfaWx, speckWx: speckWx };')(document, window);
  const zeichne = (w) => {                                         // wie wxZeigen: Kachel neu, dann das offene Fenster
    const h = t.kachel(w);
    if (h.includes(' id="da-hilfe"')) els['da-hilfe'] = el('da-hilfe'); else delete els['da-hilfe'];
    if (t.daModalOpen()) t.renderDaModal();
    return h;
  };
  return { els, document, window, zeichne, andere, t, offen: t.daModalOpen, taste: (key) => tasten.forEach((f) => f({ key })) };
}
const wx = (o) => Object.assign({ quelle: 'pfa', tempC: 3.4, qnh: 1021.3, zeit: new Date('2026-12-28T13:30:00Z'),
  zeitTemp: new Date('2026-12-28T13:30:00Z'), zeitQnh: new Date('2026-12-28T13:30:00Z') }, o);

test('Kachel: Zahl in Ampelfarbe, Knopf "?" neben der Beschriftung, ohne Messwerte weder Kachel noch Knopf', () => {
  const s = seite();
  assert.equal(s.zeichne(wx()), '<div class="wx-stat"><div class="wx-stat-label da-label">Dichtehöhe' +
    '<button type="button" class="da-hilfe" id="da-hilfe" onclick="openDaModal()" aria-label="Rechenweg Dichtehöhe anzeigen" aria-haspopup="dialog" title="Rechenweg anzeigen">?</button></div>' +
    '<div class="wx-stat-value" style="color:' + GRUEN + '; white-space: nowrap;">507&nbsp;ft</div></div>');
  assert.ok(s.zeichne(wx({ tempC: 33, qnh: 1008 })).includes('style="color:' + GELB + '; white-space: nowrap;">4\'369&nbsp;ft</div></div>'));
  assert.ok(s.zeichne(wx({ tempC: 38, qnh: 1000 })).includes('style="color:' + ROT + '; white-space: nowrap;">5\'171&nbsp;ft</div></div>'));
  // negative Dichtehöhe: die Kachel behält den Bindestrich wie die übrigen Kacheln, das echte Minus steht nur im Fenster
  assert.ok(s.zeichne(wx({ tempC: -12, qnh: 1040 })).includes('style="color:' + GRUEN + '; white-space: nowrap;">-2\'092&nbsp;ft</div></div>'));
  assert.equal(s.zeichne(wx({ tempC: null })), '');
  assert.equal(s.zeichne(wx({ qnh: null })), '');
});

test('Fenster: öffnet mit den Werten der Kachel, folgt neuen Messwerten, zeigt nach einem Ausfall keine alten Zahlen', () => {
  const s = seite(), inhalt = () => text(s.els['da-modal-content'].innerHTML), rumpf = s.els['da-modal .brf-modal-body'];
  s.zeichne(wx({ zeitTemp: new Date('2026-12-28T13:10:00Z') }));
  assert.equal(inhalt(), '', 'geschlossen wird nichts gezeichnet');
  rumpf.scrollTop = 80;
  s.window.openDaModal();
  assert.ok(s.offen());
  assert.deepEqual([rumpf.scrollTop, s.document.body.style.overflow], [0, 'hidden']);
  assert.deepEqual(s.els['da-modal-close'].fokus, [{ preventScroll: true }], 'Fokus auf dem × des Fensters');
  assert.ok(inhalt().includes('= 507 ft') && inhalt().includes('ZH, 14:10 Uhr 3,4 °C') && inhalt().includes('ZH, 14:30 Uhr, in der Kachel'), inhalt());
  assert.ok(inhalt().includes('(1013 − 1021) × 28'), 'Faustformel mit dem QNH der Kachel, bei MeteoSchweiz abgerundet: ' + inhalt());
  rumpf.scrollTop = 40;
  s.zeichne(wx({ tempC: 33, qnh: 1008 }));
  assert.ok(inhalt().includes("= 4'369 ft") && !inhalt().includes('507 ft') && !inhalt().includes('14:10 Uhr'), inhalt());
  assert.equal(s.els['da-modal-close'].fokus.length, 1, 'beim Nachführen bleibt der Fokus, wo er ist');
  assert.equal(rumpf.scrollTop, 40, 'beim Nachführen nicht springen');
  s.zeichne(wx({ quelle: 'speck', qnh: 1021.6 }));
  assert.ok(inhalt().includes('Station Speck, 14:30 Uhr, kein amtliches QNH') && inhalt().includes('(1013 − 1022) × 28'), inhalt());
  s.zeichne(wx({ quelle: null, tempC: null, qnh: null, zeit: null, zeitTemp: null, zeitQnh: null }));
  assert.equal(inhalt(), 'Keine aktuellen Messwerte');
  s.taste('Escape');                                               // ohne Knopf (keine Kachel) ohne Fehler schliessen
  assert.ok(!s.offen());
});

test('Fenster: schliesst per ×, Knopf, Hintergrund und Escape, Fokus zurück auf den Knopf der Kachel', () => {
  const s = seite();
  s.zeichne(wx());
  const klick = (id) => () => { assert.equal(s.els[id].lst.length, 1, id); s.els[id].lst[0](); };
  [klick('da-modal-close'), klick('da-modal-close2'), klick('da-modal .brf-modal-backdrop'), () => s.taste('Escape')].forEach((zu, i) => {
    s.window.openDaModal();
    s.taste('Enter');
    assert.ok(s.offen(), 'andere Taste schliesst nicht');
    zu();
    assert.deepEqual([s.offen(), s.document.body.style.overflow], [false, '']);
    assert.deepEqual(s.els['da-hilfe'].fokus, new Array(i + 1).fill({ preventScroll: true }));
  });
  s.document.body.style.overflow = 'hidden';                       // geschlossen: Escape lässt die Sperre eines anderen Fensters stehen
  s.taste('Escape');
  assert.equal(s.document.body.style.overflow, 'hidden');
  s.window.openDaModal();                                          // und auch, wenn beide offen waren
  s.andere.offen = true;
  s.taste('Escape');
  assert.deepEqual([s.offen(), s.document.body.style.overflow], [false, 'hidden']);
});

test('Messzeit je Wert: echte CSV-Zeilen über pfaWx bis ins Fenster', () => {
  const zeilen = fs.readFileSync(path.join(__dirname, 'fixtures', 'paket2', 'pfa_24.csv'), 'utf8').split(/\r?\n/).filter(Boolean);
  const kopf = zeilen[0].split(';');
  // Stationsdatei vom 08.12.2026 mit geleerten Zellen { 'HH:MM' (UTC): [spalten] }
  const csv = (leer) => zeilen.map((l) => {
    const c = l.split(';'), weg = leer[c[1].slice(-5)] || [];
    weg.forEach((n) => { assert.ok(kopf.includes(n) && c[kopf.indexOf(n)] !== '', n); c[kopf.indexOf(n)] = ''; });
    return c.join(';');
  }).join('\n') + '\n';
  const zelle = (hhmm, n) => zeilen.find((l) => l.split(';')[1].endsWith(' ' + hhmm)).split(';')[kopf.indexOf(n)];
  const uhr = (d) => d.toISOString().slice(11, 16);
  function lauf(leer) {
    const s = seite(), w = s.t.pfaWx(s.t.smnRows(csv(leer)), Date.parse('2026-12-08T13:40:00Z'));
    s.zeichne(w);
    s.window.openDaModal();
    return { w, t: text(s.els['da-modal-content'].innerHTML) };
  }
  const komma = (v) => (+v).toFixed(1).replace('.', ',').replace('-', '−');
  function pruefe(r, wind, temp, qnh, tempLokal, qnhLokal) {
    assert.deepEqual([uhr(r.w.zeit), uhr(r.w.zeitTemp), uhr(r.w.zeitQnh)], [wind, temp, qnh]);
    assert.ok(r.t.includes('Temperatur MeteoSchweiz Pfäffikon ZH, ' + tempLokal + ' Uhr ' + komma(zelle(temp, 'tre200s0')) + ' °C'), r.t);
    assert.ok(r.t.includes('QNH MeteoSchweiz Pfäffikon ZH, ' + qnhLokal + ' Uhr, in der Kachel auf ganze hPa abgerundet ' + komma(zelle(qnh, 'pp0qnhs0')) + ' hPa'), r.t);
  }
  pruefe(lauf({}), '13:30', '13:30', '13:30', '14:30', '14:30');
  // Temperatur und QNH aus verschieden alten Zeilen, beide älter als der Wind
  pruefe(lauf({ '13:30': ['tre200s0', 'pp0qnhs0'], '13:20': ['tre200s0'] }), '13:30', '13:10', '13:20', '14:10', '14:20');
  // Werte neuer als die Windzeile (Wind fehlt in den letzten zwei Zeilen): die Zeit des Windes steht nirgends
  const neu = lauf({ '13:30': ['fu3010z0'], '13:20': ['fu3010z0'] });
  pruefe(neu, '13:10', '13:30', '13:30', '14:30', '14:30');
  assert.ok(!neu.t.includes('14:10'), neu.t);
});

test('Messzeit je Wert: Station Speck hat eine einzige Zeit', () => {
  const s = seite(), t = Date.parse('2026-12-28T13:25:00Z');
  const w = s.t.speckWx({ current: { lastReceived: t }, summary: { currConditionValues: [{ sensorDataName: 'Temp', value: 9 }, { sensorDataName: 'Barometer', value: 1021.5 }] } }, t + 300000);
  assert.deepEqual([+w.zeit, +w.zeitTemp, +w.zeitQnh], [t, t, t]);
  s.zeichne(w);
  s.window.openDaModal();
  const h = text(s.els['da-modal-content'].innerHTML);
  assert.ok(h.includes('Station Speck, 14:25 Uhr, kein amtliches QNH und meist etwas tiefer, in der Kachel auf ganze hPa gerundet. Die Dichtehöhe ist damit nur ein grober Richtwert. 1021,5 hPa') &&
    h.includes('Temperatur Station Speck, 14:25 Uhr, in ganzen °C gemeldet 9,0 °C') && h.includes('(1013 − 1022) × 28'), h);
});

/* ── statische Prüfungen ── */
test('index.html: Fenster-Markup mit Fussnote, Nachführen in wxZeigen, Formel nur einmal', () => {
  const m = cut('  <div class="brf-modal" id="da-modal"', '\n  <footer>');
  assert.ok(m.startsWith('  <div class="brf-modal" id="da-modal" role="dialog" aria-modal="true" aria-label="Rechenweg Dichtehöhe">'), m);
  const note = text(m.slice(m.indexOf('<div class="brf-note">'), m.indexOf('<div class="brf-modal-actions">')));
  ['Exakte Rechnung nach ICAO-Standardatmosphäre für trockene Luft', 'E6B und den AFM-Tabellen', 'Feuchte Luft ist dünner', 'An Sommertagen liegt die wirkliche Dichtehöhe rund 150 bis 350 ft höher, an sehr schwülen Tagen bis 400 ft.',
   'gerundet angezeigt', 'Richtwert', 'ersetzt die Leistungsrechnung nach AFM nicht']
    .forEach((x) => assert.ok(note.includes(x), 'fehlt: ' + x + '\n' + note));
  assert.ok(SRC.includes('      renderAll(el, wx, _metarData, foehnAus(r.foehn.d, now));\n      if (daModalOpen()) renderDaModal();'), 'erst die Kachel, dann das Fenster');
  assert.deepEqual(['145442.16', '0.190263', '5.25588', '0.234969', '118.8'].map((x) => SRC.split(x).length - 1), [1, 1, 1, 1, 0], 'jede Konstante einmal, alte Formel weg');
  assert.ok(SRC.includes("      var qnhVal = qnhGanz !== null ? qnhGanz + '&nbsp;hPa' : '–';"), 'Kachel QNH und Faustformel mit demselben Wert');
  assert.equal(SRC.split('onclick="openDaModal()"').length - 1, 1);
});

test('Knopf: 18 px sichtbar, 32 px Trefffläche, ohne Einfluss auf die Höhe der Kachel', () => {
  const css = cut('    .da-hilfe {', '    .wx-updated {');
  assert.ok(css.includes('width: 18px; height: 18px; margin: -4px 0 -4px 6px; padding: 0;') && css.includes('border: 1px solid var(--accent)'), css);
  assert.ok(css.includes('-webkit-tap-highlight-color: transparent;'), css);
  assert.ok(css.includes(".da-hilfe::after { content: ''; position: absolute; top: -8px; right: -8px; bottom: -8px; left: -8px;"), css);
  assert.ok(SRC.includes('    .da-label { display: flex; align-items: center; }\n'));
});

test('Neuer Code: ES5 ohne Lookbehind, Pfeilfunktion, let/const, ?. und ??, kein ß', () => {
  [REIN, FENSTER, QNHGANZ, KACHEL, VERDRAHTUNG].forEach((c) => {
    assert.ok(!/\(\?<[=!]/.test(c) && !/=>|\b(?:let|const|class)\s+[A-Za-z_$]+\s*[={]|`|\.\.\./.test(c), c);
    assert.ok(!c.includes('?.') && !c.includes('??') && !c.includes('ß'), c);
  });
});
