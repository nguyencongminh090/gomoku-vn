/**
 * Every sprite URL v2 ships carries the sprite's current content hash (#673).
 * /assets/* is served immutable for a year, so a bare or stale URL keeps returning users on the old sprite (the #212
 * empty icon gap). The hash is compared, not just looked for: a literal in a file cache-bust.js does not list goes stale.
 */
import { expect, test } from 'vitest';

const fs = await import(/* @vite-ignore */ `${'node:fs'}`);
const { createHash } = await import(/* @vite-ignore */ `${'node:crypto'}`);

const hash: string = createHash('sha256').update(fs.readFileSync('../public/assets/icons/phosphor-sprite.svg')).digest('hex').slice(0, 8);
const files = [
  ...(fs.readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.(tsx?|js)$/.test(f)).map((f) => `src/${f}`),
  '../server/v2/shell.js',
  '../server/seo/guides.js',
];
const urls = files.flatMap((f) => [...(fs.readFileSync(f, 'utf8') as string).matchAll(/phosphor-sprite\.svg(\?v=[0-9a-f]+)?/g)]
  .map((m) => ({ f, v: m[1] })));

test('every sprite URL has the current ?v=', () => {
  expect(urls.length).toBeGreaterThan(0);
  expect(urls.filter((u) => u.v !== `?v=${hash}`)).toEqual([]);
});
