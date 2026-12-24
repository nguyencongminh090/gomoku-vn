/** Ported (#672) from v1's rankings-i18n-mojibake (#375/#445) and i18n-wall-second-move-error (#103). */
import { expect, test } from 'vitest';
import { serverMessage, setLang, t } from '../src/i18n';
import { raw } from './css-sheets';

test('no double-encoded UTF-8 (e.g. "nhÃ³m") in the texts or the HTML shell', () => {
  const bad = ['src/shared/js/i18n.js', 'src/texts.ts', 'index.html']
    .flatMap((f) => raw(f).split('\n').map((l, i) => (/[ÃÂ][\u0080-\u00bf]/.test(l) ? `${f}:${i + 1}` : '')))
    .filter(Boolean);
  expect(bad).toEqual([]);
});

test.each([['vi', /khoảng cách/], ['en', /distance/i]] as const)('%s: the wall second-move refusal is a real message', async (l, re) => {
  await setLang(l);
  expect(serverMessage({ code: 'WALL_SECOND_MOVE_MIN_DISTANCE' })).toMatch(re);
});

test.each([['vi', /5×5/, /tâm bàn/], ['en', /5×5/, /centre point/]] as const)('%s: the opening hints name the zone and the centre', async (l, zone, centre) => {
  await setLang(l);
  expect(t('game.rx_place_zone', { color: 'X', size: 5 })).toMatch(zone);
  expect(t('game.rx_place_centre')).toMatch(centre);
});

// #672, tournament-detail-team: every team string has both languages.
test('every tdetail.team_* key the pages use exists in vi and en', () => {
  const src = ['src/pages/tournament.tsx', 'src/tournament-bracket.tsx'].map(raw).join('\n');
  const keys = [...new Set([...src.matchAll(/'(tdetail\.team_[a-z_]+)'/g)].map((m) => m[1]!))];
  expect(keys.length).toBeGreaterThan(30);
  const dict = raw('src/shared/js/i18n.js');
  expect(keys.filter((k) => dict.split(`'${k}':`).length - 1 !== 2)).toEqual([]);
});
