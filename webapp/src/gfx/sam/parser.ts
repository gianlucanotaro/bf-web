/** SAM v1 wire format. See FORMAT.md for the layout and coordinate conventions. */
export type SamBoundsLayout = 'short' | 'wide';

export interface SamBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Row-major linear terms in file coordinates. */
export type SamMatrix = readonly [xx: number, xy: number, yx: number, yy: number];

export interface SamImage {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly matrix: SamMatrix;
  readonly x: number;
  readonly y: number;
}

export type SamLinearTransform =
  | { readonly kind: 'identity' }
  | { readonly kind: 'matrix'; readonly matrix: SamMatrix }
  | { readonly kind: 'rotation'; readonly radians: number };

export type SamColor = readonly [red: number, green: number, blue: number, alpha: number];

export type SamCommand =
  | { readonly kind: 'remove'; readonly layerId: number }
  | { readonly kind: 'place'; readonly layerId: number; readonly imageIndex: number }
  | {
      readonly kind: 'update';
      readonly layerId: number;
      readonly linear: SamLinearTransform;
      readonly x: number;
      readonly y: number;
      readonly color?: SamColor;
    };

export interface SamFrame {
  readonly label?: string;
  readonly commands: readonly SamCommand[];
  /** Number of active layers after executing this frame's commands. */
  readonly layerCount: number;
}

export interface SamAnimation {
  readonly version: 1;
  readonly boundsLayout: SamBoundsLayout;
  readonly framesPerSecond: number;
  readonly bounds: SamBounds;
  readonly images: readonly SamImage[];
  readonly frames: readonly SamFrame[];
}

export class SamParseError extends Error {
  readonly offset: number;

  constructor(offset: number, reason: string) {
    super(`SAM at byte ${offset}: ${reason}`);
    this.name = 'SamParseError';
    this.offset = offset;
  }
}

class Reader {
  private readonly view: DataView;
  private readonly decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  offset = 0;

  constructor(input: ArrayBuffer | Uint8Array) {
    this.view = input instanceof Uint8Array
      ? new DataView(input.buffer, input.byteOffset, input.byteLength)
      : new DataView(input);
  }

  get remaining(): number {
    return this.view.byteLength - this.offset;
  }

  fail(reason: string, offset = this.offset): never {
    throw new SamParseError(offset, reason);
  }

  private take(size: number): number {
    const start = this.offset;
    if (size > this.remaining) this.fail('truncated input');
    this.offset += size;
    return start;
  }

  u8(): number { return this.view.getUint8(this.take(1)); }
  u16(): number { return this.view.getUint16(this.take(2), true); }
  i16(): number { return this.view.getInt16(this.take(2), true); }
  i32(): number { return this.view.getInt32(this.take(4), true); }

  string(): string {
    const length = this.i16();
    if (length < 0) this.fail('negative string length', this.offset - 2);
    const start = this.take(length);
    try {
      return this.decoder.decode(new Uint8Array(this.view.buffer, this.view.byteOffset + start, length));
    } catch {
      return this.fail('invalid UTF-8 string', start);
    }
  }
}

function readMatrix(reader: Reader, divisor: number): SamMatrix {
  return [
    reader.i32() / divisor, reader.i32() / divisor,
    reader.i32() / divisor, reader.i32() / divisor,
  ];
}

const IDENTITY: SamLinearTransform = Object.freeze({ kind: 'identity' });

/** The caller selects the same bounds layout as the native asset loader. */
export function parseSam(input: ArrayBuffer | Uint8Array, boundsLayout: SamBoundsLayout = 'short'): SamAnimation {
  const reader = new Reader(input);
  if (reader.i32() !== 0x2e53414d) reader.fail('invalid magic', 0);
  if (reader.i32() !== 1) reader.fail('unsupported version', 4);
  if (boundsLayout !== 'short' && boundsLayout !== 'wide') reader.fail('unsupported bounds layout');

  const framesPerSecond = reader.u8();
  if (framesPerSecond === 0) reader.fail('zero frame rate', 8);

  const bound = () => (boundsLayout === 'wide' ? reader.i32() : reader.i16()) / 20;
  const bounds = { x: bound(), y: bound(), width: bound(), height: bound() };
  if (bounds.width < 0 || bounds.height < 0) reader.fail('negative bounds size');

  const imageCount = reader.i16();
  if (imageCount < 0) reader.fail('negative image count');
  const images: SamImage[] = [];
  for (let index = 0; index < imageCount; index++) {
    const name = reader.string();
    const width = reader.i16();
    const height = reader.i16();
    if (width < 0 || height < 0) reader.fail('negative image size');
    const matrix = readMatrix(reader, 20 * 65536);
    images.push({ name, width, height, matrix, x: reader.i16() / 20, y: reader.i16() / 20 });
  }

  const frameCount = reader.i16();
  if (frameCount <= 0) reader.fail('invalid frame count');
  if (frameCount > reader.remaining) reader.fail('truncated frame table');

  const frames: SamFrame[] = [];
  const activeLayers = new Set<number>();
  for (let index = 0; index < frameCount; index++) {
    const flags = reader.u8();
    if (flags & 0xf0) reader.fail('unsupported frame flags', reader.offset - 1);
    const commands: SamCommand[] = [];

    if (flags & 1) {
      const count = reader.u8();
      for (let entry = 0; entry < count; entry++) {
        const layerId = reader.i16();
        if (!activeLayers.delete(layerId)) reader.fail(`remove references inactive layer ${layerId}`);
        commands.push({ kind: 'remove', layerId });
      }
    }

    if (flags & 2) {
      const count = reader.u8();
      for (let entry = 0; entry < count; entry++) {
        const layerId = reader.u16();
        if (layerId & 0xf800) reader.fail('unsupported placement flags', reader.offset - 2);
        const imageIndex = reader.u8();
        if (imageIndex >= imageCount) reader.fail(`invalid image reference ${imageIndex}`);
        activeLayers.add(layerId);
        commands.push({ kind: 'place', layerId, imageIndex });
      }
    }

    if (flags & 4) {
      const count = reader.u8();
      for (let entry = 0; entry < count; entry++) {
        const word = reader.u16();
        const layerId = word & 0x03ff;
        if (!activeLayers.has(layerId)) reader.fail(`update references inactive layer ${layerId}`);
        if ((word & 0x8400) || (word & 0x5000) === 0x5000) {
          reader.fail('unsupported update flags', reader.offset - 2);
        }
        let linear = IDENTITY;
        if (word & 0x1000) {
          linear = { kind: 'matrix', matrix: readMatrix(reader, 65536) };
        } else if (word & 0x4000) {
          linear = { kind: 'rotation', radians: reader.i16() / 1000 };
        }

        const translation = () => ((word & 0x0800) ? reader.i32() : reader.i16()) / 20;
        const x = translation();
        const y = translation();
        const color: SamColor | undefined = word & 0x2000
          ? [reader.u8(), reader.u8(), reader.u8(), reader.u8()]
          : undefined;
        commands.push({ kind: 'update', layerId, linear, x, y, ...(color && { color }) });
      }
    }

    const label = flags & 8 ? reader.string() : undefined;
    frames.push({ commands, layerCount: activeLayers.size, ...(label !== undefined && { label }) });
  }
  if (reader.remaining !== 0) reader.fail('unexpected trailing bytes');
  return { version: 1, boundsLayout, framesPerSecond, bounds, images, frames };
}
