/** #672: v1 platform-shell's platform.css guards. */
import { expect, test } from 'vitest';
import { raw } from './css-sheets';

const css = raw('src/shared/css/platform.css').replace(/\/\*[\s\S]*?\*\//g, '');

test('[hidden] wins over any class display (club Join/Leave/Delete bug)', () => {
  expect(css).toMatch(/\[hidden\]\s*\{\s*display:\s*none\s*!important/);
});

test('platform.css is tokens-only: no hard-coded hex colours', () => {
  expect(css.match(/#[0-9a-fA-F]{3,8}\b/g)).toBeNull();
});

// #672, v1 lobby-home: the active phone tab reads on every skin background.
test('tab bar active item is --c-tab-on, at least 4.5:1 on every skin background', () => {
  expect(raw('src/shared/css/platform-shell.css')).toMatch(/\.ptabbar a\.is-active \{ color: var\(--c-tab-on, var\(--c-strong\)\);/);
  const tokens = raw('src/shared/css/tokens.css');
  const dark = /:root \{ --c-tab-on: (#[0-9a-f]{6}); \}/.exec(tokens)![1]!;
  const light = /:root\[data-mode="light"\] \{ --c-tab-on: (#[0-9a-f]{6}); \}/.exec(tokens)![1]!;
  const lum = (h: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };
  const bgs = [...tokens.matchAll(/(:root[^{]*)\{[^}]*?--c-bg:\s*(#[0-9a-f]{6})/g)];
  expect(bgs.length).toBeGreaterThan(2);
  for (const [, sel, bg] of bgs) expect([sel!.trim(), ratio(/data-mode="light"/.test(sel!) ? light : dark, bg!) >= 4.5]).toEqual([sel!.trim(), true]);
});
