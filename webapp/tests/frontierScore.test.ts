import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeFrontierRates, scoreFrontierBattle, scoreFrontierRun } from '../src/frontier/score.ts';
import type { FrontierMission, FrontierRun } from '../src/frontier/score.ts';

// 1009702 from the event-97 chlng_mission_mst. Includes one occurrence of each
// distinct bonus group in the shipped row. Its other groups are verbatim repeats.
const mission: FrontierMission = {
  score_rate: '200,100,6000,3000,100,20,40000,10000,2,4,10000,10000,30000,100:1000,100:2000,35,10,1',
  score_limit: '45000,90000',
  bonus_param: [
    '1,100,4000,200,10000,400,20000,700,30000,', '1,50,1000,100,3000,200,10000,300,15000,',
    '1,50,2000,100,5000,200,10000,300,15000,', '2,100,1000,200,5000,400,10000,600,15000,',
    '2,100,2000,200,10000,400,20000,600,30000,', '3,3,3000,5,10000,8,13000,12,15000,',
    '3,3,3000,5,5000,8,10000,12,15000,', '3,3,6000,5,20000,8,27000,10,30000,',
    '4,100,1000,200,5000,300,10000,500,15000,', '4,100,3000,300,5000,500,10000,800,15000,',
    '4,500,6000,800,10000,1500,20000,2000,30000,',
  ].join(':'),
};
const blank: FrontierMission = { score_rate: '0,0,0,0,0,1,0,0,0,0,0,0,0,0:0,0:0,0,0', bonus_param: '' };
const finish: FrontierRun = { battles: [], clearBattleOrder: 1, allClear: true, ended: true };
const rates = decodeFrontierRates(mission);

test('event 97 rewards each wave, then adds win, survival and the best run-wide tier', () => {
  // 0x1032130: 10,000 + 10,000 + 18,000 + 6,000 + 10,000 + 100 + 40,000 + 10,000 + 14 + 12 + 9.
  const first = { winCnt: 1, sparkCnt: 50, overKillCnt: 100, multiKillCnt: 3, bbKillCnt: 2,
    weakAtkCnt: 100, totalDmg: 2019, oneTurnWin: true, battleCrystalCnt: 7, heartCrystalCnt: 3, scoreCrystalCnt: 9 };
  // 10,000 + 10,000 + 12,000 + 10,000 (3-turn), item used. 0x1036cf0 then adds end bonuses.
  const second = { winCnt: 1, sparkCnt: 50, overKillCnt: 100, multiKillCnt: 2, threeTurnWin: true, itemUseCnt: 1 };
  const result = scoreFrontierRun(mission, { ...finish, battles: [first, second] });
  assert.deepEqual(result.battleScores.map(b => b.score), [104135n, 42000n]);
  assert.deepEqual(result.bonuses, { win: 20000, noDeaths: 30000, spark: 5000, overkill: 10000,
    multikill: 20000, weak: 3000, sgSpark: 0, sgWeak: 0 });
  assert.equal(result.score, 234135n);
});

test('score limits apply after multiplication in each wave and never cap raw tier counts', () => {
  // 0x1032844: 226*200 capped to 45,000; 901*100 capped to 90,000. At threshold, equality qualifies.
  const wave = { winCnt: 1, sparkCnt: 226, weakAtkCnt: 901, itemUseCnt: 1 };
  assert.equal(scoreFrontierBattle(rates, wave).score, 135000n);
  assert.equal(scoreFrontierRun(mission, { ...finish, ended: false, battles: [wave, wave] }).score, 270000n);
  for (const limits of ['-1,-1', '-2,-3', undefined]) {
    assert.equal(scoreFrontierBattle(decodeFrontierRates({ ...mission, score_limit: limits }), wave).score, 135300n);
  }
  assert.equal(scoreFrontierBattle(decodeFrontierRates({ ...mission, score_limit: '0,0' }), wave).score, 0n);
  const capped = scoreFrontierRun({ ...mission, score_limit: '0,0' }, { ...finish, battles: [wave] });
  assert.equal(capped.bonuses.spark, 10000);
  assert.equal(capped.bonuses.weak, 15000);
});

test('unfinished waves keep pickups, counts and tiers, while list-end and all-clear are independent', () => {
  // MissionScene @0x1807b98 sets flags at a wave win. @0x1036cf0 adds win/tiers at end even on failure.
  const battles = [{ winCnt: 1, itemUseCnt: 1 }, { sparkCnt: 50, deadCnt: 1, totalDmg: 600,
    oneTurnWin: true, battleCrystalCnt: 4, heartCrystalCnt: 3, scoreCrystalCnt: 7 }];
  const run = { ...finish, battles, allClear: false };
  assert.equal(scoreFrontierRun(mission, { ...run, ended: false }).score, 27n);
  assert.equal(scoreFrontierRun(mission, run).score, 12027n); // 27 + 10,000 + 2,000
  assert.equal(scoreFrontierRun(mission, { ...run, allClear: true }).bonuses.noDeaths, 0);
  assert.equal(scoreFrontierRun(mission, { ...run, battles: [] }).bonuses.noDeaths, 0);
  assert.equal(scoreFrontierRun(mission, { ...run, scoreInvalidated: true }).score, 0n);
});

test('turn precedence, independent result flags and standalone crystal getters', () => {
  // 0x1032674..0x1032710: one-turn excludes three-turn even when its own display flag is off.
  const b = { winCnt: 1, oneTurnWin: true, threeTurnWin: true, battleCrystalCnt: 200, heartCrystalCnt: 100,
    flags: { oneTurn: false, battleCrystalBonus: true, heartCrystalBonus: true } };
  // 200*2 + 100*4 + 10,000 no-items. @0x1032960/0x1032abc grant one award each, outside wave score.
  assert.deepEqual(scoreFrontierBattle(rates, b), { score: 10800n, win: 10000, battleCrystalBonus: 1000, heartCrystalBonus: 2000 });
  assert.equal(scoreFrontierBattle(rates, { ...b, battleCrystalCnt: 99 }).battleCrystalBonus, 0);
  assert.equal(scoreFrontierBattle(rates, { ...b, flags: {} }).heartCrystalBonus, 0);
  assert.equal(scoreFrontierBattle(rates, { sparkCnt: 2, flags: { spark: true } }).score, 400n);
});

test('run tiers take maximum eligible award across all groups, including equal thresholds and unordered tiers', () => {
  // ChallengeBonusMstList @0x1310d74 compares need <= count then award > best (initially zero).
  const row = { ...blank, bonus_param: '1,7,300,1,40,:1,7,700,8,12,:2,0,-40,:3,3,500,:4,0,12,' };
  const run = (sparkCnt: number) => scoreFrontierRun(row, { ...finish, battles: [{ sparkCnt, multiKillCnt: 2 }] });
  assert.equal(run(0).score, 12n);
  assert.equal(run(6).score, 52n);
  assert.equal(run(7).score, 712n);
  assert.equal(run(8).score, 712n);
});

test('MissionEnd note preserves native order, case, raw values, and item log order', () => {
  // @0x1034ec4 and @0x1036ab8: SG per-wave booleans use @. Items use ID-quantity joined with &.
  const result = scoreFrontierRun(blank, { ...finish, clearBattleOrder: -1, battles: [
    { sparkCnt: 1, overKillCnt: 2, multiKillCnt: 3, bbKillCnt: 4, weakAtkCnt: 5, totalDmg: 6,
      oneTurnWin: true, threeTurnWin: false, heartCrystalCnt: 7, battleCrystalCnt: 8, scoreCrystalCnt: 9,
      itemUseCnt: 2, deadCnt: 10, turnCnt: 11, sgSparkDmg: 12, sgWeakAtkDmg: 13, totalRevDmg: 4294967295n },
    { threeTurnWin: true, itemUseCnt: 1, totalRevDmg: 15, sgIsBoss: true },
  ], items: [{ id: '007', quantity: 2 }, { id: 3, quantity: 1 }] });
  assert.equal(result.note, 'battle:-1,spark:1,overkill:2,multikill:3,bbkill:4,weakatk:5,totaldmg:6,oneturn:1,threeturn:1,hcry:7,bcry:8,scry:9,itemcnt:3,dead:10,turn:11,sgoverkillScore:0,sgtotalenemyhp:0,sgisboss:0@1,sgtotalsparkdmg:12,sgtotalweakatkdmg:13,useitem:007-2&3-1,totalrevdmg:14');
  assert.equal(result.lastBattleCleared, 0);
  assert.match(scoreFrontierRun(blank, finish).note, /sgisboss:,sgtotalsparkdmg:0,sgtotalweakatkdmg:0,useitem:,totalrevdmg:0$/);
});

test('native binary32 rates, intermediate products, division and signed 64-bit scores', () => {
  // 0x119eef4/0x1032130: 5*1.5 -> 7, 8/3 -> 2, 4.9 -> 4. Drop rates, service rate and fix_pt carry no points.
  const row = { ...blank, score_rate: '1.5,0,0,0,0,3,4.9,8,0,0,0,0,0,1:2,3:4,35,10,99', fix_pt: '123' };
  const rates = decodeFrontierRates(row);
  assert.equal(rates.battleCrystalDropPercent, 35);
  assert.equal(rates.heartCrystalDropPercent, 10);
  assert.equal(scoreFrontierBattle(rates, { winCnt: 1, oneTurnWin: true, totalDmg: 8, sparkCnt: 5 }).score, 13n);
  assert.equal(scoreFrontierBattle(decodeFrontierRates(blank), { winCnt: 1, totalDmg: 16777217 }).score, 16777216n);
  // At 2^54 the binary32 ulp is 2^31. Midpoint+1 rounds up even though binary64 loses the +1.
  const midpoint = 2n ** 54n + 2n ** 30n;
  const wide = scoreFrontierRun(blank, { ...finish, battles: [{ winCnt: 1, totalDmg: midpoint + 1n }] });
  assert.equal(wide.score, 2n ** 54n + 2n ** 31n);
  assert.ok(wide.note.includes('totaldmg:' + (midpoint + 1n) + ','));
  const zeroDivisor = decodeFrontierRates({ ...blank, score_rate: blank.score_rate.replace(',1,', ',0,') });
  assert.equal(scoreFrontierBattle(zeroDivisor, { winCnt: 1, totalDmg: 1 }).score, 2n ** 63n - 1n);
  assert.equal(scoreFrontierBattle(zeroDivisor, { winCnt: 1 }).score, 0n);
});

test('FG Plus uses split damage, boss win and SG-only damage tiers. The note splits after aggregating', () => {
  // @0x103279c, @0x10368ec, @0x1037c14/0x1037db0. Wave A: 100/20 + 50/5 = 15.
  // Wave B: 60/20 = 3. Run D=210 HP=200: 200/20 + 10/5 = 12 in the note.
  const gate = { mode: 'gatePlus' as const, nowScore: 123, lastBonusAddScore: 12, sgOverkillDivisor: 5,
    sgBossRate: 2.5, bonusParam: '1001,20,200,:1002,30,300,' };
  const battles = [
    { winCnt: 1, itemUseCnt: 1, totalDmg: 150, totalEnemyHp: 100, sgIsBoss: true, sgSparkDmg: 20 },
    { winCnt: 1, itemUseCnt: 1, totalDmg: 60, totalEnemyHp: 100, sgWeakAtkDmg: 30 },
  ];
  const run = { ...finish, allClear: false, gate, battles };
  const result = scoreFrontierRun(mission, run);
  assert.deepEqual(result.battleScores.map(b => b.score), [15n, 3n]);
  assert.equal(result.score, 35641n); // 18+123+25000+10000+200+300
  assert.match(result.note, /sgoverkillScore:12,sgtotalenemyhp:200,sgisboss:1@0,/);
  assert.equal(scoreFrontierRun(mission, { ...run, ended: false }).score, 129n); // 18+123-12
  assert.equal(scoreFrontierRun(mission, { ...run, gate: { ...gate, mode: 'gate' } }).score, 35133n);
  assert.equal(scoreFrontierRun(mission, { ...run, battles: [{ sgSparkDmg: 2n ** 32n + 19n }] }).bonuses.sgSpark, 0);
  assert.equal(scoreFrontierRun(mission, { ...run, gate: undefined }).bonuses.sgWeak, 0);
});
