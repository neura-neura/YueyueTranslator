import { isTauri } from "@tauri-apps/api/core";
import {
  COMPACT_WINDOW_MIN_WIDTH,
  COMPACT_WINDOW_SIZE,
  clampCompactWindowHeight,
  readCompactWindowPosition,
  type CompactWindowPosition,
} from "./compact-mode.ts";

export interface CompactRestorePreferences {
  rememberPosition: boolean;
  rememberSize: boolean;
  rememberBackground: boolean;
  lockOnEntry: boolean;
}

export interface CompactWindowState {
  position: CompactWindowPosition | null;
  size: { width: number; height: number };
  background: { transparent: boolean; opacity: number };
}

export const DEFAULT_COMPACT_RESTORE_PREFERENCES: CompactRestorePreferences = {
  rememberPosition: true,
  rememberSize: true,
  rememberBackground: true,
  lockOnEntry: false,
};

export const DEFAULT_COMPACT_WINDOW_STATE: CompactWindowState = {
  position: null,
  size: { ...COMPACT_WINDOW_SIZE },
  background: { transparent: false, opacity: 100 },
};

const RESTORE_KEY = "vrcs.compact-restore.v1";
const STATE_KEY = "vrcs.compact-window-state.v1";
const STORE_FILE = "compact-window.json";
let pending = new Map<string, unknown>();
let timer: ReturnType<typeof setTimeout> | undefined;
let saveQueue = Promise.resolve();

function localValue(key: string): unknown {
  try { return JSON.parse(globalThis.localStorage?.getItem(key) ?? "null"); }
  catch { return null; }
}

function cacheValue(key: string, value: unknown) {
  try { globalThis.localStorage?.setItem(key, JSON.stringify(value)); }
  catch { /* The native store is also available in the desktop app. */ }
}

async function loadValue(key: string): Promise<unknown> {
  const value = localValue(key);
  if (value !== null || !isTauri()) return value;
  try {
    const { load } = await import("@tauri-apps/plugin-store");
    const store = await load(STORE_FILE, { autoSave: false });
    const saved = await store.get(key);
    if (saved != null) cacheValue(key, saved);
    return saved ?? null;
  } catch {
    return null;
  }
}

export function flushCompactWindowPreferences(): Promise<void> {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  if (!pending.size) return saveQueue;
  const batch = pending;
  pending = new Map();
  saveQueue = saveQueue.catch(() => undefined).then(async () => {
    try {
      const { load } = await import("@tauri-apps/plugin-store");
      const store = await load(STORE_FILE, { autoSave: false });
      for (const [key, value] of batch) await store.set(key, value);
      await store.save();
    } catch {
      // The synchronous browser copy remains available.
    }
  });
  return saveQueue;
}

function saveValue(key: string, value: unknown) {
  cacheValue(key, value);
  if (!isTauri()) return;
  pending.set(key, value);
  if (timer !== undefined) clearTimeout(timer);
  timer = setTimeout(() => { void flushCompactWindowPreferences(); }, 150);
}

export function normalizeCompactRestorePreferences(raw: unknown): CompactRestorePreferences {
  const value = raw as Partial<CompactRestorePreferences> | null;
  return {
    rememberPosition: value?.rememberPosition !== false,
    rememberSize: value?.rememberSize !== false,
    rememberBackground: value?.rememberBackground !== false,
    lockOnEntry: value?.lockOnEntry === true,
  };
}

export async function loadCompactRestorePreferences(): Promise<CompactRestorePreferences> {
  return normalizeCompactRestorePreferences(await loadValue(RESTORE_KEY));
}

export function saveCompactRestorePreferences(value: CompactRestorePreferences): void {
  saveValue(RESTORE_KEY, value);
}

export function normalizeCompactWindowState(raw: unknown): CompactWindowState {
  const value = raw as Partial<CompactWindowState> | null;
  const position = value?.position;
  const size = value?.size;
  const background = value?.background;
  return {
    position: position && Number.isSafeInteger(position.x) && Number.isSafeInteger(position.y)
      ? { x: position.x, y: position.y } : null,
    size: {
      width: size && Number.isFinite(size.width) ? Math.min(16384, Math.max(COMPACT_WINDOW_MIN_WIDTH, Math.round(size.width))) : COMPACT_WINDOW_SIZE.width,
      height: size && Number.isFinite(size.height) ? clampCompactWindowHeight(size.height) : COMPACT_WINDOW_SIZE.height,
    },
    background: {
      transparent: background?.transparent === true,
      opacity: background && Number.isFinite(background.opacity) ? Math.min(100, Math.max(0, Math.round(background.opacity))) : 100,
    },
  };
}

export async function loadCompactWindowState(): Promise<CompactWindowState> {
  const raw = await loadValue(STATE_KEY);
  const state = normalizeCompactWindowState(raw);
  if (raw === null) state.position = readCompactWindowPosition();
  return state;
}

export function saveCompactWindowState(value: CompactWindowState): void {
  saveValue(STATE_KEY, normalizeCompactWindowState(value));
}
