import { expect, test } from '@playwright/test';

// Render locally. A DOM count can't detect a rectangle rasterized to zero pixels.
for (const width of [767, 770]) {
  test(`Paper 19×19 keeps all grid lines in a ${width}×${width + 1} flex host`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width, height: width + 4 }, deviceScaleFactor: 1 });
    try {
      await page.setContent(`<body class="arena-room" style="margin:0">
        <div class="board-canvas-wrap" style="width:${width}px;height:${width + 1}px"><svg></svg></div>`);
      for (const file of ['game', 'room-arena']) {
        await page.addStyleTag({ path: `client-v2/src/shared/css/${file}.css` });
      }
      await page.addScriptTag({ path: 'client-v2/src/shared/js/board.js' });
      const grid = await page.evaluate(() => {
        const { BoardRenderer, BoardPrefs } = window as any;
        const board = new BoardRenderer(document.querySelector('svg'), {
          boardSize: 19, tightPhoneEdges: true, prefs: { ...BoardPrefs.get(), theme: 'paper', coords: 'edge' },
        });
        board.setState({ board: Array.from({ length: 19 }, () => Array(19).fill(0)) });
        board.resize();
        return document.querySelector('g[shape-rendering] rect')!.getBoundingClientRect().toJSON();
      });
      const png = (await page.screenshot()).toString('base64');
      const counts = await page.evaluate(async ({ png, grid }) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + png;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        // Scan between intersections, one half-cell inside the top and left borders.
        return [true, false].map(horizontal => {
          const mid = Math.round(grid.height / 38);
          const strip = horizontal
            ? ctx.getImageData(grid.left, grid.top + mid, Math.ceil(grid.height), 1)
            : ctx.getImageData(grid.left + mid, grid.top, 1, Math.ceil(grid.height));
          let runs = 0;
          for (let i = 0; i < strip.data.length; i += 4) {
            if (strip.data[i] < 235 && (!i || strip.data[i - 4] >= 235)) runs++;
          }
          return runs;
        });
      }, { png, grid });
      expect(counts).toEqual([20, 20]);
    } finally {
      await page.close();
    }
  });
}
