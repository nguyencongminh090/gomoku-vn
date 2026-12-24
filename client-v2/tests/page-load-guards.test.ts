/** #672: v1 guards on what the first screens paint (were room-entry-overlay and api-early). */
import { describe, expect, test } from 'vitest';
import { raw, sheet, source } from './css-sheets';

const game = sheet('game.css');
const block = (re: RegExp) => game.match(re)?.[0] ?? '';

describe('room entry overlay', () => {
  test('the backdrop is there at once and only the card is delayed, with no backdrop blur', () => {
    expect(game).toMatch(/\.game-overlay\.visible\s*\{\s*display:\s*flex;\s*\}/);
    expect(game).toMatch(/\.game-overlay__card\s*\{[^}]*animation:\s*card-slide-in\s+0\.3s[^;]*0\.5s\s+both/);
    expect(block(/\.game-overlay\s*\{[^}]*\}/)).toContain('position: fixed');
    expect(block(/\.game-overlay\s*\{[^}]*\}/)).not.toMatch(/backdrop-filter/);
    expect(game).toMatch(/\.game-overlay__icon svg\s*\{[^}]*overlay-spin/);
  });

  // #683: v2 draws the overlay without the slow-network line and drops it with no fade.
  test.fails('the overlay has the slow-network hint', () => {
    expect(source('src/pages/room.tsx')).toContain('game-overlay__slow');
  });
});

// #684: v1 preloaded the body font (#123, #263); v2's document does not.
// The URL must be the one style.css asks for, or the file is downloaded twice.
test('the document preloads the Nunito font', () => {
  const links = raw('index.html').match(/<link rel="preload"[^>]*as="font"[^>]*>/g) ?? [];
  expect(links).toHaveLength(1);
  expect(links[0]).toMatch(/\scrossorigin[\s/>]/);
  expect(links[0]).toContain('href="/vendor/fonts/nunito/nunito-latin.woff2"');
  expect(raw('../public/vendor/fonts/nunito/style.css')).toContain("url('./nunito-latin.woff2')");
});
