// Frontier Gate run flow: Start opens a run on the server, each floor is a normal battle (the gate dungeon's missions in order), a lost
// floor or the last win ends the run. Not built yet: choosing the support unit (fixed 100), power-up rates and HP/BB carried between floors.
import { loadMissions, type FrontierRun } from '../../game/services/quest.ts';
import type { FrogateService } from '../../game/services/frogate.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { loadTable } from '../../data/tables.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import type { Router } from '../../ui/scene.ts';
import type { MissionEndResp, MissionRewardInfo } from '../../api/generated.ts';
import { openBattle, openFrontierResult } from '../routes.ts';
import { floorMission, gateRun, persistGateRun, type GateRun } from './run.ts';

interface SupportRow { id: number; name: string; description: string; process_param: readonly string[] }

/** A support's first effect group is "atk,def,rec,crit,hp" in percent (the later groups are per-turn regen / absorb, not applied here). */
export function supportBoost(param: string | undefined): { atk: number; def: number; rec: number; hp: number } {
  const [atk = 0, def = 0, rec = 0, , hp = 0] = (param ?? '').split(',').map(Number);
  return { atk, def, rec, hp };
}

/** Pick one of the gate's supports (an overlay of buttons); resolves to its id, or undefined on cancel. */
function pickSupport(host: HTMLElement, rows: readonly SupportRow[]): Promise<number | undefined> {
  return new Promise(resolve => {
    const shade = el('div', { x: 0, y: 0, w: 320, h: STAGE_H, zIndex: '60', background: 'rgba(0,0,0,0.88)' }, host);
    textLabel(shade, { x: 10, y: 16, w: 300, h: 18 }, 'Choose a support', { size: 13, align: 'center', color: '#ffe080' });
    const done = (v: number | undefined) => { shade.remove(); resolve(v); };
    const list = el('div', { x: 10, y: 42, w: 300, h: STAGE_H - 42 - 52 }, shade);
    Object.assign(list.style, { overflowY: 'auto', overflowX: 'hidden' });
    const button = (parent: HTMLElement, y: number, h: number, name: string, desc: string | undefined, pick: () => void, x = 0) => {
      const b = el('div', { x, y, w: 296, h }, parent);
      Object.assign(b.style, { background: 'rgba(30,60,120,0.95)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
      b.setAttribute('role', 'button'); b.setAttribute('aria-label', name);
      textLabel(b, { x: 8, y: 3, w: 280, h: 14 }, name, { size: 11 }).el.style.pointerEvents = 'none';
      if (desc) textLabel(b, { x: 8, y: 18, w: 280, h: h - 20 }, desc, { size: 8, color: '#cde', wrap: true }).el.style.pointerEvents = 'none';
      b.onclick = pick;
    };
    rows.forEach((r, i) => button(list, i * 46, 42, r.name, r.description, () => done(r.id)));
    el('div', { x: 0, y: rows.length * 46, w: 1, h: 4 }, list);
    button(shade, STAGE_H - 46, 34, 'Cancel', undefined, () => done(undefined), 12);
  });
}

export async function startGateRun(router: Router, host: HTMLElement, frogate: FrogateService, gate: { id: number; name: string; dungeonId?: number; supportIds?: readonly number[] }): Promise<void> {
  if (!gate.dungeonId) return void await alertDialog(host, 'This gate has no floors yet.');
  const missions = (await loadMissions()).filter(m => m.dungeon_id === gate.dungeonId).sort((a, b) => a.disp_order - b.disp_order);
  if (!missions.length) return void await alertDialog(host, 'This gate has no floors yet.');
  const paused = gateRun.current;
  if (paused && paused.run.gateId === gate.id) {
    if (await confirmDialog(host, `Resume ${gate.name} at floor ${paused.floor + 1}/${paused.floors.length}?`)) {
      const back = await frogate.resume(paused.run.frogateNum);
      paused.run.frogateNum = back.frogate_num;
      paused.suspended = false;
      persistGateRun();
      return void await openBattle(router, floorMission(paused)!, `${gate.name} — Floor ${paused.floor + 1}`, paused.background);
    }
    if (!await confirmDialog(host, 'Restart this gate? The paused run and its progress are lost.')) return;
    await frogate.restart(gate.id);
    gateRun.current = undefined;
  } else if (paused) {
    return void await alertDialog(host, 'Another gate run is paused. Resume or restart it first.');
  }
  if (!await confirmDialog(host, `Enter ${gate.name}? Your active squad fights ${missions.length} floors.`)) return;
  const table = (await loadTable<{ id: number; name: string; description: string; process_param: readonly string[] }>('F_FROGATE_SUPPORT_MST', 'FrontierGateSupportMst').catch(() => []));
  const offered = (gate.supportIds ?? []).flatMap(id => table.find(t => t.id === id) ?? []);
  const supportId = offered.length ? await pickSupport(host, offered) : 100;
  if (supportId === undefined) return;
  const started = await frogate.start({ gateId: gate.id, supportId });
  const frogateNum = started.frogate_num;
  const run: FrontierRun = { gateId: gate.id, supportId, frogateNum };
  const sup = supportBoost([table.find(t => t.id === supportId)?.process_param ?? ''].flat().join('@').split('@')[0]);
  const rate = (n: number) => n || 100;
  const boost = {
    hp: rate(started.power_up_rate_hp) * (100 + sup.hp) / 100, atk: rate(started.power_up_rate_atk) * (100 + sup.atk) / 100,
    def: rate(started.power_up_rate_def) * (100 + sup.def) / 100, rec: 100 + sup.rec,
  };
  gateRun.current = { run, boost, floors: missions.map(m => m.id), floor: 0, title: gate.name, background: '' };
  await openBattle(router, missions[0]!.id, `${gate.name} — Floor 1`, '');
}

/** Called by the battle scene when a floor ends (instead of the quest result screen). */
export async function floorDone(router: Router, host: HTMLElement, frogate: FrogateService, win: boolean, _reward: MissionRewardInfo, end: MissionEndResp | undefined): Promise<void> {
  const r: GateRun | undefined = gateRun.current;
  if (!r) return void await router.back();
  const lastFloor = r.floor + 1 >= r.floors.length;
  const over = end?.frontier_end?.[0];
  if (win && !lastFloor && !over) {
    r.floor += 1;
    persistGateRun();
    const id = floorMission(r)!;
    return void await openBattle(router, id, `${r.title} — Floor ${r.floor + 1}`, r.background, undefined, true);
  }
  if (!win && !over) {
    if (await confirmDialog(host, 'Floor lost. Retry it? It costs one Hunter Orb (free if you have none).')) {
      try {
        await frogate.retry({ frogateNum: r.run.frogateNum, partyDeck: frogate.partyDeck() });
        r.carry = undefined;
        persistGateRun();
        return void await openBattle(router, floorMission(r)!, `${r.title} — Floor ${r.floor + 1}`, r.background, undefined, true);
      } catch (error) {
        await alertDialog(host, error instanceof Error ? error.message : String(error));
      }
    }
  }
  gateRun.current = undefined;
  const result = over ?? (await frogate.end({ frogateNum: r.run.frogateNum, missionStatus: win ? 1 : 0 }).then(x => (x as { frontier_end?: readonly { grade_id: string; zel: number; karma: number; score: number }[] }).frontier_end?.[0]).catch(() => undefined));
  const prizes = (end?.frontier_rewards ?? []).map(p => `${p.tar_cnt > 1 ? `${p.tar_cnt} x ` : ''}Reward #${p.tar_id}`);
  await openFrontierResult(router, {
    kind: 'gate', title: r.title, win, score: String(result?.score ?? 0), grade: result?.grade_id || undefined,
    zel: result?.zel ?? 0, karma: result?.karma ?? 0, floors: { cleared: r.floor + (win ? 1 : 0), total: r.floors.length }, rewards: prizes,
  });
}

/** Backing out of a floor pauses the run on the server (status 4); the lobby offers Resume / Restart the next time its gate is tapped. */
export async function suspendGateRun(frogate: FrogateService): Promise<void> {
  const r = gateRun.current;
  if (!r || r.suspended) return;
  r.suspended = true;
  persistGateRun();
  await frogate.pause(r.run.gateId).catch(error => console.warn('Could not pause the Frontier Gate run', error));
}
