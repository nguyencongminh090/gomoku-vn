/** Fix: the v2 tournament-create modal showed raw keys (tournaments.name_ph …). Every literal t('key') in v2 source must resolve. */
import { expect, test } from 'vitest';
import { OWN } from '../src/texts';
import v1 from '../src/shared/js/i18n.js?raw';
import src from '../src/tournament-modals.tsx?raw';

const known = (k: string) => (v1 as string).includes(`'${k}':`) || k in OWN.vi;

test('tournament-modals.tsx only uses defined text keys', () => {
  const keys = [...new Set([...(src as string).matchAll(/\bt\('([a-z0-9_]+\.[a-z0-9_.]+)'/gi)].map((m) => m[1]!))];
  expect(keys.length).toBeGreaterThan(30);
  expect(keys.filter((k) => !known(k))).toEqual([]);
});
