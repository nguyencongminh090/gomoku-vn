/** Every stylesheet must parse: a deleted selector line once left an orphan `}` that only `vite build` (prod deploy) caught. */
import postcss from 'postcss';
import { expect, test } from 'vitest';
import { ALL_SHEETS, raw } from './css-sheets';

test.each(ALL_SHEETS)('%s parses as CSS', (path) => {
  expect(() => postcss.parse(raw(path), { from: path })).not.toThrow();
});
