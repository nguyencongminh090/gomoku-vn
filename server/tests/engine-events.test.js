'use strict';
const { readInfo } = require('../engine/EngineEvent');
const { buildAnalysis } = require('../engine/purposes/Purpose');
const { info, move } = require('./fixtures/engine/events');

const frame = (fields = {}, side = 'white') => readInfo(info({ ...fields, sideToMove: side }), 15, side.toUpperCase());

test('white-to-move: Black view, deduplicated terminal cell, visits and total NPS', () => {
  const e = frame({ pv: [{ x: 6, y: 7 }, { x: 6, y: 7 }] });
  expect(e.evalBlack.cp).toBe(92);
  expect(e.evalBlack.winrate).toBeCloseTo(0.668224);
  expect(e.line).toEqual([{ x: 6, y: 7 }]);
  expect(e).toMatchObject({ nodes: 1194, totalNodes: 3303, nps: 1101000 });
  expect(frame({ winrate: undefined }).winrate).toBeCloseTo(0.331776, 4);
});

test('mate-black-to-move: exact mate and zero elapsed time', () => {
  const e = frame({ score: { kind: 'mateIn', value: 3 }, winrate: 1, elapsedMs: 0 }, 'black');
  expect(e).toMatchObject({ eval: { raw: '+M3' }, evalBlack: { mateIn: 3, winrate: 1 }, nps: null });
});

test.each([['mateUnknown', '+M*', '-M*'], ['matedUnknown', '-M*', '+M*']])('unknown distance %s', (kind, raw, black) => {
  const e = frame({ score: { kind }, winrate: undefined });
  expect(e.eval).toMatchObject({ raw, mateIn: null });
  expect(e.evalBlack.mateUnknown).toBe(black);
});

test('wall-portal-style1: keep four complete ranks at depth 7 when depth 8 stops after rank 3', () => {
  const iter = (depth, scores) => scores.map((value, i) => frame({ depth, pvCount: 4, rank: i + 1, score: { kind: 'eval', value } }, 'black'));
  const a = buildAnalysis([...iter(6, [96, 68, 65, 54]), ...iter(7, [96, 68, 65, 54]),
    ...iter(8, [105, 68, 63]), move(8, 6)], { stm: 'BLACK' });
  expect(a.pvs.map((v) => v.evalBlack.cp)).toEqual([96, 68, 65, 54]);
  expect(a.best.depth).toBe(7);
  expect(a.best.history).toEqual([{ depth: 6, eval: '96' }]);
  expect(a.played).toEqual({ x: 8, y: 6 });
});

test('error-and-block: a desync fails the current job before a later best move', async () => {
  const { ClientWasmTransport, EngineService } = require('../engine');
  const t = new ClientWasmTransport({ leaseId: 'L', emit: () => {} });
  t.setReady();
  const job = new EngineService({ transport: t }).submit('analysis', { state: { boardSize: 15, moves: [] } });
  await Promise.resolve();
  const id = t.inFlight;
  t.deliverError(id, 'ENGINE_DESYNC');
  expect(await job).toMatchObject({ ok: false, code: 'ENGINE_DESYNC' });
  expect(t.deliverDone(id, { x: 1, y: 1 })).toBe('stale');
});
