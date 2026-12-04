/**
 * #543 one modal look (features/modal-redesign/brief.md, direction A): static guards so a page
 * stylesheet can't quietly bring back its own modal shell.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const css = (f) => read('css/' + f).replace(/\/\*[\s\S]*?\*\//g, '');
const rules = (s) => [...s.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), body }));
const PAGE_CSS = fs.readdirSync(path.join(__dirname, '..', 'css')).filter((f) => f.endsWith('.css') && !['components.css', 'tokens.css'].includes(f));

describe('#543 modal shell', () => {
  const comp = css('components.css');

  test('one surface for every dialog family, on the modal radius token', () => {
    const shell = rules(comp).find((r) => /dialog\.cb-sheet/.test(r.sel) && /\.modal\b/.test(r.sel));
    for (const fam of ['.modal', '.pcrop__dlg', 'dialog.cb-sheet', '.gset-panel', '.vsheet__panel', '.start-modal__card', '.match-result-card']) {
      expect(shell.sel.split(/,\s*/)).toContain(fam);
    }
    expect(shell.body).toMatch(/border-radius:\s*var\(--ctl-r-modal\)/);
    expect(css('tokens.css')).toMatch(/--ctl-r-modal:\s*24px/);
  });

  test('no page CSS repaints a dialog surface (radius / shadow / background on the shell selectors)', () => {
    const SHELL = /^(body\.zen-lobby\s+)?(:is\([^)]*\)\s+)?(\.modal|\.pcrop__dlg|dialog\.cb-sheet|\.gset-panel|\.start-modal__card|\.match-result-card)$/;
    for (const f of PAGE_CSS) {
      for (const r of rules(css(f))) {
        if (!r.sel.split(/,\s*/).some((s) => SHELL.test(s.trim()))) continue;
        expect({ f, sel: r.sel, look: /box-shadow|background(-color)?\s*:/.test(r.body) || /border-radius:(?!\s*var\(--ctl-r-modal\))/.test(r.body) })
          .toEqual({ f, sel: r.sel, look: false });
      }
    }
  });

  test('the old ID-scoped create-room skin and the shell.css radius override are gone', () => {
    expect(css('lobby.css')).not.toMatch(/:is\(#modal-create/);
    expect(css('shell.css')).not.toMatch(/\.modal__actions \.btn|\.modal__quick/);
  });

  test('footer sticks to the bottom of the scrolling body; phone = bottom sheet with a grip', () => {
    const act = rules(comp).find((r) => r.sel === '.modal__actions');
    expect(act.body).toMatch(/position:\s*sticky/);
    expect(act.body).toMatch(/bottom:\s*0/);
    const phone = comp.slice(comp.indexOf('@media (max-width: 860px) {\n  .modal-overlay {'));
    expect(phone).toMatch(/\.modal-overlay \{ align-items: flex-end; padding: 0; \}/);
    expect(phone).toMatch(/\.modal::before \{[^}]*height: 4px/);
  });

  test('Default (non-Lite) create-room keeps "Tạo nhanh" hidden: the hide out-specifies `.modal .btn`', () => {
    const hide = rules(css('lobby.css')).find((r) => r.sel.split(/,\s*/).includes('.modal .modal__quick'));
    expect(hide.body).toMatch(/display:\s*none/);
  });

  test('dialog labels: sentence case, no tracking', () => {
    const label = rules(comp).find((r) => r.sel === '.modal .setting-label');
    expect(label.body).toMatch(/letter-spacing:\s*0/);
    expect(label.body).toMatch(/text-transform:\s*none/);
  });

  test('choices in a dialog use the shared chip recipe: tint + brand ring + decorative ✓', () => {
    const sel = rules(comp).find((r) => r.sel === '.modal .pill-group input:checked + label');
    expect(sel.body).toMatch(/box-shadow:\s*inset 0 0 0 var\(--ctl-ring-w\) var\(--c-brand-text\)/);
    expect(rules(comp).find((r) => r.sel === '.modal .pill-group input:checked + label::before').body).toMatch(/content:\s*"✓"\s*\/\s*""/);
  });

  test('destructive confirms are tonal, never filled, and carry no inline colours', () => {
    const html = read('tournament.html');
    for (const id of ['btn-submit-adjust', 'btn-submit-cancel-tournament']) {
      const tag = html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))[0];
      expect(tag).toMatch(/class="btn btn-danger"/);
      expect(tag).not.toMatch(/style=/);
    }
    expect(rules(comp).find((r) => r.sel === '.modal .btn-danger').body).toMatch(/background-color:\s*var\(--c-error-bg\)/);
  });
});
