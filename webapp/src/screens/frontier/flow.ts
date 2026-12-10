// Frontier Gate run flow: Start opens a run on the server, each floor is a normal battle (the gate dungeon's missions in order), a lost
// floor or the last win ends the run. Not built yet: choosing the support unit (fixed 100), power-up rates and HP/BB carried between floors.
import { loadMissions, type FrontierRun } from '../../game/services/quest.ts';
import type { FrogateService } from '../../game/services/frogate.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { loadTable } from '../../data/tables.ts';
import { el } from '../../ui/stage.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import type { Router } from '../../ui/scene.ts';
import type { MissionEndResp, MissionRewardInfo } from '../../api/generated.ts';
import { openBattle } from '../routes.ts';
import { floorMission, gateRun, type GateRun } from './run.ts';

interface SupportRow { id: number; name: string; description: string; process_param: readonly string[] }

/** A support's first effect group is "atk,def,rec,crit,hp" in percent (the later groups are per-turn regen / absorb, not applied here). */
export function supportBoost(param: string | undefined): { atk: number; def: number; rec: number; hp: number } {
  const [atk = 0, def = 0, rec = 0, , hp = 0] = (param ?? '').split(',').map(Number);
  return { atk, def, rec, hp };
}

/** Pick one of the gate's supports (an overlay of buttons); resolves to its id, or undefined on cancel. */
function pickSupport(host: HTMLElement, rows: readonly SupportRow[]): Promise<number | undefined> {
  return new Promise(resolve => {
    const shade = el('div', { x: 0, y: 0, w: 320, h: 568, zIndex: '60', background: 'rgba(0,0,0,0.8)' }, host);
    textLabel(shade, { x: 10, y: 60, w: 300, h: 18 }, 'Choose a support', { size: 13, align: 'center', color: '#ffe080' });
    const done = (v: number | undefined) => { shade.remove(); resolve(v); };
    [...rows, undefined].forEach((r, i) => {
      const b = el('div', { x: 20, y: 90 + i * 46, w: 280, h: 40 }, shade);
      Object.assign(b.style, { background: 'rgba(30,60,120,0.95)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
      b.setAttribute('role', 'button'); b.setAttribute('aria-label', r ? r.name : 'Cancel');
      textLabel(b, { x: 8, y: 4, w: 264, h: 14 }, r ? r.name : 'Cancel', { size: 11 }).el.style.pointerEvents = 'none';
      if (r) textLabel(b, { x: 8, y: 20, w: 264, h: 14 }, r.description, { size: 8, color: '#cde' }).el.style.pointerEvents = 'none';
      b.onclick = () => done(r?.id);
    });
  });
}

export async function startGateRun(router: Router, host: HTMLElement, frogate: FrogateService, gate: { id: number; name: string; dungeonId?: number; supportIds?: readonly number[] }): Promise<void> {
  if (!gate.dungeonId) return void await alertDialog(host, 'This gate has no floors yet.');
  const missions = (await loadMissions()).filter(m => m.dungeon_id === gate.dungeonId).sort((a, b) => a.disp_order - b.disp_order);
  if (!missions.length) return void await alertDialog(host, 'This gate has no floors yet.');
  if (!await confirmDialog(host, `Enter ${gate.name}? Your active squad fights ${missions.length} floors.`)) return;
  const table = (await loadTable<{ id: number; name: string; description: string; process_param: readonly string[] }>('F_FROGATE_SUPPORT_MST', 'FrontierGateSupportMst').catch(() => []));
  const offered = (gate.supportIds ?? []).flatMap(id => table.find(t => t.id === id) ?? []);
  const supportId = offered.length ? await pickSupport(host, offered) : 100;
  if (supportId === undefined) return;
  const started = await frogate.start({ gateId: gate.id, supportId });
  const frogateNum = started.frogate_num;
  const run: FrontierRun = { gateId: gate.id, supportId, frogateNum };
  const sup = supportBoost(table.find(t => t.id === supportId)?.process_param[0]);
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
    const id = floorMission(r)!;
    return void await openBattle(router, id, `${r.title} — Floor ${r.floor + 1}`, r.background, undefined, true);
  }
  gateRun.current = undefined;
  const result = over ?? (await frogate.end({ frogateNum: r.run.frogateNum, missionStatus: win ? 1 : 0 }).then(x => (x as { frontier_end?: readonly { grade_id: string; zel: number; karma: number; score: number }[] }).frontier_end?.[0]).catch(() => undefined));
  const prizes = end?.frontier_rewards?.length ?? 0;
  const text = result ? `${win ? 'Gate cleared!' : 'Run over.'} Floors: ${r.floor + (win ? 1 : 0)}/${r.floors.length}. Grade ${result.grade_id}, ${result.zel} Zel, ${result.karma} Karma.${prizes ? ` ${prizes} reward${prizes > 1 ? 's' : ''} received.` : ''}` : win ? 'Gate cleared!' : 'Run over.';
  await alertDialog(host, text);
  await router.back();
}

/** A run left in progress (the player backed out of a floor) is retired on the server when the lobby opens again. */
export async function retireGateRun(frogate: FrogateService): Promise<void> {
  const r = gateRun.current;
  if (!r) return;
  gateRun.current = undefined;
  await frogate.end({ frogateNum: r.run.frogateNum, missionStatus: 0 }).catch(error => console.warn('Could not retire the Frontier Gate run', error));
}
