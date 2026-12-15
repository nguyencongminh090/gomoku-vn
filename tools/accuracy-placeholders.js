'use strict';
// Replace the Pexels home photo in a source archive with neutral images of the same names and sizes.
// Usage: node tools/accuracy-placeholders.js <extracted client-v2 directory>
// Fine grain keeps each file above Vite's 4 KB inline limit. The shell plugin needs real URLs for all four.
const path = require('node:path');
const sharp = require('sharp');

const dir = path.join(path.resolve(process.argv[2]), 'src/shared/assets/photos');
(async () => {
  for (const size of [720, 1280]) {
    const raw = Buffer.alloc(size * size * 3);
    let seed = 645;
    for (let i = 0; i < size * size; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      raw.fill(20 + ((seed >>> 16) % 90), i * 3, i * 3 + 3);
    }
    const image = sharp(raw, { raw: { width: size, height: size, channels: 3 } });
    for (const [ext, options] of [['webp', { quality: 30 }], ['avif', { quality: 60 }]]) {
      const { size: bytes } = await image.clone().toFormat(ext, options).toFile(path.join(dir, `home-hero-${size}.${ext}`));
      if (bytes <= 4096) throw new Error(`home-hero-${size}.${ext} would be inlined (${bytes} bytes)`);
    }
  }
})().catch((error) => { console.error(error); process.exit(1); });
