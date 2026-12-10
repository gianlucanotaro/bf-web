// Memoirs (the story replay gallery): ScenarioCategoryMst is a tree (parent_id 0 = root), ScenarioMst rows hang off a category and
// name the script file. A category lists its sub-categories first, then its scenes in display order.
export interface Category { id: number; name: string; parent_id: number; description: string; disp_order: number }
export interface Scenario { id: number; title: string; category_id: number; description: string; script_file: string; bgm: string; disp_order: number }

const byOrder = <T extends { id: number; disp_order: number }>(a: T, b: T) => a.disp_order - b.disp_order || a.id - b.id;

export const childrenOf = (cats: readonly Category[], parent: number) => cats.filter(c => c.parent_id === parent).sort(byOrder);
export const scenesOf = (scenes: readonly Scenario[], category: number) => scenes.filter(s => s.category_id === category && s.script_file).sort(byOrder);
/** Scenes anywhere below a category (for the "n scenes / seen" counts). */
export function allScenes(cats: readonly Category[], scenes: readonly Scenario[], category: number): Scenario[] {
  return [...scenesOf(scenes, category), ...childrenOf(cats, category).flatMap(c => allScenes(cats, scenes, c.id))];
}
export const pathTo = (cats: readonly Category[], id: number): Category[] => {
  const out: Category[] = [];
  for (let c = cats.find(x => x.id === id); c; c = cats.find(x => x.id === c!.parent_id)) out.unshift(c);
  return out;
};
