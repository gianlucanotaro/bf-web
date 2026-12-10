import assert from 'node:assert/strict';
import test from 'node:test';
import { allScenes, childrenOf, pathTo, scenesOf } from '../src/screens/memoirs/viewModel.ts';

const cat = (id: number, parent_id: number, disp_order = id) => ({ id, name: `c${id}`, parent_id, description: '', disp_order });
const scene = (id: number, category_id: number, script_file = `s${id}.txt`, disp_order = id) => ({ id, title: `t${id}`, category_id, description: '', script_file, bgm: '', disp_order });
const cats = [cat(1, 0), cat(2, 0), cat(11, 1), cat(12, 1, 0), cat(111, 11)];
const scenes = [scene(1, 11), scene(2, 11, ''), scene(3, 111), scene(4, 12), scene(5, 11, 's5.txt', -1)];

test('children and scenes are ordered; scenes without a script are hidden', () => {
  assert.deepEqual(childrenOf(cats, 1).map(c => c.id), [12, 11]);
  assert.deepEqual(scenesOf(scenes, 11).map(s => s.id), [5, 1]);
});
test('allScenes counts the whole subtree and pathTo gives the breadcrumb', () => {
  assert.deepEqual(allScenes(cats, scenes, 1).map(s => s.id).sort(), [1, 3, 4, 5]);
  assert.deepEqual(pathTo(cats, 111).map(c => c.id), [1, 11, 111]);
  assert.deepEqual(pathTo(cats, 99), []);
});

import { scriptFile } from '../src/story/entry.ts';
test('scenario_info forms: "file,flag", "file", "flag,file", empty', () => {
  assert.equal(scriptFile('map1-dungeon1.txt,0'), 'map1-dungeon1.txt');
  assert.equal(scriptFile('map6-open.txt'), 'map6-open.txt');
  assert.equal(scriptFile('0,map1-dungeon0-1end.txt'), 'map1-dungeon0-1end.txt');
  assert.equal(scriptFile(''), undefined);
  assert.equal(scriptFile(undefined), undefined);
});
