'use strict';
// Builds public/assets/brand/og-default.png (1200×630 link-preview image, #545). Rerun after a rebrand.
// Usage: node tools/build-og-image.js
const path = require('path');
const sharp = require('sharp');

const W = 1200; const H = 630; const CELL = 42;
const lines = [];
for (let x = CELL / 2; x < W; x += CELL) lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}"/>`);
for (let y = CELL / 2; y < H; y += CELL) lines.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}"/>`);
// A five-in-a-row diagonal on the right, the game in one glance.
const stones = [[19, 4], [20, 5], [21, 6], [22, 7], [23, 8]].map(([c, r]) =>
  `<circle cx="${c * CELL + CELL / 2}" cy="${r * CELL + CELL / 2}" r="17" fill="#0F766E"/>`).join('')
  + [[20, 4], [21, 5], [22, 8], [19, 7]].map(([c, r]) =>
    `<circle cx="${c * CELL + CELL / 2}" cy="${r * CELL + CELL / 2}" r="17" fill="#F5F1E8"/>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" fill="#161512"/>
  <g stroke="#2A2824" stroke-width="1.5">${lines.join('')}</g>
  ${stones}
  <rect x="80" y="170" width="96" height="96" rx="24" fill="#F5F1E8"/>
  <text x="128" y="240" text-anchor="middle" font-family="Inter, 'Noto Sans', sans-serif" font-size="58" font-weight="800" fill="#161512">P</text>
  <text x="200" y="245" font-family="Inter, 'Noto Sans', sans-serif" font-size="88" font-weight="800" fill="#F5F1E8">Play3CR</text>
  <text x="84" y="350" font-family="Inter, 'Noto Sans', sans-serif" font-size="44" font-weight="600" fill="#F5F1E8">Chơi Caro trực tuyến</text>
  <text x="84" y="410" font-family="Inter, 'Noto Sans', sans-serif" font-size="32" fill="#A8A29E">Luật Wall và Portal, xếp hạng, giải đấu, puzzle</text>
</svg>`;

sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true })
  .toFile(path.join(__dirname, '..', 'public', 'assets', 'brand', 'og-default.png'))
  .then((info) => console.log('og-default.png', info.width + 'x' + info.height, info.size + ' B'));
