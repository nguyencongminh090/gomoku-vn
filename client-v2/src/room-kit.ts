/**
 * room-kit.ts — the v1 modules only the room needs (Renju rules and openings, sounds, chat text, profanity filter).
 * Imported by pages/room.tsx, so they ride in the room chunk and the shell stays small (#589); it hands them to
 * room-store, which runs before any room page exists and works without them until then (no board, no sound).
 */
import RenjuModule from '@shared/js/renju.js';
import RenjuOpeningUIModule from '@shared/js/renju-opening-ui.js';
import EscapeUtilsModule from '@shared/js/escape-utils.js';
import AudioManagerModule from '@shared/js/audio-manager.js';
import { installKit } from './room-store';
import type { AudioApi, RenjuApi, RenjuOpeningUIApi } from './types';

const w = window as any;

export const Renju = RenjuModule as unknown as RenjuApi;
export const RenjuOpeningUI = RenjuOpeningUIModule as unknown as RenjuOpeningUIApi;
export const decodeChatText = (EscapeUtilsModule as unknown as { decodeChatText(s: string): string }).decodeChatText;

/** v1's AudioManager (one per page: it binds the autoplay unlock). Its move sample URL is page-relative; v2 lives under /v2/. */
export const audio: AudioApi | null = w.audioManager ?? null;
const AudioCtor = AudioManagerModule ?? w.audioManager?.constructor;
if (AudioCtor && typeof AudioCtor.MOVE_SAMPLE_URL === 'string' && !AudioCtor.MOVE_SAMPLE_URL.startsWith('/')) {
  AudioCtor.MOVE_SAMPLE_URL = '/' + AudioCtor.MOVE_SAMPLE_URL;
}

/** client/js/qrcode-generator.js (UMD): fetched when the QR dialog is first opened. */
export async function qrSvg(text: string): Promise<string> {
  const m: any = await import('@shared/js/qrcode-generator.js');
  const qr = (m.default ?? w.qrcode)(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 4, scalable: true });
}

/** client/js/profanity-filter.js (39 KB): fetched the first time the chat box gets focus, as v1 does. */
let filter: Promise<{ filterMessage(s: string): string } | null> | null = null;
export function loadProfanityFilter(): Promise<{ filterMessage(s: string): string } | null> {
  filter ??= import('@shared/js/profanity-filter.js').then((m: any) => {
    const f = m.default ?? w.ProfanityFilter;
    return typeof f?.filterMessage === 'function' ? f : null; // a broken interop must not make sending throw
  }, () => null);
  return filter;
}

installKit({ Renju, RenjuOpeningUI, audio, loadProfanityFilter });
