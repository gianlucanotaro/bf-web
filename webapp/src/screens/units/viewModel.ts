import type { Slices, Store } from '../../game/store.ts';

export function observeUnitCount(store: Store, render: (count: string) => void): () => void {
  const update = () => render(formatUnitCount(store.get('units'), store.get('team')));
  update();
  const units = store.subscribe('units', update);
  const team = store.subscribe('team', update);
  return () => { units(); team(); };
}

function formatUnitCount(units: Slices['units'], team: Slices['team']): string {
  return `${units.size}/${team.add_unit_count ?? 0}`;
}
