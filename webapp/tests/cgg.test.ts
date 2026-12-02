// Parser tests against the real archive files (read-only).
// Run: node --experimental-strip-types --test tests/cgg.test.ts   (from webapp/)
// BF_CONTENT overrides the content folder (default ../work/assets/content).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  animationBounds,
  animationTicks,
  cgsFileId,
  parseCgg,
  parseCgs,
  parseCgsManifest,
} from '../src/gfx/cgg.ts';

const CONTENT = resolve(process.env.BF_CONTENT ?? join(import.meta.dirname, '../../work/assets/content'));
const UNIT = join(CONTENT, 'unit');
const have = existsSync(join(UNIT, 'cgg'));
const read = (p: string) => readFileSync(join(UNIT, p), 'utf8');

// Starter (Vargas), a 2-sheet 8-digit family, units that share/borrow files.
const SAMPLE = ['10011', '10012', '51247', '60132', '10042', '10101901', '20101501'];

test('parseCgsManifest', () => {
  const m = parseCgsManifest('1:unit_idle_cgs_60132.csv|2:unit_move_cgs_60132.csv|3:unit_atk_cgs_60132.csv|4:unit_atk_cgs_60132.csv');
  assert.equal(m.csv, true);
  assert.equal(m.files.idle, 'unit_idle_cgs_60132.csv');
  assert.equal(m.files.skill, 'unit_atk_cgs_60132.csv');
  assert.equal(cgsFileId(m.files.idle!), '60132');
  const sam = parseCgsManifest('1:unit_anime_810315.sam|2:unit_anime_810315.sam');
  assert.equal(sam.csv, false);
  assert.equal(cgsFileId('unit_anime_810315.sam'), null);
});

test('parseCgg handles trailing commas and CRLF', () => {
  const frames = parseCgg('0,1,-13,-47,1,1,50,90,1,3,32,47,0,\r\n\r\n0,0,\n');
  assert.equal(frames.length, 2);
  assert.deepEqual(frames[0]!.parts[0], {
    x: -13, y: -47, flipType: 1, blendMode: 1, opacity: 50, rotate: 90,
    imgX: 1, imgY: 3, imgW: 32, imgH: 47, pageId: 0,
  });
  assert.equal(frames[1]!.parts.length, 0);
  assert.deepEqual(parseCgs('3,-5,2,0,\n'), [{ frameIndex: 3, xOffset: -5, yOffset: 2, delay: 1 }]);
});

test('sample units parse with consistent frame references', { skip: !have && 'no archive content' }, () => {
  for (const id of SAMPLE) {
    const frames = parseCgg(read(`cgg/unit_cgg_${id}.csv`));
    assert.ok(frames.length > 0, `${id}: no frames`);
    const parts = frames.reduce((n, f) => n + f.parts.length, 0);
    const summary: string[] = [];
    for (const kind of ['idle', 'move', 'atk']) {
      const file = `cgs/unit_${kind}_cgs_${id}.csv`;
      if (!existsSync(join(UNIT, file))) {
        summary.push(`${kind}=-`);
        continue;
      }
      const steps = parseCgs(read(file));
      assert.ok(steps.length > 0, `${id} ${kind}: no steps`);
      for (const s of steps) assert.ok(s.frameIndex < frames.length, `${id} ${kind}: frame ${s.frameIndex} >= ${frames.length}`);
      const b = animationBounds(frames, steps);
      assert.ok(b.maxX > b.minX && b.maxY > b.minY, `${id} ${kind}: empty bounds`);
      summary.push(`${kind}=${steps.length}st/${Math.round((animationTicks(steps) * 1000) / 60)}ms`);
    }
    const pages = new Set(frames.flatMap((f) => f.parts.map((p) => p.pageId)));
    console.log(`  ${id}: ${frames.length} frames, ${parts} parts, pages [${[...pages].join(',')}], ${summary.join(' ')}`);
  }
});

test('every unit cgg/cgs in the archive parses', { skip: !have && 'no archive content' }, () => {
  let cggFiles = 0;
  let cgsFiles = 0;
  let badRefs = 0;
  let badParts = 0;
  const frameCache = new Map<string, number>();
  for (const f of readdirSync(join(UNIT, 'cgg'))) {
    const m = /^unit_cgg_(\d+)\.csv$/.exec(f);
    if (!m) continue;
    const text = read(`cgg/${f}`);
    const frames = parseCgg(text);
    // Declared part counts must match what was parsed (no truncated lines).
    for (const line of text.split(/\r?\n/)) {
      const n = line.split(',').filter((s) => s !== '');
      if (n.length >= 2 && n.length !== 2 + Number(n[1]) * 11) badParts++;
    }
    frameCache.set(m[1]!, frames.length);
    cggFiles++;
  }
  for (const f of readdirSync(join(UNIT, 'cgs'))) {
    const m = /^unit_(idle|move|atk)_cgs_(\d+)\.csv$/.exec(f);
    if (!m) continue;
    const count = frameCache.get(m[2]!);
    const steps = parseCgs(read(`cgs/${f}`));
    cgsFiles++;
    if (count !== undefined && steps.some((s) => s.frameIndex >= count)) badRefs++;
  }
  console.log(`  parsed ${cggFiles} cgg, ${cgsFiles} cgs; lines with wrong part count: ${badParts}; cgs referencing missing frames: ${badRefs}`);
  assert.ok(cggFiles > 2000);
  assert.equal(badParts, 0);
});
