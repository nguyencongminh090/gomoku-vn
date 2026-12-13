/** Every stylesheet must parse: a deleted selector line once left an orphan `}` that only `vite build` (prod deploy) caught. */
import postcss from 'postcss';
import { expect, test } from 'vitest';

const sheets = import.meta.glob('../src/**/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

test.each(Object.entries(sheets))('%s parses as CSS', (name, css) => {
  expect(() => postcss.parse(css, { from: name })).not.toThrow();
});
