/**
 * #548 — i18n.js must not overwrite the server/static <title> + description in the page's own
 * language (Google indexes the rendered title). Before: updatePageTitle()'s else-branch set the
 * lobby title on /replay/<id> and /puzzle/<id>, replacing the #546 server title.
 *
 * @jest-environment jsdom
 */

'use strict';

const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'i18n.js'), 'utf8');

const live = [];

/** Evaluate i18n.js for `url` with the given head; returns the DOMContentLoaded handler's effect. */
function load(url, { title, description, lang = 'vi', saved = null }) {
  window.history.replaceState(null, '', url);
  document.documentElement.lang = lang;
  document.head.innerHTML = `<title>${title}</title><meta name="description" content="${description}" />`;
  localStorage.clear();
  if (saved) localStorage.setItem('play3cr_lang', saved);
  const handlers = [];
  const orig = document.addEventListener;
  live.forEach(([type, fn, opt]) => document.removeEventListener(type, fn, opt)); // drop the previous load's
  live.length = 0;
  document.addEventListener = (type, fn, opt) => {
    if (type === 'DOMContentLoaded') handlers.push(fn);
    else { live.push([type, fn, opt]); orig.call(document, type, fn, opt); }
  };
  try { new Function(SRC)(); } finally { document.addEventListener = orig; }
  handlers.forEach((fn) => fn());
  return { title: document.title, description: document.querySelector('meta[name="description"]').content };
}

describe('server title kept in the page language', () => {
  test.each([
    ['/replay/g1', 'Ana vs Bình — Ván Cờ Caro — Play3CR'],
    ['/puzzle/p1', 'Mở đầu #7 — Puzzle Cờ Caro — Play3CR'],
    ['/puzzles', 'Puzzle Cờ Caro: Bài tập thế cờ — Play3CR'],
    ['/rankings.html', 'Bảng xếp hạng Cờ Caro (Elo) — Play3CR'],
    ['/u/ana', 'Ana — Kỳ thủ Cờ Caro — Play3CR'],
    ['/', 'Chơi Cờ Caro Online Miễn Phí (Gomoku, Elo) — Play3CR'],
  ])('%s keeps its title for a vi visitor (crawler: no saved language)', (url, title) => {
    const out = load(url, { title, description: 'mô tả' });
    expect(out.title).toBe(title);
    expect(out.description).toBe('mô tả');
  });

  test('English visitor on a vi page gets the English title; switching back restores the server title', () => {
    const out = load('/rankings.html', { title: 'Bảng xếp hạng Cờ Caro (Elo) — Play3CR', description: 'mô tả', saved: 'en' });
    expect(out.title).toBe('Gomoku Rankings: Elo Leaderboard — Play3CR');
    window.setLanguage('vi');
    expect(document.title).toBe('Bảng xếp hạng Cờ Caro (Elo) — Play3CR');
    expect(document.querySelector('meta[name="description"]').content).toBe('mô tả');
  });

  test('English visitor on a replay gets a generic English title, not the lobby one', () => {
    const out = load('/replay/g1', { title: 'Ana vs Bình — Ván Cờ Caro — Play3CR', description: 'x', saved: 'en' });
    expect(out.title).toBe('Gomoku Game Replay — Play3CR');
  });

  test('keepsServerTitle() tells entity scripts whether to leave the title alone', () => {
    load('/u/ana', { title: 'Ana — Kỳ thủ Cờ Caro — Play3CR', description: 'x' });
    expect(window.keepsServerTitle()).toBe(true);
    window.setLanguage('en');
    expect(window.keepsServerTitle()).toBe(false);
  });
});

// features/seo-i18n: every page also lives under /en/…
describe('/en URL prefix', () => {
  test('/en URL wins over a saved vi choice and saves English', () => {
    load('/en/rankings.html', { title: 'Gomoku Rankings: Elo Leaderboard — Play3CR', description: 'd', lang: 'en', saved: 'vi' });
    expect(window.getLanguage()).toBe('en');
    expect(localStorage.getItem('play3cr_lang')).toBe('en');
    expect(document.title).toBe('Gomoku Rankings: Elo Leaderboard — Play3CR'); // served en title kept
  });
  test('saved English on a plain vi URL stays English, URL unchanged (decision 2)', () => {
    load('/rankings.html', { title: 'Bảng xếp hạng Cờ Caro (Elo) — Play3CR', description: 'd', saved: 'en' });
    expect(window.getLanguage()).toBe('en');
    expect(location.pathname).toBe('/rankings.html');
  });
  test.each([
    ['/u/ana', 'en', '/en/u/ana'], ['/', 'en', '/en/'], ['/en/u/ana', 'vi', '/u/ana'], ['/en', 'vi', '/'],
    ['/en/room.html', 'en', '/en/room.html'],
  ])('switching on %s to %s rewrites the URL to %s, keeping query + hash', (from, lang, to) => {
    load(from + '?x=1#h', { title: 't', description: 'd', lang: /^\/en/.test(from) ? 'en' : 'vi', saved: /^\/en/.test(from) ? null : 'vi' });
    window.setLanguage(lang);
    expect(location.pathname + location.search + location.hash).toBe(to + '?x=1#h');
  });
  test('appPath strips only a whole /en segment', () => {
    load('/en/u/ana', { title: 't', description: 'd', lang: 'en' });
    expect(window.appPath('/en/u/ana')).toBe('/u/ana');
    expect(window.appPath('/en')).toBe('/');
    expect(window.appPath('/english')).toBe('/english');
  });
  test('on an /en page, page links keep the prefix; assets, api and other origins are untouched', () => {
    load('/en/rankings.html', { title: 't', description: 'd', lang: 'en' });
    document.head.insertAdjacentHTML('afterbegin', '<base href="/" />'); // as every page ships
    document.body.innerHTML = '<a id="p" href="/u/ana?x=1#g">p</a><a id="r" href="rankings.html">r</a>'
      + '<a id="api" href="/api/x">a</a><a id="img" href="/og/profile/ana.png">i</a>'
      + '<a id="ext" href="https://example.com/u/ana">e</a><a id="en" href="/en/puzzles">n</a>';
    const click = (id) => { const a = document.getElementById(id); a.addEventListener('click', (e) => e.preventDefault()); a.click(); return a.getAttribute('href'); };
    expect(click('p')).toBe('/en/u/ana?x=1#g');
    expect(click('r')).toBe('/en/rankings.html');
    expect(click('api')).toBe('/api/x');
    expect(click('img')).toBe('/og/profile/ana.png');
    expect(click('ext')).toBe('https://example.com/u/ana');
    expect(click('en')).toBe('/en/puzzles');
  });
  test('after switching to vi, a link rewritten earlier loses the prefix again', () => {
    load('/en/rankings.html', { title: 't', description: 'd', lang: 'en' });
    document.head.insertAdjacentHTML('afterbegin', '<base href="/" />');
    document.body.innerHTML = '<a id="p" href="/u/ana">p</a>';
    const a = document.getElementById('p');
    a.addEventListener('click', (e) => e.preventDefault());
    a.click();
    expect(a.getAttribute('href')).toBe('/en/u/ana');
    window.setLanguage('vi');
    a.click();
    expect(a.getAttribute('href')).toBe('/u/ana');
  });
});
