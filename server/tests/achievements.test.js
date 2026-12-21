'use strict';

const A = require('../managers/Achievements');

describe('streaks (newest first; loss and draw end a run)', () => {
  test.each([
    [[], 0, 0],
    [['loss'], 0, 0],
    [['win'], 1, 1],
    [['win', 'win', 'loss', 'win', 'win', 'win'], 2, 3],
    [['draw', 'win', 'win'], 0, 2],
    [['win', 'win', 'win'], 3, 3],
    [['loss', 'win', 'win', 'win', 'win'], 0, 4],
  ])('%j → current %i, best %i', (results, current, best) => {
    expect(A.streaks(results)).toEqual({ current, best });
  });
});

describe('badges', () => {
  const ids = (s, showHistory = true) => A.badges(s, { showHistory });

  const wins = ['first_win', 'wins_10', 'wins_50', 'wins_100', 'wins_500', 'wins_1000'];
  const ranks = ['top_500', 'top_100', 'top_10', 'top_1'];

  test.each([1, 10, 50, 100, 500, 1000])('rated wins around %i', (threshold) => {
    const count = wins.indexOf(threshold === 1 ? 'first_win' : `wins_${threshold}`) + 1;
    const at = (rankedWins) => ids({ rankedWins, bestRank: null });
    expect(at(threshold - 1)).toEqual(wins.slice(0, count - 1));
    expect(at(threshold)).toEqual(wins.slice(0, count));
    expect(at(threshold + 1)).toEqual(wins.slice(0, count));
  });

  test.each([500, 100, 10, 1])('best current rank around %i', (threshold) => {
    const count = ranks.indexOf(`top_${threshold}`) + 1;
    const at = (bestRank) => ids({ rankedWins: 0, bestRank });
    expect(at(threshold + 1)).toEqual(ranks.slice(0, count - 1));
    expect(at(threshold)).toEqual(ranks.slice(0, count));
    if (threshold > 1) expect(at(threshold - 1)).toEqual(ranks.slice(0, count));
  });

  test('repeat reads respect viewer privacy without changing earned IDs', () => {
    const stats = { rankedWins: 1000, bestRank: 1 };
    expect(ids(stats)).toEqual([...wins, ...ranks]);
    expect(ids(stats, false)).toEqual(ranks);
    expect(ids(stats)).toEqual([...wins, ...ranks]);
  });
});
