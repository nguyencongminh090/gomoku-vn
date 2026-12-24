// @ts-nocheck -- shared/js script driven through window globals
/**
 * shared/js/settings-panel.js, still the ⚙ panel of the room pages (src/gset.ts). Ported (#672) from v1's
 * settings-panel-no-theme-row (#160/#253), a11y-checkbox-names (#181) and the panel rows of color-mode (B173)
 * and skin-select (#180). Plus #181 for v2's own checkboxes.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import PANEL from '../src/shared/js/settings-panel.js?raw';
import { source } from './css-sheets';

const fs = await import(/* @vite-ignore */ `${'node:fs'}`);

const w = window as any;
const options = () => [...document.querySelectorAll('.gset-segment__opt')] as HTMLElement[];
const labels = () => options().map((b) => b.textContent);
const overlay = () => document.querySelector('.gset-overlay')!;

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
  w.t = (k: string) => k;
  w.GvnSession = { getUser: () => ({ displayName: 'Tester', isGuest: false }) };
  w.getLanguage = () => 'vi';
  w.setLanguage = vi.fn();
  w.getColorMode = () => 'dark';
  w.setColorMode = vi.fn();
  w.getSkin = () => 'arena';
  w.setSkin = vi.fn();
  (0, eval)(PANEL);
  w.openSettingsPanel();
});

describe('settings panel', () => {
  test('renders skin + colour mode, and no theme or density control', () => {
    expect(overlay().textContent).toContain('gset.appearance');
    expect(overlay().textContent).not.toMatch(/gset\.(theme|density)/);
    expect(labels()).toEqual(expect.arrayContaining(['gset.skin_arena', 'gset.skin_zen', 'gset.skin_bento', 'gset.mode_dark', 'gset.mode_light']));
    expect(labels()).not.toEqual(expect.arrayContaining(['mode.lite']));
  });

  test('the colour mode and skin segments call their setters', () => {
    options().find((b) => b.textContent === 'gset.mode_light')!.click();
    expect(w.setColorMode).toHaveBeenCalledWith('light');
    options().find((b) => b.textContent === 'gset.skin_zen')!.click();
    expect(w.setSkin).toHaveBeenCalledWith('zen');
  });

  test('using it never writes the removed theme preference', () => {
    options()[0]!.click();
    expect(localStorage.getItem('theme')).toBeNull();
    expect(w.setTheme).toBeUndefined();
    expect(w.getTheme).toBeUndefined();
  });

  test('every toggle has an accessible name', () => {
    const boxes = [...overlay().querySelectorAll('input[type=checkbox]')];
    expect(boxes.length).toBeGreaterThan(0);
    for (const b of boxes) expect(b.getAttribute('aria-label')).toBeTruthy();
  });
});

describe('#181 v2 checkboxes', () => {
  test('each sits inside a <label> or carries aria-label', () => {
    const bad: string[] = [];
    let seen = 0;
    for (const f of (fs.readdirSync('src', { recursive: true }) as string[]).filter((n) => n.endsWith('.tsx'))) {
      const text = source(`src/${f}`);
      for (const m of text.matchAll(/<input\b[^\n]*?type="checkbox"[^\n]*/g)) {
        seen++;
        const before = text.slice(0, m.index! + m[0].indexOf('type="checkbox"'));
        const wrapped = before.lastIndexOf('<label') > before.lastIndexOf('</label>');
        // A switch's <label> holds no text, so wrapping alone names nothing.
        const named = m[0].includes('aria-label=') || (wrapped && !m[0].includes('role="switch"'));
        if (!named) bad.push(`${f}: ${m[0].trim().slice(0, 80)}`);
      }
    }
    expect(seen).toBeGreaterThanOrEqual(6);
    expect(bad).toEqual([]);
  });
});
