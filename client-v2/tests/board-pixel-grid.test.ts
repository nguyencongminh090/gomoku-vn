/**
 * Board grid lines must all be the same thickness. With shape-rendering crispEdges that only holds when the
 * cell pitch, the margin and the whole board are whole device pixels (and the corner sits on a pixel).
 * Real rendering was checked in Chrome (stone theme, dpr 1.75 drew some lines 2 px); jsdom checks the arithmetic.
 */
import { afterEach, expect, test, vi } from 'vitest';
import src from '../src/shared/js/board.js?raw';

(0, eval)(src);
const BoardRenderer = (window as any).BoardRenderer;
const BoardPrefs = (window as any).BoardPrefs;
const P = 40;
const near = (v: number) => Math.abs(v - Math.round(v)) < 1e-6;

function make(width: number, dpr: number, theme: 'paper' | 'stone', coords: 'edge' | 'cell', tightPhoneEdges = false, boardSize = 19) {
  Object.defineProperty(window, 'devicePixelRatio', { value: dpr, configurable: true });
  document.body.innerHTML = '<div id="h"><svg id="s"></svg></div>';
  const host = document.getElementById('h')!;
  Object.defineProperty(host, 'clientWidth', { value: width, configurable: true });
  Object.defineProperty(host, 'clientHeight', { value: 0, configurable: true });
  host.getBoundingClientRect = () => ({ top: 10.37, left: 76.91, width, height: 0 }) as DOMRect;
  const svg = document.getElementById('s') as unknown as SVGSVGElement;
  svg.getBoundingClientRect = () => ({ top: 10.37, left: 76.91, width: 700, height: 700 }) as DOMRect;
  const prefs = Object.assign({}, BoardPrefs.get(), { theme, coords });
  const r = new BoardRenderer(svg, { boardSize, prefs, tightPhoneEdges });
  r.setState({ boardSize, board: Array.from({ length: boardSize }, () => Array(boardSize).fill(0)), interactive: false });
  r.resize();
  return { r, svg };
}

afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ''; });

for (const dpr of [1, 1.25, 1.5, 1.75, 2, 3]) {
  for (const width of [640, 745, 766, 1003]) {
    for (const theme of ['paper', 'stone'] as const) {
      test(`dpr ${dpr}, width ${width}, ${theme}: margin, pitch and board are whole device px`, () => {
        const { r } = make(width, dpr, theme, 'edge');
        const q = r._q;
        expect(q).toBeGreaterThanOrEqual(8);
        const g = r.geo;
        expect(near((g.m * q) / P)).toBe(true); // first grid line starts on a pixel
        expect(near((g.VW * q) / P)).toBe(true);
        expect(near(r.cssSize * dpr)).toBe(true);
        expect(r.cssSize).toBeLessThanOrEqual(width + 1e-6); // snapping never overflows the container
      });
    }
  }
}

test('the SVG corner is nudged onto a device pixel', () => {
  const { svg } = make(745, 1.75, 'stone', 'edge');
  const m = /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/.exec(svg.style.transform);
  expect(m).not.toBeNull();
  expect(near((76.91 + Number(m![1])) * 1.75)).toBe(true);
  expect(near((10.37 + Number(m![2])) * 1.75)).toBe(true);
});

for (const dpr of [1, 1.5, 2]) {
  for (const theme of ['paper', 'stone'] as const) {
    test(`dpr ${dpr}, ${theme}: every grid line is a rect on whole device px, interior lines all equal`, () => {
      const { r, svg } = make(745, dpr, theme, 'edge');
      const q = r._q, u = P / q;
      const rects = [...svg.querySelectorAll('g[fill][shape-rendering="crispEdges"] > rect')] as SVGRectElement[];
      expect(rects.length).toBe(2 * (theme === 'paper' ? 20 : 19));
      const px = (a: string | null) => Number(a) / u;
      for (const e of rects) for (const a of ['x', 'y', 'width', 'height']) expect(near(px(e.getAttribute(a)))).toBe(true);
      const thin = rects.filter((e) => Math.min(px(e.getAttribute('width')), px(e.getAttribute('height'))) === Math.max(1, Math.round(dpr)));
      expect(thin.length).toBe(rects.length - 4); // all but the 4 bold outer lines share one thickness
    });
  }
}

for (const dpr of [1, 1.5, 2]) {
  test(`dpr ${dpr}: late room size changes refit the grid without a container resize`, () => {
    const { r, svg } = make(745, dpr, 'stone', 'edge');
    for (const boardSize of [17, 19]) {
      r.setState({ boardSize, board: Array.from({ length: boardSize }, () => Array(boardSize).fill(0)) });
      const scale = parseFloat(svg.style.width) * dpr / r.geo.VW;
      expect(P * scale).toBeCloseTo(r._q);
      const line = svg.querySelector('g[shape-rendering="crispEdges"] > rect:nth-child(3)')!;
      expect(Number(line.getAttribute('width')) * scale).toBeCloseTo(Math.round(dpr));
    }
  });
}

for (const theme of ['stone', 'paper'] as const) {
  test.each([
    [360, 1, 1], [360, 2, 1], [390, 2.625, 1], [390, 3, 2], [768, 2, 1], [769, 2, 2],
  ])(`${theme}: viewport %i at DPR %f uses %i device px inside the grid`, (width, dpr, expected) => {
    vi.stubGlobal('innerWidth', width);
    const { r, svg } = make(width, dpr, theme, 'edge');
    const scale = parseFloat(svg.style.width) * dpr / r.geo.VW;
    const lines = svg.querySelectorAll<SVGRectElement>('g[shape-rendering="crispEdges"] > rect');
    expect(lines.length).toBe(theme === 'stone' ? 38 : 40);
    lines.forEach((line, i) => {
      const edge = i < 2 || i >= lines.length - 2;
      const thickness = Number(line.getAttribute(i % 2 ? 'height' : 'width')) * scale;
      expect(thickness).toBeCloseTo(edge ? expected * 2 : expected);
    });
  });
}

test('Stone board uses the same solid background as the Room gutters', () => {
  const { svg } = make(745, 1, 'stone', 'edge');
  const layers = [...svg.querySelectorAll(':scope > rect')];
  expect(layers.map(rect => rect.getAttribute('fill'))).toEqual([BoardPrefs.get().stone.bg]);
});

test('phone Room tightens Stone labels without moving taps off the corner cells', () => {
  vi.stubGlobal('innerWidth', 390);
  const normal = make(390, 3, 'stone', 'edge').r;
  const { r, svg } = make(390, 3, 'stone', 'edge', true);
  expect(r.geo.m).toBeLessThan(normal.geo.m * 0.7);
  expect(r._q).toBeGreaterThan(normal._q);
  const rect = svg.getBoundingClientRect();
  const scale = rect.width / r.geo.VW;
  for (const i of [0, 18]) {
    const x = rect.left + r._center(i) * scale;
    const y = rect.top + (r._center(i) - r.geo.vy) * scale;
    expect(r._cellFromClient(x, y)).toEqual({ x: i, y: i });
  }
});

test.each([[320, 1], [390, 3], [504, 2.625]])('Room Paper fills %i px at DPR %f without clipping the frame', (width, dpr) => {
  vi.stubGlobal('innerWidth', width);
  for (const n of [17, 19]) {
    const { r, svg } = make(width, dpr, 'paper', 'edge', true, n);
    const { VW, VH, vy, m } = r.geo;
    const scale = r.cssSize * dpr / VW;
    expect(r.cssSize * dpr).toBeCloseTo(Math.floor(width * dpr));
    const lines = svg.querySelectorAll('g[shape-rendering="crispEdges"] > rect');
    const attr = (el: Element, key: string) => Number(el.getAttribute(key));
    expect(attr(lines.item(0), 'y')).toBeCloseTo(vy);
    expect(attr(lines.item(1), 'x') + attr(lines.item(1), 'width')).toBeCloseTo(VW);
    for (const line of lines) {
      for (const key of ['x', 'y', 'width', 'height']) expect(near(attr(line, key) * scale)).toBe(true);
    }
    const labels = svg.querySelectorAll('text');
    const letter = labels.item(0), number = labels.item(1);
    expect(number.getAttribute('text-anchor')).toBe('start');
    expect(attr(number, 'x') * scale / dpr).toBeCloseTo(1);
    expect(parseFloat(svg.style.height) * dpr / VH).toBeCloseTo(scale);
    expect(vy + VH - attr(letter, 'y')).toBeCloseTo(9 + dpr / scale);
    const gap = (attr(lines.item(0), 'x') - attr(number, 'x') - 1.2 * 18) * scale / dpr;
    expect(gap).toBeGreaterThanOrEqual(3.99);
    const rect = svg.getBoundingClientRect();
    for (const x of [0, n - 1]) for (const y of [0, n - 1]) {
      expect(r._cellFromClient(rect.left + r._center(x) * rect.width / VW,
        rect.top + (r._center(y) - vy) * rect.height / VH)).toEqual({ x, y });
    }
  }
});

test('changing coordinate margins refits a fixed desktop board', () => {
  const { r, svg } = make(872, 1, 'paper', 'cell', true);
  r.setPrefs({ ...r.prefs, coords: 'edge' });
  expect(parseFloat(svg.style.width) * P / r.geo.VW).toBeCloseTo(r._q);
});

test('a fixed host follows successive resolution changes and stops on destroy', () => {
  const queries = new Map<string, EventTarget>();
  vi.stubGlobal('matchMedia', (query: string) => {
    const target = new EventTarget();
    queries.set(query, target);
    return target;
  });
  const { r, svg } = make(872, 1.25, 'paper', 'edge', true);
  for (const dpr of [1, 0.8, 1.5]) {
    const query = queries.get(`(resolution: ${r._dpr}dppx)`)!;
    Object.defineProperty(window, 'devicePixelRatio', { value: dpr, configurable: true });
    query.dispatchEvent(new Event('change'));
    const line = svg.querySelector('g[shape-rendering] > rect:nth-child(3)')!;
    expect(Number(line.getAttribute('width')) * parseFloat(svg.style.width) * dpr / r.geo.VW)
      .toBeCloseTo(Math.max(1, Math.round(dpr)));
  }
  r.destroy();
  const resize = vi.spyOn(r, 'resize');
  Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true });
  queries.get('(resolution: 1.5dppx)')!.dispatchEvent(new Event('change'));
  expect(resize).not.toHaveBeenCalled();
});

test('a state update recovers a missed resolution event without refitting every move', () => {
  const { r } = make(872, 1, 'paper', 'edge', true);
  const resize = vi.spyOn(r, 'resize');
  Object.defineProperty(window, 'devicePixelRatio', { value: 0.8, configurable: true });
  r.setState({});
  expect(r._dpr).toBe(0.8);
  r.setState({});
  expect(resize).toHaveBeenCalledTimes(1);
  r.destroy();
});
