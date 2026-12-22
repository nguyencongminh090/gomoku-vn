// @ts-nocheck -- ported from v1 jsdom JS; regex groups are not worth typing
/**
 * #307: the lobby text floor is --text-xs (12px mobile). No literal font-size under 12px in the platform sheets,
 * except the named ones (icons, .pav initials, bell count badge). Restored by #670.
 */
import { describe, expect, it } from 'vitest';
import { sheet } from './css-sheets';

const FILES = ['lobby.css', 'lobby-zen.css', 'shell.css', 'platform.css', 'settings-panel.css', 'platform-shell.css'];
const EXEMPT = /(^|[\s,])(\.pav(--xs)?|\.pbell__badge)\b/;

function smallLiterals(css) {
  const out = [];
  css.replace(/([^{}]+)\{([^{}]*)\}/g, (_, sel, body) => {
    const m = body.match(/font-size:\s*(?:calc\()?\s*([0-9.]+)px/);
    if (m && parseFloat(m[1]) < 12 && !EXEMPT.test(sel)) out.push(`${sel.trim().slice(-60)} ${m[1]}px`);
  });
  return out;
}

describe('lobby text floor (#307)', () => {
  it.each(FILES)('%s has no font-size literal under 12px outside the named exceptions', (f) => {
    const css = sheet(f);
    expect(smallLiterals(css)).toEqual([]);
  });
});
