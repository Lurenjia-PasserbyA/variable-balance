import { describe, expect, it } from 'vitest';
import {
  decodeChallenge,
  encodeChallenge,
  formatTime,
  isBetterRecord,
  normalizeSave,
  parseImportedSave,
  SAVE_VERSION,
} from './save';
import type { BestRecord, GameAction } from '../types';

function toB64(text: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin);
}

const record = (over: Partial<BestRecord> = {}): BestRecord => ({
  levelId: 'L01',
  score: 1000,
  stars: 3,
  moves: 1,
  timeMs: 5000,
  completedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});

describe('challenge code', () => {
  it('round-trips an ordered action list with unicode-safe payload', () => {
    const actions: GameAction[] = [
      { type: 'pick_up', item: 'sw5' },
      { type: 'place_pan', side: 'right' },
      { type: 'cycle_console_mode' },
      { type: 'set_repeat', repeat: 4 },
      { type: 'weigh', left: [0, 1], right: [2] },
      { type: 'guess', index: 5 },
    ];
    const code = encodeChallenge(actions);
    expect(code.startsWith('VB1-')).toBe(true);
    const decoded = decodeChallenge(code);
    expect(decoded.v).toBe(1);
    expect(decoded.actions).toEqual(actions);
  });

  it('rejects a code with the wrong prefix', () => {
    expect(() => decodeChallenge('SV1-abc')).toThrow(/VB1-/);
  });

  it('rejects broken payloads and unsupported versions', () => {
    const invalid = `VB1-${toB64(JSON.stringify({ v: 2, actions: [] }))}`;
    expect(() => decodeChallenge(invalid)).toThrow(/版本/);
    const badAction = `VB1-${toB64(JSON.stringify({ v: 1, actions: [{ nope: true }] }))}`;
    expect(() => decodeChallenge(badAction)).toThrow(/无效动作/);
    expect(() => decodeChallenge('VB1-%%%')).toThrow();
  });
});

describe('best record comparison', () => {
  it('prefers higher score, then more stars, fewer moves, faster time', () => {
    expect(isBetterRecord(record(), undefined)).toBe(true);
    expect(isBetterRecord(record({ score: 900 }), record({ score: 1000 }))).toBe(false);
    expect(isBetterRecord(record({ score: 1000, stars: 3 }), record({ score: 1000, stars: 2 }))).toBe(true);
    expect(isBetterRecord(record({ moves: 1 }), record({ moves: 2 }))).toBe(true);
    expect(isBetterRecord(record({ moves: 3 }), record({ moves: 2 }))).toBe(false);
    expect(isBetterRecord(record({ timeMs: 4000 }), record({ timeMs: 5000 }))).toBe(true);
  });
});

describe('save normalization', () => {
  it('fills defaults from garbage input', () => {
    const save = normalizeSave(null);
    expect(save.version).toBe(SAVE_VERSION);
    expect(save.records).toEqual({});
    expect(save.designs).toEqual([]);
    expect(save.settings.fov).toBeGreaterThanOrEqual(60);
  });

  it('clamps out-of-range values and keeps valid records', () => {
    const save = normalizeSave({
      records: {
        L01: { score: 99999, stars: 99, moves: -3, timeMs: 1e12 },
        bad: null,
      },
      settings: { sensitivity: 99, fov: 10, invertY: true, auxiliary: 1 },
      designs: [{ name: 'x'.repeat(80), code: 'VB1-aaa' }, { name: 'missing code' }],
    });
    expect(save.records.L01.score).toBe(1000);
    expect(save.records.L01.stars).toBe(3);
    expect(save.records.L01.moves).toBe(0);
    expect(save.records.L01.timeMs).toBe(86_400_000);
    expect(save.settings.sensitivity).toBe(2.5);
    expect(save.settings.fov).toBe(60);
    expect(save.settings.invertY).toBe(true);
    expect(save.settings.auxiliary).toBe(true);
    expect(save.designs).toHaveLength(1);
    expect(save.designs[0].name).toHaveLength(40);
  });

  it('parses imported save files and rejects other versions', () => {
    const save = normalizeSave({ records: { L01: record() } });
    expect(parseImportedSave(JSON.stringify(save)).records.L01.score).toBe(1000);
    expect(() => parseImportedSave(JSON.stringify({ ...save, version: 2 }))).toThrow(/version 1/);
    expect(() => parseImportedSave('[]')).toThrow(/version 1/);
  });
});

describe('formatTime', () => {
  it('formats minutes and tenths of seconds', () => {
    expect(formatTime(0)).toBe('0:00.0');
    expect(formatTime(5240)).toBe('0:05.2');
    expect(formatTime(65_499)).toBe('1:05.4');
    expect(formatTime(-5)).toBe('0:00.0');
  });
});