'use strict';
// Generates client/assets/pwa/*.png from the brand icon client/assets/brand/favicon.svg (sharp/librsvg).
// Usage: node scripts/gen-pwa-icons.js
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const root = path.join(__dirname, '..', 'client', 'assets');
const out = path.join(root, 'pwa');
const src = fs.readFileSync(path.join(root, 'brand', 'favicon.svg'), 'utf8');

// Square, full-bleed background (no rounded corners): iOS and maskable launchers apply their own mask.
const square = src.replace(/(<rect x="68" y="16" width="576" height="576") rx="113"/, '$1');
// Maskable: art shrunk about the icon centre (356,304) so it stays inside the 80% safe circle.
const maskable = square.replace(/(<g id="gomoku-board")/, '<g transform="translate(356 304) scale(0.8) translate(-356 -304)">$1')
  .replace(/<\/svg>\s*$/, '</g></svg>');
if (square === src || !maskable.includes('scale(0.8)')) throw new Error('favicon.svg layout changed; update gen-pwa-icons.js');

const render = (svg, size, file) => sharp(Buffer.from(svg), { density: 72 * size / 576 * 4 })
  .resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(out, file));

(async () => {
  fs.mkdirSync(out, { recursive: true });
  await render(src, 192, 'icon-192.png');
  await render(src, 512, 'icon-512.png');
  await render(maskable, 512, 'icon-maskable-512.png');
  await render(square, 180, 'apple-touch-icon.png');
  console.log('wrote', fs.readdirSync(out).join(', '));
})();
