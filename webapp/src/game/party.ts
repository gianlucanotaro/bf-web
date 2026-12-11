import type { Store } from './store.ts';

export function activeParty(store: Pick<Store, 'get'>) {
  const deckNumber = store.get('team').active_deck ?? 0;
  const deck = [...store.get('decks').values()]
    .filter(row => row.deck_type === 1 && row.deck_num === deckNumber)
    .sort((a, b) => a.member_type - b.member_type || a.disp_order - b.disp_order);
  const inventory = store.get('units');
  const units = deck.flatMap(row => {
    const unit = inventory.get(String(row.user_unit_id));
    return unit ? [unit] : [];
  });
  return { deckNumber, deck, units: deck.length ? units : [...inventory.values()] };
}

/** The squad the Arena fights with: the deck chosen as the Arena squad (arena_deck_num), else the active deck. */
export function arenaParty(store: Pick<Store, 'get'>) {
  const team = store.get('team');
  const deckNumber = team.arena_deck_num ?? team.active_deck ?? 0;
  const deck = [...store.get('decks').values()]
    .filter(row => row.deck_type === 1 && row.deck_num === deckNumber)
    .sort((a, b) => a.member_type - b.member_type || a.disp_order - b.disp_order);
  const inventory = store.get('units');
  const units = deck.flatMap(row => {
    const unit = inventory.get(String(row.user_unit_id));
    return unit ? [unit] : [];
  });
  return units.length ? { deckNumber, units } : { ...activeParty(store), deckNumber: activeParty(store).deckNumber };
}
