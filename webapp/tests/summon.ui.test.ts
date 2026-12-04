import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GachaInfoMst } from '../src/api/generated.ts';
import {
  effectFor, isScriptName, priceLines, revealPlan, richRuns, scriptSams, scriptToStage, summonBanners, summonPrice, unitGetSams,
} from '../src/screens/summon/model.ts';

const gate = (id: number, gems: number, friend_points = 0): GachaInfoMst => ({
  id, gems, friend_points, button: 'b1.png', background: 'bg.png', caption_msg: '', detail_msg: '', name: `Gate ${id}`,
  type: 2, priority: 0, door: 'door.png', group_id: 0,
});

test('banners keep disp_order, list order and only gates the server sent, without selector gates', () => {
  const banners = summonBanners({
    gachaInfo: [gate(10, 5), gate(11, 5), gate(20, 0, 200), gate(30, 5)],
    gachaCategories: [
      { id: 2, img: 'b.png', disp_order: 2, gacha_id_list: '20', start_date: '0', end_date: '0' },
      { id: 1, img: 'a.png', disp_order: 1, gacha_id_list: '11,10,99', start_date: '0', end_date: '0' },
      { id: 3, img: 'c.png', disp_order: 3, gacha_id_list: '30', start_date: '0', end_date: '0' },
      { id: 4, img: 'd.png', disp_order: 4, gacha_id_list: '98', start_date: '0', end_date: '0' },
    ],
    unitSelectorGacha: [{ gacha_id: 30 } as never],
  });
  assert.deepEqual(banners.map(b => [b.id, b.gates.map(g => g.id)]), [[1, [11, 10]], [2, [20]]]);
});

test('prices: gem gates use free_gems, Honor gates friend points', () => {
  const gems = summonPrice(gate(1, 5), { free_gems: 100, friend_point: 0 });
  assert.deepEqual(gems, { currency: 'gem', cost: 5, have: 100, times: 20 });
  assert.match(priceLines(gems).need, /Summon once for 5 Gem\(s\)\./);
  assert.match(priceLines(gems).more, /<color=255:255:0>20<\/color> time\(s\)/);
  const honor = summonPrice(gate(2, 0, 200), { free_gems: 100, friend_point: 50 });
  assert.equal(honor.currency, 'honor');
  assert.equal(honor.times, 0);
  assert.match(priceLines(honor).more, /Insufficient Honor Points\./);
});

test('gacha scripts: SAM placements and the reveal plan', () => {
  const wait = '*,type=PARAM,id=43,param=door_open,#\n*,type=PARAM,id=42,param=door_appear:160:240:GachaGateClose3.sam:none,#\n'
    + '*,type=PARAM,id=42,param=touch_prompt:160:173:Touch.sam:none,#';
  const open = '*,type=PARAM,id=42,param=door_open:160:240:GachaGateOpen3.sam:GachaGateOpenAdd.sam,#\n'
    + '*,type=PARAM,id=46,param=light:160:240:1:eff_page_723_1.plist,#';
  assert.deepEqual(scriptSams(wait).map(s => s.sam), ['GachaGateClose3', 'Touch']);
  assert.deepEqual(scriptSams('*,type=PARAM,id=42,param=x:1:2:../evil.sam:none,#'), []);
  const plan = revealPlan({ before: wait, change: '', after: open });
  assert.deepEqual(plan.wait, [{ name: 'door_appear', x: 160, y: 240, sam: 'GachaGateClose3', add: undefined }]);
  assert.deepEqual(plan.change, []);
  assert.deepEqual(plan.open, [{ name: 'door_open', x: 160, y: 240, sam: 'GachaGateOpen3', add: 'GachaGateOpenAdd' }]);
  assert.deepEqual(scriptToStage(160, 173), { x: 160, y: 351 });
  assert.equal(isScriptName('gOpenGold(R).txt'), true);
  assert.equal(isScriptName('gChange(Gold-Red).txt'), true);
  assert.equal(isScriptName('../x.txt'), false);
  assert.equal(effectFor([{ id: 8 } as never], 8)?.id, 8);
  assert.deepEqual(unitGetSams(3), { circle: 'GachaEndCircleGet', get: 'GachaGet' });
  assert.deepEqual(unitGetSams(4), { circle: 'GachaEndCircleReaGet', get: 'GachaReaGet' });
});

test('rich text keeps centre, colours and line breaks as plain runs', () => {
  const runs = richRuns('<center>[<color=255:255:0>Rare</color>]<br>8★ <color=x>bad</color><b>x</b></center>tail');
  assert.deepEqual(runs, [
    { text: '[', color: undefined, center: true },
    { text: 'Rare', color: 'rgb(255,255,0)', center: true },
    { text: ']', color: undefined, center: true },
    { text: '', center: true, br: true },
    { text: '8★ ', color: undefined, center: true },
    { text: 'bad', color: '', center: true },
    { text: 'x', color: undefined, center: true },
    { text: 'tail', color: undefined, center: false },
  ]);
});
