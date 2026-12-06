/** @jest-environment node */
// #557: toast is fixed at left:50% so its shrink-to-fit width is capped near half the viewport;
// the undo button must not shrink below its label (flex:none + nowrap) and the toast sizes to content.
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.join(__dirname, '../css/tournaments-m4.css'), 'utf8');
const rule = (sel) => (css.match(new RegExp('^' + sel.replace(/[.>]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'm')) || [])[1] || '';

test('undo button keeps its label inside the border', () => {
  const b = rule('.tm4-toast button');
  expect(b).toMatch(/flex:\s*none/);
  expect(b).toMatch(/white-space:\s*nowrap/);
});
test('toast sizes to content, text span may shrink', () => {
  expect(rule('.tm4-toast')).toMatch(/width:\s*max-content/);
  expect(rule('.tm4-toast > span')).toMatch(/min-width:\s*0/);
});
