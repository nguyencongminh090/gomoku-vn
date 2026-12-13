/** Every shared stylesheet must parse: a deleted selector line once left an orphan `}` that only `vite build` (prod deploy) caught. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { expect, test } from 'vitest';

const dirs = [join(__dirname, '../src/shared/css'), join(__dirname, '../src/pages')];
const files = dirs.flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.css')).map((f) => join(d, f)));

test.each(files.map((f) => [f.split('/').slice(-2).join('/'), f]))('%s parses as CSS', (_n, f) => {
  expect(() => postcss.parse(readFileSync(f as string, 'utf8'), { from: f as string })).not.toThrow();
});
