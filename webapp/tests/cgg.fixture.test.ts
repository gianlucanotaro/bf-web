// Parser tests against the real archive files (read-only).
// Run: npm run test:fixtures (from webapp/)
// BF_CONTENT overrides the content folder (default ../work/assets/content).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  animationBounds,
  animationTicks,
  parseCgg,
  parseCgs,
} from '../src/gfx/cgg.ts';

const CONTENT = resolve(process.env.BF_CONTENT ?? join(import.meta.dirname, '../../work/assets/content'));
const UNIT = join(CONTENT, 'unit');
const read = (p: string) => readFileSync(join(UNIT, p), 'utf8');

// Starter (Vargas), a 2-sheet 8-digit family, units that share/borrow files.
const SAMPLE = ['10011', '10012', '51247', '60132', '10042', '10101901', '20101501'];

const missingSamples = SAMPLE.map((id) => join(UNIT, 'cgg', `unit_cgg_${id}.csv`))
  .filter((file) => !existsSync(file));
const missingArchives = ['cgg', 'cgs'].map((dir) => join(UNIT, dir)).filter((dir) => !existsSync(dir));

test('sample units parse with consistent frame references', { skip: missingSamples.length > 0 && `Missing archive fixtures: ${missingSamples.join(', ')}` }, () => {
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

test('every unit cgg/cgs in the archive parses', { skip: missingArchives.length > 0 && `Missing archive directories: ${missingArchives.join(', ')}` }, () => {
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
