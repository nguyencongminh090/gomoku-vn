/** Fix: the v2 tournament-create modal showed raw keys (tournaments.name_ph …). Every literal t('key') in v2 source must resolve. */
import { expect, test } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { OWN } from '../src/texts';

const SRC = join(__dirname, '../src');
const v1 = readFileSync(join(SRC, 'shared/js/i18n.js'), 'utf8');
const known = (k: string) => v1.includes(`'${k}':`) || k in OWN.vi;

test('tournament-modals.tsx only uses defined text keys', () => {
  const src = readFileSync(join(SRC, 'tournament-modals.tsx'), 'utf8');
  const keys = [...new Set([...src.matchAll(/\bt\('([a-z0-9_]+\.[a-z0-9_.]+)'/gi)].map((m) => m[1]))];
  expect(keys.length).toBeGreaterThan(30);
  expect(keys.filter((k) => !known(k))).toEqual([]);
});
