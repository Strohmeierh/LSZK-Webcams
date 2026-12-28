// Kopfknopf des KI-Briefings (index.html): seit 20.11.2026 heisst er «Briefing» (Wunsch des Benutzers: «Bitte im Button
// anstelle von KI-Briefing nur Briefing schreiben»). Sichtbarer Text, Tooltip (title) und Name für Screenreader
// (aria-label) sagen dasselbe; der Titel im Detail-Fenster bleibt «KI-Briefing», damit klar ist, woher der Text stammt.
// Aufruf im Repo-Root: node --test (die Seite heisst im Repo index.html)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('Kopfknopf heisst «Briefing» (Text, title, aria-label); das Detail-Fenster bleibt «KI-Briefing»', () => {
  assert.ok(html.includes('<button class="top-btn ai-btn" id="ai-toggle" type="button" onclick="openAiModal()" aria-haspopup="dialog" title="Briefing">'));
  assert.ok(/\n[ \t]*Briefing<span class="ai-time" id="ai-time"><\/span>/.test(html), 'sichtbarer Text im Knopf');
  // title und aria-label setzt das Skript aus label (Zustand, Stand, Sperre hängen sich an)
  assert.ok(html.includes("var st = aiState(), now = new Date(), time = '', label = 'Briefing';"));
  assert.ok(html.includes('btn.title = label;') && html.includes("btn.setAttribute('aria-label', label);"));
  // nirgends mehr «KI-Briefing» am Knopf
  assert.ok(!/>\s*KI-Briefing<span class="ai-time"/.test(html));
  assert.ok(!html.includes('title="KI-Briefing"') && !html.includes("label = 'KI-Briefing'"));
  // Detail-Fenster unverändert
  assert.ok(html.includes('<span id="ai-modal-title">KI-Briefing</span>'));
});

// Fenster «Ampel erklärt» und «KI-Briefing» (05.12.2026): Die Karte ist eine Flex-Spalte, die Titelzeile mit dem × bleibt
// stehen, nur .brf-modal-body scrollt; am Ende des Inhalts steht zusätzlich ein Knopf «Schliessen». Die Knöpfe liegen
// ausserhalb von #brf-modal-content und #ai-modal-content, weil openBrfModal und renderAiModal deren innerHTML neu setzen.
test('Detail-Fenster: Titelzeile fest, eigener Scrollbereich, Knopf «Schliessen» ausserhalb des neu gesetzten Inhalts', () => {
  const H = html.replace(/\r\n/g, '\n');
  const rule = (sel) => {
    const parts = H.split('\n    ' + sel + ' {');
    assert.equal(parts.length, 2, 'CSS-Regel fehlt oder ist doppelt: ' + sel);
    return parts[1].slice(0, parts[1].indexOf('}'));
  };
  const cardCss = rule('.brf-modal-card');
  assert.ok(!/overflow-y/.test(cardCss) && !/padding/.test(cardCss), cardCss);
  assert.ok(cardCss.includes('max-height: 86vh;') && cardCss.includes('display: flex; flex-direction: column; overflow: hidden;'), cardCss);
  const h3Css = rule('.brf-modal-card h3');
  assert.ok(h3Css.includes('flex: none;') && h3Css.includes('padding: 12px 20px 10px;') && !/sticky/.test(h3Css), h3Css);
  assert.ok(h3Css.includes('border-bottom: 1px solid var(--card-border);'), h3Css);
  const bodyCss = rule('.brf-modal-body');
  assert.ok(bodyCss.includes('flex: 1 1 auto; min-height: 0; overflow-y: auto;'), bodyCss);
  assert.ok(bodyCss.includes('overscroll-behavior: contain;') && bodyCss.includes('padding: 6px 20px 18px;'), bodyCss);
  assert.ok(H.includes('\n    .brf-modal-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 14px; }\n'));
  assert.ok(H.includes('\n    #ai-modal .brf-modal-card { max-width: 640px; }\n'));

  [['brf-modal', 'closeBrfModal'], ['ai-modal', 'closeAiModal'], ['da-modal', 'closeDaModal']].forEach(([id, fn]) => {
    const a = H.indexOf('<div class="brf-modal" id="' + id + '"');
    assert.ok(a >= 0 && H.indexOf('<div class="brf-modal" id="' + id + '"', a + 1) < 0, id);
    const blk = H.slice(a, H.indexOf('\n  </div>\n', a));
    const pos = (s) => {
      const i = blk.indexOf(s);
      assert.ok(i >= 0 && blk.indexOf(s, i + 1) < 0, id + ': fehlt oder doppelt: ' + s);
      return i;
    };
    const order = [
      '<button class="lightbox-close" id="' + id + '-close" type="button" aria-label="Schliessen">×</button>',
      '</h3>\n      <div class="brf-modal-body">\n',
      // leer und sofort geschlossen: der Knopf «Schliessen» kann nicht darin liegen
      '        <div id="' + id + '-content"></div>\n',
      '        <div class="brf-note">',
      '        <div class="brf-modal-actions">\n',
      '          <button class="top-btn" id="' + id + '-close2" type="button">Schliessen</button>\n        </div>\n      </div>\n    </div>'
    ].map(pos);
    assert.deepEqual(order.slice().sort((x, y) => x - y), order, id + ': Reihenfolge');
    assert.ok(blk.endsWith('</button>\n        </div>\n      </div>\n    </div>'), id + ': nach der Knopfzeile nichts mehr');
    assert.ok(!/style="text-align:center/.test(blk), id);
    // verdrahtet: × und «Schliessen» rufen dieselbe Funktion
    [id + '-close', id + '-close2'].forEach((b) => {
      assert.equal(H.split("      document.getElementById('" + b + "').addEventListener('click', " + fn + ');\n').length, 2, b);
    });
  });
  const brfBlk = H.slice(H.indexOf('<div class="brf-modal" id="brf-modal"'), H.indexOf('<div class="brf-modal" id="ai-modal"'));
  assert.ok(brfBlk.includes('        <div class="brf-modal-actions">\n          <button class="top-btn" id="brf-modal-wx" type="button">Alle Wetterdetails öffnen</button>\n' +
    '          <button class="top-btn" id="brf-modal-close2" type="button">Schliessen</button>\n'));

  // beim Öffnen oben beginnen; beim Nachladen (renderAiModal) nicht springen
  const fnSrc = (from, to) => { const i = H.indexOf(from); assert.ok(i >= 0, from); const j = H.indexOf(to, i); assert.ok(j > i, to); return H.slice(i, j); };
  const top = "      m.classList.add('open');\n      var sb = m.querySelector('.brf-modal-body'); if (sb) sb.scrollTop = 0;\n      document.body.style.overflow = 'hidden';\n";
  assert.equal(fnSrc('    function openBrfModal() {', '    function closeBrfModal() {').split(top).length, 2, 'openBrfModal');
  assert.equal(fnSrc('    function openAiModal() {', '    function closeAiModal() {').split(top).length, 2, 'openAiModal');
  assert.ok(!/scrollTop/.test(fnSrc('    function renderAiModal() {', '    function aiModalOpen() {')), 'renderAiModal');
  assert.equal(fnSrc('    function openDaModal() {', '    function closeDaModal() {').split(top).length, 2, 'openDaModal');   // seit 28.12.2026
  assert.ok(!/scrollTop/.test(fnSrc('    function renderDaModal() {', '    function daModalOpen() {')), 'renderDaModal');
  assert.equal(H.split('scrollTop = 0').length, 4, 'scrollTop nur in den drei Öffnen-Funktionen');
});
