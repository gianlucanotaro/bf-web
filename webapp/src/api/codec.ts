export type WireRow = Record<string, unknown>;
type Literal = string | number | boolean;
type Shape =
  | readonly ['scalar', string]
  | readonly ['row', string]
  | readonly ['enum', readonly Literal[]]
  | readonly ['literal', Literal]
  | readonly ['array', Shape, number | null, string | null];
type Field = readonly [name: string, key: string, shape: Shape, optional: boolean];
export type Schemas = Readonly<Record<string, {
  readonly fields: readonly Field[];
  readonly oneOf?: readonly string[];
}>>;

export interface Codec<T> {
  encode(input: T): WireRow;
  decode(input: unknown): T;
}

type Direction = 'encode' | 'decode';

function invalid(path: string, expected: string): never {
  throw new TypeError(`${path}: expected ${expected}`);
}

function isRow(value: unknown): value is WireRow {
  if (typeof value !== 'object' || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

const INTEGER = /^-?\d+$/;
const DECIMAL = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i;

function scalar(type: string, value: unknown, path: string, direction: Direction, separated: boolean) {
  if (type === 'str' || type === 'datetime') {
    if (typeof value !== 'string') invalid(path, 'a string');
    return value;
  }
  if (type.startsWith('bool')) {
    if (direction === 'encode') {
      if (typeof value !== 'boolean') invalid(path, 'a boolean');
      if (type === 'bool::str') return value ? '1' : '0';
      if (type === 'bool::int') return value ? 1 : 0;
      return value;
    }
    if (type === 'bool::str' || (type === 'bool::int' && separated)) {
      if (value === '1' || value === '0') return value === '1';
    } else if (type === 'bool::int') {
      if (value === 1 || value === 0) return value === 1;
    } else {
      if (typeof value === 'boolean') return value;
      if (separated && (value === 'true' || value === 'false')) return value === 'true';
    }
    return invalid(path, type);
  }

  // The server's datetime-unix codec uses a JSON integer, including with ::str.
  const numericType = type.startsWith('datetime-unix') ? 'u64::int' : type;
  const [base, encoding] = numericType.split('::');
  const bits = Number(base!.slice(1));
  const floating = base!.startsWith('f');
  const signed = base!.startsWith('i');
  const asString = encoding === 'str';

  if (bits === 64 && !floating) {
    let decimal: string;
    if (typeof value === 'string' && INTEGER.test(value)) {
      decimal = value;
    } else if (direction === 'decode' && typeof value === 'number' && Number.isSafeInteger(value)) {
      decimal = String(value);
    } else {
      return invalid(path, 'an exact 64-bit integer');
    }
    const integer = BigInt(decimal);
    const limit = 1n << BigInt(signed ? 63 : 64);
    if (integer < (signed ? -limit : 0n) || integer >= limit) invalid(path, base!);
    if (direction === 'decode' || asString || separated) return decimal;
    const number = Number(integer);
    if (!Number.isSafeInteger(number)) invalid(path, 'a safe JSON integer');
    return number;
  }

  const number = direction === 'decode' && typeof value === 'string' && (floating ? DECIMAL : INTEGER).test(value)
    ? Number(value)
    : value;
  if (typeof number !== 'number' || !Number.isFinite(number)) invalid(path, base!);
  if (floating) {
    if (bits === 32 && !Number.isFinite(Math.fround(number))) invalid(path, base!);
  } else {
    const limit = 2 ** (signed ? bits - 1 : bits);
    if (!Number.isInteger(number) || number < (signed ? -limit : 0) || number >= limit) invalid(path, base!);
  }
  return direction === 'encode' && asString ? String(number) : number;
}

export function makeCodecs(schemas: Schemas): Record<string, Codec<unknown>> {
  function convert(shape: Shape, value: unknown, path: string, direction: Direction, separated = false): unknown {
    switch (shape[0]) {
      case 'scalar':
        return scalar(shape[1], value, path, direction, separated);
      case 'row':
        return row(shape[1], value, path, direction);
      case 'literal':
      case 'enum': {
        const values = shape[0] === 'enum' ? shape[1] : [shape[1]];
        const literal = values.find(candidate => candidate === value
          || (separated && direction === 'decode' && String(candidate) === value));
        if (literal === undefined) invalid(path, 'a declared literal');
        return literal;
      }
      case 'array': {
        const [, element, count, separator] = shape;
        let items: unknown = value;
        if (separator && direction === 'decode') {
          if (typeof value !== 'string') invalid(path, 'a separator-encoded array');
          items = value === '' ? [] : value.split(separator);
        }
        if (!Array.isArray(items) || (count !== null && items.length !== count)) {
          invalid(path, count === null ? 'an array' : `an array of length ${count}`);
        }
        const converted = Array.from(items, (item, i) => convert(element, item, `${path}[${i}]`, direction, separator !== null));
        if (!separator || direction === 'decode') return converted;
        const parts = converted.map(String);
        if (parts.some(part => part.includes(separator)) || (parts.length === 1 && parts[0] === '')) {
          invalid(path, 'an unambiguous separator-encoded array');
        }
        return parts.join(separator);
      }
    }
  }

  function row(name: string, value: unknown, path: string, direction: Direction): WireRow {
    if (!isRow(value)) invalid(path, 'an object');
    const { fields, oneOf } = schemas[name]!;
    const pairs: [string, unknown][] = [];
    for (const [field, key, shape, optional] of fields) {
      const source = direction === 'encode' ? field : key;
      const fieldPath = `${path}.${field}`;
      if (!Object.hasOwn(value, source)) {
        if (!optional) invalid(fieldPath, 'a required field');
        continue;
      }
      // The server writes an unset one-row wrapper as [null] (e.g. ExchangeResp.team_info on a read-only exchange reply):
      // an optional field carrying only nulls is the same as an omitted one.
      const raw = value[source];
      if (direction === 'decode' && optional && Array.isArray(raw) && raw.length > 0 && raw.every(x => x === null)) continue;
      const output = convert(shape, value[source], fieldPath, direction);
      pairs.push([direction === 'encode' ? key : field, output]);
    }
    if (oneOf) {
      const selected = fields.filter(([field, key]) =>
        oneOf.includes(field) && Object.hasOwn(value, direction === 'encode' ? field : key));
      if (selected.length !== 1) invalid(path, 'exactly one entity id');
    }
    if (direction === 'encode' && Object.keys(value).length !== pairs.length) {
      invalid(path, 'only declared fields');
    }
    return Object.fromEntries(pairs);
  }

  return Object.fromEntries(Object.keys(schemas).map(name => [name, {
    encode: (input: unknown) => row(name, input, name, 'encode'),
    decode: (input: unknown) => row(name, input, name, 'decode'),
  }]));
}
