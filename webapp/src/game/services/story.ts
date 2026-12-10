import type { Api, LoginInfoReq } from '../../api/generated.ts';
import type { Store } from '../store.ts';

/** Story scenes: which ones the player has seen (GetScenarioPlayingInfo) and reporting a newly seen one (RaidUpScenarioInfo). */
export function createStoryService(getApi: () => Pick<Api, 'getScenarioPlayingInfo' | 'raidUpScenarioInfo'>, getIdentity: () => LoginInfoReq, store: Store) {
  const identity = () => [{ ...getIdentity() }] as const;
  return {
    refresh: async () => { await getApi().getScenarioPlayingInfo({ loginInfo: identity() }); },
    /** Report a scenario as seen; the store learns it locally and the server keeps it across sessions. */
    markSeen: async (scenarioId: number) => {
      if (store.get('scenarios').has(scenarioId)) return;
      await getApi().raidUpScenarioInfo({ loginInfo: identity(), nodes: [{ scenario_info: String(scenarioId) }] });
      await getApi().getScenarioPlayingInfo({ loginInfo: identity() });
    },
  };
}
export type StoryService = ReturnType<typeof createStoryService>;
