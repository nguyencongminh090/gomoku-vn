'use strict';
// Reads the declared linear memory (initial/max pages) from a wasm binary: gomo.wasm exports no HEAP views, so the
// heap cannot be sampled from the Worker. Prints JSON.
const fs = require('fs');
function leb(b, o) { let r = 0, s = 0, x; do { x = b[o.i++]; r |= (x & 0x7f) << s; s += 7; } while (x & 0x80); return r >>> 0; }
function memory(file) {
  const b = fs.readFileSync(file); const o = { i: 8 };
  while (o.i < b.length) {
    const id = b[o.i++]; const size = leb(b, o); const end = o.i + size;
    if (id === 5) { const n = leb(b, o); const flags = leb(b, o); const min = leb(b, o); const max = flags & 1 ? leb(b, o) : null; return { count: n, minPages: min, maxPages: max, minBytes: min * 65536 }; }
    if (id === 2) { // imports: memory may be imported
      const n = leb(b, o);
      for (let k = 0; k < n; k++) { const ml = leb(b, o); o.i += ml; const fl = leb(b, o); o.i += fl; const kind = b[o.i++];
        if (kind === 0) leb(b, o); else if (kind === 1) { o.i++; const f = leb(b, o); leb(b, o); if (f & 1) leb(b, o); } else if (kind === 2) { const f = leb(b, o); const min = leb(b, o); const max = f & 1 ? leb(b, o) : null; return { imported: true, minPages: min, maxPages: max, minBytes: min * 65536 }; } else leb(b, o); }
    }
    o.i = end;
  }
  return null;
}
module.exports = { memory };
if (require.main === module) console.log(JSON.stringify(memory(process.argv[2] || `${__dirname}/vendor/gomo.wasm`)));
