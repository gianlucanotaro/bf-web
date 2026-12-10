// Which story scene (if any) a dungeon / area / mission points at and whether the player still has to see it. The master rows carry
// `scenario_info` as "file.txt,flag", "file.txt" or "0,file.txt"; the viewed set is keyed by ScenarioMst id (found by script file).
import { loadTable } from '../data/tables.ts';

export const scriptFile = (info: string | undefined): string | undefined => info?.split(',').map(s => s.trim()).find(s => s.endsWith('.txt'));

export interface PendingStory { file: string; id: number }
export async function unseenStory(info: string | undefined, seen: ReadonlySet<number>): Promise<PendingStory | undefined> {
  const file = scriptFile(info);
  if (!file) return undefined;
  const rows = await loadTable<{ id: number; script_file: string }>('F_SCENARIO_MST', 'ScenarioMst').catch(() => []);
  const row = rows.find(r => r.script_file === file);
  return row && !seen.has(row.id) ? { file, id: row.id } : undefined;
}
