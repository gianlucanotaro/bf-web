import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cgsFileId, parseCgg, parseCgs, parseCgsManifest } from '../src/gfx/cgg.ts';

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
