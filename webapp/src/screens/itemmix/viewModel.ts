// Item Mix (synthesis, ItemMix handler): the menu IS the PermitReceipe list; a recipe needs "item:count,item:count" materials
// from the warehouse plus karma, and gives `item_count` of the result item. Sphere results belong to the sphere facility.
export interface RecipeMst { id: number; item_id: number; item_count: number; karma: number; materials: string }
export interface MixMaterial { item: number; need: number }
export interface MixCard { recipe: RecipeMst; materials: MixMaterial[] }

export function parseMaterials(csv: string): MixMaterial[] | undefined {
  if (csv.trim() === '') return [];
  const out: MixMaterial[] = [];
  for (const part of csv.split(',')) {
    const [a, b, ...rest] = part.split(':');
    const item = Number(a), need = Number(b);
    if (rest.length || !Number.isInteger(item) || item <= 0 || !Number.isInteger(need) || need <= 0) return undefined;
    out.push({ item, need });
  }
  return out;
}

/** Permitted recipes with usable material lists, in recipe order; `keep` filters by result item (item vs sphere facility). */
export function mixCards(recipes: readonly RecipeMst[], permitted: ReadonlySet<number>, keep: (resultItem: number) => boolean): MixCard[] {
  return recipes.filter(r => permitted.has(r.id) && keep(r.item_id)).flatMap(recipe => {
    const materials = parseMaterials(String(recipe.materials ?? ''));
    return materials ? [{ recipe, materials }] : [];
  }).sort((a, b) => a.recipe.id - b.recipe.id);
}

export const stockOf = (rows: Iterable<{ item_id: number; item_num: number }>) => {
  const m = new Map<number, number>();
  for (const r of rows) if (r.item_num > 0) m.set(r.item_id, (m.get(r.item_id) ?? 0) + r.item_num);
  return m;
};

export function canMix(card: MixCard, stock: ReadonlyMap<number, number>, karma: number, times = 1): boolean {
  return karma >= card.recipe.karma * times && card.materials.every(m => (stock.get(m.item) ?? 0) >= m.need * times);
}

/** The most crafts the stock and karma allow, capped. */
export function maxMix(card: MixCard, stock: ReadonlyMap<number, number>, karma: number, cap = 99): number {
  let n = card.recipe.karma > 0 ? Math.floor(karma / card.recipe.karma) : cap;
  for (const m of card.materials) n = Math.min(n, Math.floor((stock.get(m.item) ?? 0) / m.need));
  return Math.max(0, Math.min(cap, n));
}

export const mixCsv = (recipeId: number, times: number) => `${recipeId}:${times}`;
