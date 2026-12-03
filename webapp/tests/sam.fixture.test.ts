import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { parseSam, SamParseError, type SamBoundsLayout } from '../src/gfx/sam/parser.ts';

const work = resolve(import.meta.dirname, '../../work');
const content = resolve(process.env.BF_CONTENT ?? join(work, 'assets/content'));
const extracted = join(work, 'extracted-full/assets');

// Walk the layout independently of the parser. Skip fixed-width payloads and
// track occupancy only, so the expected counts come directly from the stream.
function scanCounts(data: Buffer, boundsBytes: number) {
  let offset = 9 + boundsBytes;
  const byte = () => data.readUInt8(offset++);
  const short = () => {
    const value = data.readUInt16LE(offset);
    offset += 2;
    return value;
  };
  const skipString = () => {
    const size = short();
    offset += size;
  };

  const imageCount = short();
  for (let image = 0; image < imageCount; image++) {
    skipString();
    offset += 24;
  }

  const frameCount = short();
  if (frameCount === 0) throw new RangeError('empty timeline');
  const occupancy = new Set<number>();
  const counts: number[] = [];
  for (let frame = 0; frame < frameCount; frame++) {
    const tag = byte();
    if (tag > 15) throw new RangeError('unknown frame tag');
    if (tag & 1) {
      for (let n = byte(); n > 0; n--) {
        if (!occupancy.delete(short())) throw new RangeError('invalid removal');
      }
    }
    if (tag & 2) {
      for (let n = byte(); n > 0; n--) {
        occupancy.add(short());
        if (byte() >= imageCount) throw new RangeError('invalid image');
      }
    }
    if (tag & 4) {
      for (let n = byte(); n > 0; n--) {
        const descriptor = short();
        if (!occupancy.has(descriptor % 1024)) throw new RangeError('invalid update');
        const mode = Math.floor(descriptor / 1024);
        // Each update has an XY pair, optionally preceded by linear terms and followed by RGBA.
        offset += 4 + (mode & 2 ? 4 : 0) + (mode & 4 ? 16 : mode & 16 ? 2 : 0) + (mode & 8 ? 4 : 0);
      }
    }
    if (tag & 8) skipString();
    counts.push(occupancy.size);
  }
  if (offset !== data.length) throw new RangeError('stream size mismatch');
  return { imageCount, frameCount, counts };
}

function fileLayout(data: Buffer) {
  const candidates = (['short', 'wide'] as const).flatMap(layout => {
    try {
      return [{ layout, ...scanCounts(data, layout === 'short' ? 8 : 16) }];
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return [];
    }
  });
  assert.equal(candidates.length, 1, 'expected one bounds layout to account for the complete file');
  return candidates[0]!;
}

const examples = [
  ['battle hit', content, 'sam/820388BattleEffectSlashHitAdd/820388BattleEffectSlashHitAdd.sam', 'short', 81, 732, 3],
  ['Brave Burst', content, 'sam/5910BattleEffectTBSamasa5BBFront_R/5910BattleEffectTBSamasa5BBFront_R.sam', 'short', 72, 195, 2],
  ['summon', extracted, 'GachaGet.sam', 'short', 84, 675, 9],
  ['UI', extracted, 'InfoButton.sam', 'short', 240, 720, 2],
  ['wide bounds', content, 'unit_sam/unit_820315/unit_anime_820315.sam', 'wide', 339, 797, 35],
] as const;

for (const [name, root, relative, layout, frames, layers, images] of examples) {
  const path = join(root, relative);
  test(`SAM reference counts for ${name}`, { skip: !existsSync(path) && 'local SAM file absent' }, () => {
    const data = readFileSync(path);
    const animation = parseSam(data, layout);
    assert.equal(animation.frames.length, frames);
    assert.equal(animation.frames.reduce((total, frame) => total + frame.layerCount, 0), layers);
    assert.equal(animation.images.length, images);
    data.writeUInt32LE(2, 4);
    assert.throws(() => parseSam(data, layout), /unsupported version/);
  });
}

for (const [root, recursive] of [[content, true], [extracted, false]] as const) {
  const paths = existsSync(root)
    ? readdirSync(root, { recursive, withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.endsWith('.sam'))
      .map(entry => join(entry.parentPath, entry.name))
    : [];

  test(`SAM archive counts in ${root}`, { skip: paths.length === 0 && 'local SAM corpus absent' }, t => {
    const layouts: Record<SamBoundsLayout, number> = { short: 0, wide: 0 };
    let frameTotal = 0;
    let layerTotal = 0;
    for (const path of paths) {
      const data = readFileSync(path);
      try {
        const expected = fileLayout(data);
        const animation = parseSam(data, expected.layout);
        const counts = animation.frames.map(frame => frame.layerCount);
        assert.equal(animation.images.length, expected.imageCount);
        assert.equal(animation.frames.length, expected.frameCount);
        assert.deepEqual(counts, expected.counts);
        assert.throws(() => parseSam(data.subarray(0, -1), expected.layout), SamParseError);

        layouts[expected.layout]++;
        frameTotal += counts.length;
        layerTotal += counts.reduce((total, count) => total + count, 0);
      } catch (error) {
        throw new Error(`SAM fixture failed: ${path}`, { cause: error });
      }
    }

    t.diagnostic(`${paths.length} files (${layouts.short} short, ${layouts.wide} wide), ${frameTotal} frames, ${layerTotal} layer instances`);
  });
}
