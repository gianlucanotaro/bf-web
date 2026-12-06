import { expProgress } from '../game/levelUp.ts';
import type { Slices, Store } from '../game/store.ts';

export type HeaderProgression = readonly { level: number; exp: string }[];

const INFINITE_ENERGY = true;

export function headerView(user: Slices['user'], team: Slices['team'], progression: HeaderProgression) {
  const energy = team.energy ?? 0;
  const maxEnergy = team.max_action_point ?? 0;
  const expRatio = Object.keys(team).length ? expProgress(team.level ?? 1, team.exp ?? 0, progression).expRatio : 0;
  return {
    name: user.handle_name ?? '',
    level: String(team.level ?? 1),
    gems: String((team.free_gems ?? 0) + (team.paid_gems ?? 0)),
    zel: String(team.zel ?? 0),
    karma: String(team.karma ?? 0),
    energy: INFINITE_ENERGY ? '' : `${energy}/${maxEnergy}`,
    expWidth: Math.max(1, Math.round(140 * expRatio)) / 2,
    energyWidth: INFINITE_ENERGY ? 70 : Math.max(1, Math.round(140 * Math.min(1, energy / Math.max(1, maxEnergy)))) / 2,
  };
}

export function observeHeader(store: Store, progression: HeaderProgression, render: (view: ReturnType<typeof headerView>) => void): () => void {
  const update = () => render(headerView(store.get('user'), store.get('team'), progression));
  update();
  const user = store.subscribe('user', update);
  const team = store.subscribe('team', update);
  return () => { user(); team(); };
}
