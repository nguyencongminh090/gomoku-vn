'use strict';

/** #203 7a-2 — the puzzle/admin pages are v2 SPA routes; what stays wired on the server. */
const fs = require('fs');
const path = require('path');
const { routeFor } = require('../v2/shell');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8');

describe('puzzle pages wiring', () => {
  const index = read('server', 'index.js');

  it.each([['/puzzles', 'puzzles'], ['/puzzle/42', 'puzzles_play'], ['/puzzles/new', 'puzzles_editor'], ['/puzzles/mine', 'puzzles_mine'], ['/admin', 'admin']])(
    '%s is a v2 page', (url, name) => {
      expect(routeFor(url)).toBe(name);
    });

  it('/puzzles/review redirects into the admin tab', () => {
    expect(index).toContain("app.get('/puzzles/review', (req, res) => res.redirect(301, '/admin#puzzles'))");
    expect(index).toContain("app.use('/api/admin', adminRouter)");
  });

  it('forum routes and API are removed', () => {
    expect(index).not.toContain('/api/forum');
    expect(index).not.toContain("'/forum'");
  });

  it('every PUZZLE_* error code the service throws has a vi + en message', () => {
    const codes = [...new Set(read('server', 'managers', 'PuzzleService.js').match(/'PUZZLE_[A-Z_]+'/g))]
      .map((c) => 'err.' + c.slice(1, -1).toLowerCase());
    const i18n = read('client-v2', 'src', 'shared', 'js', 'i18n.js');
    for (const key of codes) {
      expect(i18n.split(`'${key}'`).length - 1).toBeGreaterThanOrEqual(2);
    }
  });
});
