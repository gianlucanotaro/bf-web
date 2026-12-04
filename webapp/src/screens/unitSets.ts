// Sets of user_unit_ids that the unit operations (fusion, sell) must leave alone.
import type { Store } from '../game/store.ts';
import { DECK_TYPE } from './squad/viewModel.ts';

export function squadMembers(store: Store): Set<string> {
  return new Set([...store.get('decks').values()].filter(r => r.deck_type === DECK_TYPE).map(r => String(r.user_unit_id)));
}

export function favoriteIds(store: Store): Set<string> {
  return new Set([...store.get('favorites').values()].filter(f => f.favorite).map(f => String(f.user_unit_id)));
}
