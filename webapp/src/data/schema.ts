// Turn obfuscated rows (tables and server replies) into named objects using the
// generated schema map (scripts/gen_field_maps.py). Values arrive as strings in
// most tables ("i32::str"); numeric types are converted, everything else is kept.
import { SCHEMAS, type Schema } from './schemas.generated.ts';

export type Row = Record<string, unknown>;

const NUMERIC = /^(i|u)(8|16|32|64)(::str)?$|^f(32|64)(::str)?$/;

export function schema(name: string): Schema {
  const s = SCHEMAS[name];
  if (!s) throw new Error(`unknown schema ${name}`);
  return s;
}

// Nested schema references: "Type", "[Type]", "[Type]::size(1)".
const NESTED = /^(\[)?(\w+)\]?(?:::size\(\d+\))?$/;

function convert(value: unknown, type: string): unknown {
  if (NUMERIC.test(type) && typeof value === 'string' && value !== '') {
    const n = Number(value);
    return Number.isNaN(n) ? value : n;
  }
  const m = NESTED.exec(type);
  if (m && SCHEMAS[m[2]!] && value && typeof value === 'object') {
    const name = m[2]!;
    if (Array.isArray(value)) return value.map((v) => (v && typeof v === 'object' ? decode(v as Row, name) : v));
    return decode(value as Row, name);
  }
  return value;
}

/** Decode one row. Unknown keys are kept under `_raw` for debugging. */
export function decode<T = Row>(row: Row, schemaName: string): T {
  const s = schema(schemaName);
  const out: Row = {};
  const known = new Set<string>();
  for (const [field, [key, type]] of Object.entries(s.fields)) {
    if (key in row) {
      out[field] = convert(row[key], type);
      known.add(key);
    }
  }
  const extra = Object.keys(row).filter((k) => !known.has(k));
  if (extra.length) out._raw = Object.fromEntries(extra.map((k) => [k, row[k]]));
  return out as T;
}

export function decodeAll<T = Row>(rows: Row[], schemaName: string): T[] {
  return rows.map((r) => decode<T>(r, schemaName));
}

/** Encode a named object back into obfuscated keys (for requests). */
export function encode(obj: Row, schemaName: string): Row {
  const s = schema(schemaName);
  const out: Row = {};
  for (const [field, value] of Object.entries(obj)) {
    const spec = s.fields[field];
    if (!spec) throw new Error(`${schemaName} has no field ${field}`);
    const [key, type] = spec;
    out[key] = type.endsWith('::str') && typeof value === 'number' ? String(value) : value;
  }
  return out;
}
