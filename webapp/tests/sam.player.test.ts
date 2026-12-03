import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SamAnimation } from '../src/gfx/sam/parser.ts';
import { prepareSam } from '../src/gfx/sam/player.ts';

const animation: SamAnimation = {
  version: 1, boundsLayout: 'short', framesPerSecond: 20,
  bounds: { x: 0, y: 0, width: 40, height: 40 },
  images: [
    { name: 'a.png', width: 7, height: 8, matrix: [2, 3, 4, 5], x: -2, y: -3 },
    { name: 'b.png', width: 9, height: 10, matrix: [1, 0, 0, 1], x: 0, y: 0 },
  ],
  frames: [
    {
      label: 'start', layerCount: 2, commands: [
        { kind: 'place', layerId: 6, imageIndex: 1 },
        { kind: 'place', layerId: 3, imageIndex: 0 },
        { kind: 'update', layerId: 3, x: 9, y: 12, linear: { kind: 'matrix', matrix: [2, 3, 5, 7] }, color: [20, 40, 60, 128] },
      ],
    },
    {
      layerCount: 1, commands: [
        { kind: 'remove', layerId: 6 },
        { kind: 'place', layerId: 3, imageIndex: 1 },
        { kind: 'update', layerId: 3, x: 10, y: 15, linear: { kind: 'rotation', radians: Math.PI / 2 } },
      ],
    },
    { label: 'delete', layerCount: 0, commands: [{ kind: 'remove', layerId: 3 }] },
  ],
};

function sink() {
  const calls: unknown[][] = [];
  const state = { globalAlpha: 0.5, globalCompositeOperation: 'copy' };
  const stack: (typeof state)[] = [];
  const g = {
    ...state,
    save() { stack.push({ globalAlpha: this.globalAlpha, globalCompositeOperation: this.globalCompositeOperation }); },
    restore() { Object.assign(this, stack.pop()); },
    translate(...args: number[]) { calls.push(['translate', ...args]); },
    scale(...args: number[]) { calls.push(['scale', ...args]); },
    transform(...args: number[]) { calls.push(['transform', ...args]); },
    drawImage(source: CanvasImageSource, ...args: number[]) {
      calls.push(['image', source, ...args, this.globalAlpha, this.globalCompositeOperation]);
    },
  };
  const ctx = g as unknown as CanvasRenderingContext2D;
  return { g, ctx, calls, images: () => calls.filter(([command]) => command === 'image') };
}

const texture = (index: number) => index as unknown as CanvasImageSource;

test('SAM paints ascending layers with image-local transforms inside layer transforms', () => {
  const colors: unknown[] = [];
  const player = prepareSam(animation, (index, color) => {
    colors.push(color);
    return texture(index);
  }).play({ startMs: 100, x: 20, y: 30, scale: 0.5, blend: 'additive' });
  const { g, ctx, calls } = sink();
  assert.equal(player.draw(ctx, 99), true);
  assert.deepEqual(calls, []);
  assert.equal(player.draw(ctx, 100), true);
  assert.deepEqual(calls, [
    ['translate', 20, 30], ['scale', 0.5, 0.5],
    ['transform', 2, 5, 3, 7, 9, 12], ['transform', 2, 4, 3, 5, -2, -3],
    ['image', 0, 0, 0, 7, 8, 64 / 255, 'lighter'],
    ['transform', 1, 0, 0, 1, 0, 0], ['transform', 1, 0, 0, 1, 0, 0],
    ['image', 1, 0, 0, 9, 10, 0.5, 'lighter'],
  ]);
  assert.deepEqual(colors, [[20, 40, 60, 128], [255, 255, 255, 255]]);
  assert.equal(g.globalAlpha, 0.5);
  assert.equal(g.globalCompositeOperation, 'copy');
});

test('SAM samples exact frame boundaries, loops a section, and disposes independently', () => {
  const clip = prepareSam(animation, texture);
  const player = clip.play({ startMs: 100, section: 'start', loop: true });
  const once = clip.play({ startMs: 100, section: 'start' });
  const { ctx, calls, images } = sink();
  assert.equal(player.draw(ctx, 149.99), true);
  assert.equal(images().length, 2);
  calls.length = 0;
  assert.equal(player.draw(ctx, 150), true);
  assert.deepEqual(images(), [['image', 0, 0, 0, 7, 8, 64 / 255, 'source-over']]);
  assert.ok(Math.abs(Number(calls[2]![1])) < 1e-10);
  assert.deepEqual(calls[2]!.slice(2, 4), [1, -1]);
  assert.equal(player.draw(ctx, 200), true);
  assert.equal(images().length, 3);
  assert.equal(once.draw(ctx, 199.99), true);
  player.dispose();
  player.dispose();
  assert.equal(player.draw(ctx, 201), false);
  assert.equal(once.draw(ctx, 200), false);
  assert.throws(() => clip.play({ startMs: 0, section: 'unknown' }), RangeError);
});

test('wide SAM replaces an existing image, clears color, and retains its transform', () => {
  const second = animation.frames[1]!;
  const wide: SamAnimation = {
    ...animation,
    boundsLayout: 'wide',
    frames: [animation.frames[0]!, { ...second, commands: second.commands.slice(0, 2) }],
  };
  const { ctx, calls, images } = sink();
  prepareSam(wide, texture).play({ startMs: 0 }).draw(ctx, 50);
  assert.deepEqual(calls[2], ['transform', 2, 5, 3, 7, 9, 12]);
  assert.deepEqual(images(), [['image', 1, 0, 0, 9, 10, 0.5, 'source-over']]);
});

test('a SAM draw failure restores the shared canvas state for the fallback', () => {
  const { g, ctx } = sink();
  g.drawImage = () => { throw new Error('draw failed'); };
  const player = prepareSam(animation, texture).play({ startMs: 0, blend: 'additive' });
  assert.throws(() => player.draw(ctx, 0), /draw failed/);
  assert.equal(g.globalAlpha, 0.5);
  assert.equal(g.globalCompositeOperation, 'copy');
});
