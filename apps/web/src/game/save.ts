import type { BestRecord, GameAction, SaveData, SandboxChallenge, SandboxDesign, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';

export const STORAGE_KEY = 'vb-save-v1';
export const SAVE_VERSION = 1;

export function defaultSave(): SaveData {
  return { version: SAVE_VERSION, records: {}, settings: { ...DEFAULT_SETTINGS }, designs: [] };
}

export function loadSave(): SaveData {
  try {
    if (typeof localStorage === 'undefined') return defaultSave();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultSave();
    return normalizeSave(JSON.parse(raw));
  } catch {
    return defaultSave();
  }
}

export function persistSave(save: SaveData): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Storage may be blocked (private mode); the session still works in memory.
  }
}

export function normalizeSave(input: unknown): SaveData {
  const base = defaultSave();
  if (!input || typeof input !== 'object') return base;
  const obj = input as Partial<SaveData>;
  const records: Record<string, BestRecord> = {};
  if (obj.records && typeof obj.records === 'object') {
    for (const [id, value] of Object.entries(obj.records)) {
      if (!value || typeof value !== 'object') continue;
      const r = value as Partial<BestRecord>;
      records[id] = {
        levelId: typeof r.levelId === 'string' ? r.levelId : id,
        score: clampNumber(r.score, 0, 1000, 0),
        stars: clampNumber(r.stars, 0, 3, 0),
        moves: clampNumber(r.moves, 0, 9999, 0),
        timeMs: clampNumber(r.timeMs, 0, 86_400_000, 0),
        completedAt: typeof r.completedAt === 'string' ? r.completedAt : new Date().toISOString(),
      };
    }
  }
  const settings: Settings = { ...DEFAULT_SETTINGS };
  if (obj.settings && typeof obj.settings === 'object') {
    const s = obj.settings as Partial<Settings>;
    settings.sensitivity = clampNumber(s.sensitivity, 0.4, 2.5, DEFAULT_SETTINGS.sensitivity);
    settings.fov = clampNumber(s.fov, 60, 95, DEFAULT_SETTINGS.fov);
    settings.invertY = Boolean(s.invertY);
    settings.reduceMotion = Boolean(s.reduceMotion);
    settings.lowGraphics = Boolean(s.lowGraphics);
    settings.auxiliary = Boolean(s.auxiliary);
  }
  const designs: SandboxDesign[] = [];
  if (Array.isArray(obj.designs)) {
    for (const d of obj.designs) {
      if (!d || typeof d !== 'object') continue;
      const x = d as Partial<SandboxDesign>;
      if (typeof x.code !== 'string' || typeof x.name !== 'string') continue;
      designs.push({
        id: typeof x.id === 'string' ? x.id : `design-${designs.length + 1}`,
        name: x.name.slice(0, 40) || '未命名方案',
        code: x.code,
        updatedAt: typeof x.updatedAt === 'string' ? x.updatedAt : new Date().toISOString(),
      });
    }
  }
  return { version: SAVE_VERSION, records, settings, designs };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

export function isBetterRecord(next: BestRecord, prev: BestRecord | undefined): boolean {
  if (!prev) return true;
  if (next.score !== prev.score) return next.score > prev.score;
  if (next.stars !== prev.stars) return next.stars > prev.stars;
  if (next.moves !== prev.moves) return next.moves < prev.moves;
  return next.timeMs < prev.timeMs;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Challenge code = `VB1-` + base64(JSON). The payload is an ordered action list replayed on a fresh sandbox. */
export function encodeChallenge(actions: GameAction[]): string {
  const payload: SandboxChallenge = { v: 1, actions };
  return `VB1-${utf8ToBase64(JSON.stringify(payload))}`;
}

export function decodeChallenge(code: string): SandboxChallenge {
  const cleaned = code.trim().replace(/\s+/g, '');
  if (!cleaned.startsWith('VB1-')) throw new Error('挑战码应以 VB1- 开头');
  const json = base64ToUtf8(cleaned.slice(4));
  const parsed = JSON.parse(json) as Partial<SandboxChallenge>;
  if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.actions)) {
    throw new Error('挑战码内容不完整或版本不支持');
  }
  const actions = parsed.actions.filter(
    (a): a is GameAction => Boolean(a && typeof a === 'object' && typeof (a as { type?: unknown }).type === 'string'),
  );
  if (actions.length !== parsed.actions.length) throw new Error('挑战码包含无效动作');
  return { v: 1, actions };
}

export function exportSaveJson(save: SaveData): string {
  return JSON.stringify(save, null, 2);
}

export function parseImportedSave(json: string): SaveData {
  const parsed = JSON.parse(json) as unknown;
  if (!parsed || typeof parsed !== 'object') throw new Error('存档文件不是合法 JSON 对象');
  const obj = parsed as Partial<SaveData>;
  if (obj.version !== 1) throw new Error('只支持 version 1 的存档文件');
  return normalizeSave(parsed);
}

export function downloadText(filename: string, text: string, mime = 'application/json'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 100) / 10);
  const minutes = Math.floor(total / 60);
  const seconds = (total % 60).toFixed(1).padStart(4, '0');
  return `${minutes}:${seconds}`;
}