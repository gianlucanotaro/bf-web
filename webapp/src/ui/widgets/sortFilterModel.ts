// Pure sort/filter state for list screens (unit list, items, friends). The DOM panel lives in
// ./sortFilter.ts. Semantics: options inside one filter group are OR'ed, groups are AND'ed, and a
// group with nothing selected does not filter. Sorting is stable, so equal rows keep server order.

export interface SortKey<T> { id: string; compare(a: T, b: T): number }
export interface FilterOption<T> { id: string; test(row: T): boolean }
export interface FilterGroup<T> { id: string; options: readonly FilterOption<T>[] }

export interface SortFilterState {
  readonly sort: string;
  readonly descending: boolean;
  readonly filters: Readonly<Record<string, readonly string[]>>;
}

export function applySortFilter<T>(
  rows: readonly T[], keys: readonly SortKey<T>[], groups: readonly FilterGroup<T>[], state: SortFilterState,
): T[] {
  const active = groups.flatMap((g) => {
    const chosen = new Set(state.filters[g.id] ?? []);
    const opts = g.options.filter((o) => chosen.has(o.id));
    return opts.length ? [opts] : [];
  });
  const kept = rows.filter((r) => active.every((opts) => opts.some((o) => o.test(r))));
  const key = keys.find((k) => k.id === state.sort);
  if (!key) return kept;
  const dir = state.descending ? -1 : 1;
  return kept
    .map((row, i) => ({ row, i }))
    .sort((a, b) => dir * key.compare(a.row, b.row) || a.i - b.i)
    .map((e) => e.row);
}

/** Toggle one option of a filter group, returning a new state. */
export function toggleFilter(state: SortFilterState, group: string, option: string): SortFilterState {
  const cur = state.filters[group] ?? [];
  const next = cur.includes(option) ? cur.filter((o) => o !== option) : [...cur, option];
  return { ...state, filters: { ...state.filters, [group]: next } };
}

/** Select a sort key; choosing the current key again flips the direction. */
export function selectSort(state: SortFilterState, sort: string): SortFilterState {
  return sort === state.sort ? { ...state, descending: !state.descending } : { ...state, sort };
}

export function clearFilters(state: SortFilterState, group?: string): SortFilterState {
  if (group === undefined) return { ...state, filters: {} };
  return { ...state, filters: { ...state.filters, [group]: [] } };
}
