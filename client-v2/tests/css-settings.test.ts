/** #672: v1 settings-page "bento CSS" and settings-tabs size guards (#214). */
import { expect, test } from 'vitest';
import { raw } from './css-sheets';

const css = raw('src/shared/css/platform.css');
const rule = (sel: string) => { const i = css.indexOf(`\n${sel} {`); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };

test('the upload <label> primary button keeps the on-brand text colour', () => {
  expect(css).toMatch(/\.pset \.pform label\.pbtn--primary \{ color: var\(--c-on-brand\); \}/);
});

test('segment groups are equal-width grid columns', () => {
  expect(css).toMatch(/\.paudseg \{ display: grid; grid-auto-flow: column; grid-auto-columns: minmax\(0, 1fr\)/);
  expect(css).toMatch(/\.pset \.pform \.paudseg label:not\(\.pcheck\):not\(:first-child\)/);
});

test('tabs 20px icon / 14px text; the privacy heading is sentence case with a 20px icon', () => {
  expect(rule('.pset__tabs .ptab .icon')).toMatch(/width: var\(--icon-md\)/);
  expect(rule('.pset__tabs .ptab')).toMatch(/font-size: calc\(14px \* var\(--fs-scale, 1\)\)/);
  expect(rule('.pset__h2')).toContain('letter-spacing');
  expect(rule('.pset__h2')).not.toMatch(/uppercase/);
  expect(rule('.pset__h2 .icon')).toMatch(/width: var\(--icon-md\)/);
  expect(rule('.pset .pcheck > .icon')).toMatch(/width: var\(--icon-md\)/);
});

test('the floating back button out-specifies ".pl a { color: inherit }"', () => {
  expect(css).toMatch(/^\.pl \.pset__back \{[^}]*color: var\(--c-brand\)/m);
  expect(css).not.toMatch(/^\.pset__back \{/m);
});
