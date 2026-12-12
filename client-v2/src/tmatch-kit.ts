/**
 * tmatch-kit.ts — lazy v1 modules used by tournament-match.tsx (Renju, openings, sounds, coords, chat decode).
 * Rides in the tournament-match chunk so the entry shell stays small (#589).
 */
import RenjuModule from '@shared/js/renju.js';
import RenjuOpeningUIModule from '@shared/js/renju-opening-ui.js';
import EscapeUtilsModule from '@shared/js/escape-utils.js';
import AudioManagerModule from '@shared/js/audio-manager.js';
import CoordsModule from '@shared/js/coords.js';
import { installTMatchKit } from './tmatch-store';
import type { AudioApi, RenjuApi, RenjuOpeningUIApi } from './types';

const w = window as any;

export const Renju = RenjuModule as unknown as RenjuApi;
export const RenjuOpeningUI = RenjuOpeningUIModule as unknown as RenjuOpeningUIApi;
export const decodeChatText = (EscapeUtilsModule as unknown as { decodeChatText(s: string): string }).decodeChatText;
export const Coords = CoordsModule as unknown as { label(x: number, y: number, size: number): string };

export const audio: AudioApi | null = w.audioManager ?? null;
const AudioCtor = AudioManagerModule ?? w.audioManager?.constructor;
if (AudioCtor && typeof AudioCtor.MOVE_SAMPLE_URL === 'string' && !AudioCtor.MOVE_SAMPLE_URL.startsWith('/')) {
  AudioCtor.MOVE_SAMPLE_URL = '/' + AudioCtor.MOVE_SAMPLE_URL;
}

installTMatchKit({ Renju, RenjuOpeningUI, audio, Coords });
