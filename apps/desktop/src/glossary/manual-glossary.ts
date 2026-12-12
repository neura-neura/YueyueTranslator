import { isTauri } from "@tauri-apps/api/core";
import { load } from "@tauri-apps/plugin-store";

export interface ManualTerm {
  id: string;
  term: string;
  language: string;
  note: string;
}

const file = "manual-glossary.json";
const key = "entries";

export function filterTerms(entries: ManualTerm[], language: string, query: string): ManualTerm[] {
  const needle = query.trim().normalize("NFKC").toLowerCase();
  return entries.filter((entry) => (!language || entry.language === language)
    && [entry.term, entry.note].some((value) => value.normalize("NFKC").toLowerCase().includes(needle)));
}

export async function readTerms(): Promise<ManualTerm[]> {
  const entries: unknown = isTauri()
    ? await (await load(file, { autoSave: false })).get(key)
    : JSON.parse(localStorage.getItem(file) ?? "[]");
  if (entries === null || entries === undefined) return [];
  if (!Array.isArray(entries) || !entries.every(isTerm)) throw new Error("Invalid manual glossary");
  return entries;
}

function isTerm(value: unknown): value is ManualTerm {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<ManualTerm>;
  return typeof entry.id === "string" && typeof entry.term === "string"
    && typeof entry.language === "string" && typeof entry.note === "string";
}

export async function saveTerms(entries: ManualTerm[]): Promise<void> {
  if (!isTauri()) {
    localStorage.setItem(file, JSON.stringify(entries));
    return;
  }
  const store = await load(file, { autoSave: false });
  const previous = await store.get<ManualTerm[]>(key);
  await store.set(key, entries);
  try {
    await store.save();
  } catch (error) {
    if (previous) await store.set(key, previous);
    else await store.delete(key);
    throw error;
  }
}
