// node tools/pack.cjs <dir with still-*.png>   PNG master to WebP. Masters are not kept: render.cjs makes them again in 20 s.
const sharp = require('sharp'), path = require('node:path'), out = path.resolve(__dirname, '../assets')
;(async () => { for (const m of ['light', 'dark']) for (const w of [2880, 1600]) { const r = await sharp(`${process.argv[2]}/still-${m}.png`).resize(w).webp({ quality: m === 'dark' ? 88 : 84, smartSubsample: true }).toFile(`${out}/still-${m}-${w}.webp`); console.log(m, w, (r.size / 1024).toFixed(0) + ' KB') } })()
