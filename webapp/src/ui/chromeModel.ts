import type { Slices, Store } from '../game/store.ts';

export type HeaderProgression = readonly { level: number; exp: string }[];

function expFraction(team: Slices['team'], progression: HeaderProgression): number {
  if (Object.keys(team).length === 0 || !progression.length) return 0;
  const level = team.level ?? 1;
  const current = Number(progression.find(p => p.level === level)?.exp ?? 0);
  const next = Number(progression.find(p => p.level === level + 1)?.exp ?? 0);
  if (!next || next <= current) return 1;
  return Math.max(0, Math.min(1, ((team.exp ?? 0) - current) / (next - current)));
}

export function headerView(user: Slices['user'], team: Slices['team'], progression: HeaderProgression) {
  const energy = team.energy ?? 0;
  const maxEnergy = team.max_action_point ?? 0;
  return {
    name: user.handle_name ?? '',
    level: String(team.level ?? 1),
    gems: String((team.free_gems ?? 0) + (team.paid_gems ?? 0)),
    zel: String(team.zel ?? 0),
    karma: String(team.karma ?? 0),
    energy: `${energy}/${maxEnergy}`,
    expWidth: Math.max(1, Math.round(140 * expFraction(team, progression))) / 2,
    energyWidth: Math.max(1, Math.round(140 * Math.min(1, energy / Math.max(1, maxEnergy)))) / 2,
  };
}

export function observeHeader(store: Store, progression: HeaderProgression, render: (view: ReturnType<typeof headerView>) => void): () => void {
  const update = () => render(headerView(store.get('user'), store.get('team'), progression));
  update();
  const user = store.subscribe('user', update);
  const team = store.subscribe('team', update);
  return () => { user(); team(); };
}
