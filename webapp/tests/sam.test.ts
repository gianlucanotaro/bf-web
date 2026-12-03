import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSam, SamParseError } from '../src/gfx/sam/parser.ts';

function synthetic(layout: 'short' | 'wide') {
  const bytes: number[] = [];
  const byte = (value: number) => bytes.push(value & 255);
  const short = (value: number) => { byte(value); byte(value >> 8); };
  const long = (value: number) => { short(value); short(value >> 16); };
  const string = (value: string) => {
    const utf8 = new TextEncoder().encode(value);
    short(utf8.length);
    bytes.push(...utf8);
  };

  long(0x2e53414d);
  long(1);
  byte(24);
  const bound = layout === 'wide' ? long : short;
  bound(-50);
  bound(60);
  bound(layout === 'wide' ? 40000 : 200);
  bound(300);

  short(1);
  string('spark.png');
  short(16);
  short(32);
  long(1310720);
  long(655360);
  long(-327680);
  long(1310720);
  short(-10);
  short(30);

  short(5);
  const frameStart = bytes.length;
  byte(14);
  byte(1);
  short(513);
  byte(0);
  byte(1);
  short(0x3800 | 513);
  long(65536);
  long(32768);
  long(-16384);
  long(131072);
  long(-40000);
  long(20);
  bytes.push(10, 20, 30, 40);
  string('début');

  byte(4);
  byte(1);
  short(0x4000 | 513);
  short(-500);
  short(20);
  short(-10);

  byte(6);
  byte(1);
  short(513);
  byte(0);
  byte(1);
  short(513);
  short(5);
  short(10);

  byte(0);
  byte(1);
  byte(1);
  short(513);
  return { data: Uint8Array.from(bytes), frameStart };
}

for (const layout of ['short', 'wide'] as const) {
  test(`SAM ${layout} bounds, transforms, labels and exact layer counts`, () => {
    const { data } = synthetic(layout);
    const backing = Uint8Array.from([99, ...data, 99]);
    const sam = parseSam(backing.subarray(1, -1), layout);
    assert.equal(sam.version, 1);
    assert.equal(sam.framesPerSecond, 24);
    assert.deepEqual(sam.bounds, { x: -2.5, y: 3, width: layout === 'wide' ? 2000 : 10, height: 15 });
    assert.deepEqual(sam.images, [{
      name: 'spark.png', width: 16, height: 32, matrix: [1, 0.5, -0.25, 1], x: -0.5, y: 1.5,
    }]);
    assert.deepEqual(sam.frames, [
      {
        label: 'début', layerCount: 1, commands: [
          { kind: 'place', layerId: 513, imageIndex: 0 },
          { kind: 'update', layerId: 513, linear: { kind: 'matrix', matrix: [1, 0.5, -0.25, 2] },
            x: -2000, y: 1, color: [10, 20, 30, 40] },
        ],
      },
      { layerCount: 1, commands: [
        { kind: 'update', layerId: 513, linear: { kind: 'rotation', radians: -0.5 }, x: 1, y: -0.5 },
      ] },
      { layerCount: 1, commands: [
        { kind: 'place', layerId: 513, imageIndex: 0 },
        { kind: 'update', layerId: 513, linear: { kind: 'identity' }, x: 0.25, y: 0.5 },
      ] },
      { layerCount: 1, commands: [] },
      { layerCount: 0, commands: [{ kind: 'remove', layerId: 513 }] },
    ]);
    assert.deepEqual(parseSam(data.buffer as ArrayBuffer, layout), sam);
  });

  test(`SAM ${layout} rejects every proper prefix and trailing bytes`, () => {
    const { data } = synthetic(layout);
    for (let length = 0; length < data.length; length++) {
      assert.throws(() => parseSam(data.subarray(0, length), layout), SamParseError, `prefix ${length}`);
    }
    assert.throws(() => parseSam(Uint8Array.from([...data, 0]), layout), /trailing bytes/);
  });
}

test('SAM rejects invalid headers, values, references and unsupported flags', () => {
  const { data, frameStart } = synthetic('short');
  const invalid = (offset: number, value: number, message: RegExp) => {
    const changed = data.slice();
    changed[offset] = value;
    assert.throws(() => parseSam(changed), message);
  };
  invalid(0, 0, /invalid magic/);
  invalid(4, 2, /unsupported version/);
  invalid(8, 0, /zero frame rate/);
  invalid(14, 255, /negative bounds size/);
  invalid(20, 255, /negative string length/);
  invalid(21, 255, /invalid UTF-8/);
  invalid(frameStart - 1, 255, /invalid frame count/);
  invalid(frameStart, 0x1e, /unsupported frame flags/);
  invalid(frameStart + 3, 0x82, /unsupported placement flags/);
  invalid(frameStart + 4, 1, /invalid image reference/);
  invalid(frameStart + 6, 2, /update references inactive layer/);
  invalid(frameStart + 7, 0x7a, /unsupported update flags/);
  invalid(data.length - 2, 2, /remove references inactive layer/);
  assert.throws(() => parseSam(data, 'wide'), SamParseError);
});
