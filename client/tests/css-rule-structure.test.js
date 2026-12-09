/**
 * Regression — client/css/tournament.css had a stray `}` after an @media block (left by #569), which
 * `vite build` (lightningcss minify) rejects with "Invalid empty selector"; dev server and jsdom tests never noticed.
 * Structural check for EVERY client stylesheet (jsdom ignores media queries and tolerates bad CSS):
 * braces balance, no unmatched `}`, and no style rule nests inside another style rule (only @-rules may nest).
 * Generalizes shell-css-braces.test.js (B306, shell.css only).
 */

'use strict';

const fs = require('fs');
const path = require('path');

const CSS_DIR = path.join(__dirname, '..', 'css');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ''));  // keep newlines: line numbers stay true

function structureProblems(css) {
  const stack = [];
  const bad = [];
  let prelude = '';
  let line = 1;
  for (const ch of css) {
    if (ch === '\n') line += 1;
    if (ch === '{') {
      const sel = prelude.trim();
      const parent = stack[stack.length - 1];
      if (parent && !parent.startsWith('@')) bad.push(`line ${line}: "${sel.slice(0, 60)}" nested inside "${parent.slice(0, 40)}"`);
      stack.push(sel);
      prelude = '';
    } else if (ch === '}') {
      if (!stack.length) bad.push(`line ${line}: unmatched }`);
      else stack.pop();
      prelude = '';
    } else if (ch === ';') prelude = '';
    else prelude += ch;
  }
  if (stack.length) bad.push(`${stack.length} unclosed block(s), innermost "${stack[stack.length - 1].slice(0, 60)}"`);
  return bad;
}

describe('client/css rule structure', () => {
  const files = fs.readdirSync(CSS_DIR).filter((f) => f.endsWith('.css'));

  it('finds the stylesheets', () => expect(files.length).toBeGreaterThan(10));

  it.each(files)('%s has balanced braces and no nested style rules', (f) => {
    expect(structureProblems(strip(fs.readFileSync(path.join(CSS_DIR, f), 'utf8')))).toEqual([]);
  });

  it('detects the tournament.css bug shape (stray } after @media)', () => {
    const bad = '@media (max-width:600px){.a{x:1}\n.b{y:2}\n}\n}\n.c{z:3}';
    expect(structureProblems(bad)).toEqual(['line 4: unmatched }']);
  });
});
