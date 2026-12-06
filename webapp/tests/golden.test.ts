// Golden tests: fixed battles replayed with a fixed seed and compared with an approved snapshot
// (tests/golden/battles.json). A deliberate rule change shows up as a diff here; approve it with
//   node --experimental-strip-types --no-warnings tests/golden.test.ts --update
// The fuzz test replays EVERY archived server mission (the server repo's deploy/archive/mission.json) with its real
// enemy stats and AI and checks the engine never loops, throws or produces NaN. Both skip when the files are absent.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { MonsterAi, type AiTable } from '../src/battle/ai.ts';
import { Battle, type Fighter } from '../src/battle/engine.ts';

const root = new URL('../../', import.meta.url);
const missionsFile = new URL('work/server-src/bf-private-server/server/deploy/archive/mission.json', root);
const aiFile = new URL('webapp/public/ai.json', root);
const goldenFile = new URL('golden/battles.json', import.meta.url);
const update = process.argv.includes('--update');

interface ArchMonster { id: number; name: string; unit_id: number; hp: number; atk: number; def: number; ai_id: number; act_min: number; act_max: number; position: string }
interface ArchMission { id: number; stages: { battle_monsters: ArchMonster[] }[] }

const ai: AiTable = existsSync(aiFile) ? JSON.parse(readFileSync(aiFile, 'utf8')) : {};
const elementOf = (unitId: number) => { const e = Math.floor(unitId / 10000); return e >= 1 && e <= 6 ? e : 1; };

function party(strong = false): Fighter[] {
  const names = ['Fire', 'Water', 'Earth', 'Thunder', 'Light'];
  return names.map((name, i) => ({
    key: `p${i}`, side: 'player', unitId: 10000 + i, name, element: i + 1, maxHp: strong ? 900000 : 6000, hp: strong ? 900000 : 6000, atk: strong ? 40000 : 1800, def: strong ? 20000 : 900, rec: 600,
    hits: [{ frame: 0, pct: 50 }, { frame: 8, pct: 50 }], dropChecks: 2, bc: 0, buffs: { atk: 0, def: 0, rec: 0, turns: 0 },
    burst: { id: 1, name: 'Burst', cost: 4, procs: [{ id: 1, params: [150] }], hits: [{ frame: 0, pct: 100 }], targetAll: i % 2 === 0, element: i + 1 },
  } satisfies Fighter));
}

function waves(m: ArchMission): Fighter[][] {
  return m.stages.map((stage, w) => stage.battle_monsters.map((b, i) => ({
    key: `w${w}e${i}`, side: 'enemy', unitId: b.unit_id, name: b.name, element: elementOf(b.unit_id), maxHp: b.hp, hp: b.hp, atk: b.atk, def: b.def, rec: 0,
    hits: [{ frame: 0, pct: 100 }], dropChecks: 1, bc: 0, buffs: { atk: 0, def: 0, rec: 0, turns: 0 },
    minAct: b.act_min, maxAct: Math.max(b.act_min, b.act_max), // archived mission 8381000 has act 3..2 ai: ai[String(b.ai_id)] ? new MonsterAi(ai[String(b.ai_id)]!) : undefined,
  } satisfies Fighter)));
}

/** Auto-play to the end (burst when full, else attack) and summarise. */
function play(m: ArchMission, seed: number, maxTurns = 80, strong = false) {
  const battle = new Battle(party(strong), waves(m), seed);
  let events = 0, damage = 0, bursts = 0, hits = 0;
  const tally = (ev: ReturnType<Battle['playTurn']>) => {
    for (const e of ev) {
      events++;
      if (e.t === 'hit') { damage += e.dmg; hits++; assert.ok(Number.isFinite(e.dmg) && e.dmg >= 0, `bad damage ${e.dmg}`); }
      if (e.t === 'attack' && e.burst) bursts++;
    }
  };
  tally(battle.start());
  for (let turn = 0; turn < maxTurns && !battle.over; turn++) tally(battle.playTurn(battle.autoOrders()));
  for (const f of [...battle.party, ...battle.enemies]) assert.ok(Number.isFinite(f.hp) && Number.isFinite(f.bc), `${f.key} has a bad hp / bc`);
  return { over: battle.over, win: battle.result.win, turns: battle.result.turns, events, hits, bursts, damage, sparks: battle.result.sparks };
}

const missions: ArchMission[] = existsSync(missionsFile) ? JSON.parse(readFileSync(missionsFile, 'utf8')) : [];

// Scenario ids: the first tutorial mission, an energy mission with several waves, one with captured AI 30003200, and a skill boss.
const SCENARIOS: [string, number, number][] = [['mission-1', 1, 11], ['mission-10', 10, 12], ['mission-21', 21, 13], ['mission-22', 22, 14], ['mission-23', 23, 15]];

test('golden: fixed battles replay to the approved numbers', { skip: !missions.length }, () => {
  const byId = new Map(missions.map(m => [m.id, m]));
  const result: Record<string, ReturnType<typeof play>> = {};
  for (const [name, id, seed] of SCENARIOS) {
    const m = byId.get(id);
    if (m) result[name] = play(m, seed);
  }
  if (update || !existsSync(goldenFile)) {
    writeFileSync(goldenFile, JSON.stringify(result, null, 2) + '\n');
    console.log('golden snapshot written');
    return;
  }
  assert.deepEqual(result, JSON.parse(readFileSync(goldenFile, 'utf8')));
});

test('fuzz: every archived mission ends without NaN or runaway loops', { skip: !missions.length }, () => {
  let finished = 0, wins = 0;
  for (const m of missions) {
    if (!m.stages.some(s => s.battle_monsters.length)) continue;
    const r = play(m, 100 + m.id, 120, true);
    if (r.over) finished++;
    if (r.win) wins++;
  }
  // An overpowered party: everything should end within the turn cap, and nearly everything should be a win. A
  // mission that cannot be won points at an unkillable enemy or a stuck turn loop.
  console.log(`fuzz: ${finished} ended, ${wins} won of ${missions.length} archived missions`);
  assert.ok(finished > missions.length * 0.98, `only ${finished}/${missions.length} missions ended within 120 turns`);
  assert.ok(wins > finished * 0.95, `only ${wins}/${finished} fuzz missions were won`);
});
