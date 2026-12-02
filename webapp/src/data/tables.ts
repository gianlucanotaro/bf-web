// Client tables, built by scripts/build_webdata.py into /data/<table>.json.
// Loaded lazily and cached; decoded with the matching schema.
import { decodeAll, type Row } from './schema.ts';

interface TableFile { table: string; file_key: string; version: number; rows: Row[] }
export interface IndexEntry { file: string; version: number; rows: number }

const BASE = `${import.meta.env?.BASE_URL ?? '/'}data/`;
const cache = new Map<string, Promise<unknown[]>>();
let indexPromise: Promise<Record<string, IndexEntry>> | undefined;

type JsonSource = (url: string) => Promise<unknown>;
let source: JsonSource = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
};
/** Tests (Node) can read the built files from disk instead of fetching. */
export function setTableSource(fn: JsonSource) { source = fn; cache.clear(); indexPromise = undefined; }

async function getJson<T>(url: string): Promise<T> {
  return (await source(url)) as T;
}

export function tableIndex(): Promise<Record<string, IndexEntry>> {
  indexPromise ??= getJson<Record<string, IndexEntry>>(`${BASE}index.json`);
  return indexPromise;
}

/** Load a client table (e.g. 'F_UNIT_MST') decoded with a schema (e.g. 'UnitMst'). */
export function loadTable<T = Row>(table: string, schemaName: string): Promise<T[]> {
  const id = `${table}:${schemaName}`;
  let p = cache.get(id);
  if (!p) {
    p = (async () => {
      const idx = await tableIndex();
      const entry = idx[table];
      if (!entry) throw new Error(`table ${table} not built (run scripts/build_webdata.py)`);
      const file = await getJson<TableFile>(`${BASE}${entry.file}`);
      return decodeAll<T>(file.rows, schemaName);
    })();
    cache.set(id, p);
  }
  return p as Promise<T[]>;
}

/** Load a table keyed by one of its fields. */
export async function tableMap<T extends Row, K extends keyof T>(
  table: string, schemaName: string, key: K,
): Promise<Map<T[K], T>> {
  const rows = await loadTable<T>(table, schemaName);
  return new Map(rows.map((r) => [r[key], r]));
}
