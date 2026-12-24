// @ts-nocheck -- ported from v1 jsdom JS (client/tests/audio-volume.test.js, #672)
/** Per-kind sound volume (move / tick / message), the settings-panel slider and the recorded move click. */
import { describe, expect, test, vi } from 'vitest';
import AUDIO from '../src/shared/js/audio-manager.js?raw';
import PANEL from '../src/shared/js/settings-panel.js?raw';

function fakeCtx() {
  const gains = [];
  const node = () => ({
    connect() {}, start() {}, stop() {}, buffer: null, type: '',
    frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    gain: { setValueAtTime(v) { gains.push(v); }, linearRampToValueAtTime(v) { gains.push(v); }, exponentialRampToValueAtTime(v) { gains.push(v); } },
  });
  return {
    gains, state: 'running', currentTime: 0, sampleRate: 100, destination: {},
    createOscillator: node, createGain: node, createBiquadFilter: node, createBufferSource: node,
    createBuffer: () => ({ getChannelData: () => new Float32Array(2) }),
    resume: () => Promise.resolve(),
  };
}

function load() {
  localStorage.clear();
  (0, eval)(AUDIO);
  const am = window.audioManager;
  am.ctx = fakeCtx();
  return am;
}

describe('AudioManager per-kind volume', () => {
  test('defaults to full, persists, clamps', () => {
    const am = load();
    expect(am.getChannelVolume('tick')).toBe(1);
    am.setChannelVolume('tick', 0.4);
    expect(localStorage.getItem('gomoku_vol_tick')).toBe('0.4');
    am.setChannelVolume('tick', 7);
    expect(am.getChannelVolume('tick')).toBe(1);
    am.setChannelVolume('tick', -3);
    expect(am.getChannelVolume('tick')).toBe(0);
    am.setChannelVolume('bogus', 0.2);
    expect(localStorage.getItem('gomoku_vol_bogus')).toBeNull();
  });

  test('a stored value is restored on construction', () => {
    localStorage.setItem('gomoku_vol_message', '0.25');
    (0, eval)(AUDIO);
    expect(window.audioManager.getChannelVolume('message')).toBe(0.25);
  });

  test('each kind scales only its own sounds; 0 is silent (no ramp-to-zero throw)', () => {
    const am = load();
    am.setChannelVolume('tick', 0);
    am.playTimerTickSound();
    expect(am.ctx.gains).toEqual([]);
    am.playMessageSound();
    expect(am.ctx.gains.length).toBeGreaterThan(0);
    const full = Math.max(...am.ctx.gains);
    am.ctx.gains.length = 0;
    am.setChannelVolume('message', 0.5);
    am.playMessageSound();
    expect(Math.max(...am.ctx.gains)).toBeCloseTo(full / 2, 5);
    am.setChannelVolume('move', 0);
    am.ctx.gains.length = 0;
    am.playMoveSound(false); am.playWinSound(); am.playLoseSound(); am.playInvalidMoveSound();
    expect(am.ctx.gains).toEqual([]);
  });
});

describe('settings-panel volume rows', () => {
  test('slider writes the channel volume and shows the percentage', () => {
    const am = load();
    window.t = (k) => k;
    (0, eval)(PANEL);
    const wrap = window.GvnSettings.volumeSlider('move', 'Move');
    const input = wrap.querySelector('input');
    expect(input.value).toBe('100');
    input.value = '35';
    input.dispatchEvent(new Event('input'));
    expect(am.getChannelVolume('move')).toBeCloseTo(0.35, 5);
    expect(wrap.querySelector('output').textContent).toBe('35%');
    expect(window.GvnSettings.getVolume('move')).toBe(35);
  });
});

describe('recorded move sample', () => {
  test('plays the decoded sample (scaled, lower pitch for opponent) instead of the synth', () => {
    const am = load();
    const played = [];
    const rates = [];
    am.ctx.createBufferSource = () => ({
      connect() {}, start() { played.push(this.buffer); }, buffer: null,
      playbackRate: { setValueAtTime(v) { rates.push(v); } },
    });
    let oscs = 0;
    const mkOsc = am.ctx.createOscillator;
    am.ctx.createOscillator = () => { oscs++; return mkOsc(); };
    const sample = { duration: 0.16 };
    am.moveSample = sample;
    am.setChannelVolume('move', 0.5);
    am.playMoveSound(false);
    am.playMoveSound(true);
    expect(played).toEqual([sample, sample]);
    expect(rates).toEqual([1, 0.88]);
    expect(oscs).toBe(0);
    expect(am.ctx.gains).toEqual([0.5, 0.5]);
    am.setMute(true);
    am.playMoveSound(false);
    expect(played.length).toBe(2);
  });

  test('without a loaded sample the synth plays and a load is attempted once', () => {
    const am = load();
    const calls = [];
    vi.stubGlobal('fetch', (u) => { calls.push(u); return new Promise(() => {}); });
    am.playMoveSound(false);
    am.playMoveSound(false);
    expect(am.ctx.gains.length).toBeGreaterThan(0);
    expect(calls.length).toBe(1);
    expect(calls[0]).toMatch(/^assets\/sounds\/move\.mp3\?v=/);
    vi.unstubAllGlobals();
  });

  test('a failed load leaves the synth and allows a retry', async () => {
    const am = load();
    let n = 0;
    vi.stubGlobal('fetch', () => { n++; return Promise.resolve({ ok: false, status: 404 }); });
    am._loadMoveSample();
    await new Promise((r) => setTimeout(r, 0));
    expect(am.moveSample).toBeFalsy();
    am._loadMoveSample();
    expect(n).toBe(2);
    vi.unstubAllGlobals();
  });
});

describe('move sample asset', () => {
  test('the referenced MP3 exists in public/ and is a real MP3 file', async () => {
    const fs = await import(/* @vite-ignore */ `${'node:fs'}`);
    const rel = load().constructor.MOVE_SAMPLE_URL.split('?')[0];
    expect(rel).toBe('assets/sounds/move.mp3');
    const buf = fs.readFileSync(`../public/${rel}`);
    expect(buf.toString('ascii', 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)).toBe(true);
    expect(buf.length).toBeLessThan(64 * 1024);
  });
});
