import { loadTable } from '../data/tables.ts';
import { contentUrl } from '../gfx/assets.ts';

// Original client: TitleScene::initialize, HomeScene2::initialize,
// UnitTopScene::initialize and MissionResultScene::initialize.
export const music = {
  title: 'bf001_title.mp3',
  home: 'bf002_mypage.mp3',
  clear: 'bf121_zin_quest_clear_loop.mp3',
} as const;

// GameScene::playOkSe and DamageList::getSparkBonusElementAnim.
const effects = new Map([
  ['button', 'bf300_se_action.mp3'],
  ['spark', 'bf313_se_xspark.mp3'],
  // UnitMixPlayScene::updateEvent / UnitEvoPlayScene::updateEvent.
  ['fusionStart', 'bf110_zin_union011.mp3'],
  ['fusionEnd', 'bf110_zin_union021.mp3'],
  ['levelUp', 'bf111_zin_unit_lvup.mp3'],
  ['evolution', 'bf315_zin_act_evo8.mp3'],
  ['treasureOpen', 'bf244_se_treasure_open.mp3'],
]);

interface SoundRow { id: number; file: unknown }
interface MissionMusic { id: number; bgm_map?: string; bgm_battle?: string }

function soundUrl(file: unknown): string | undefined {
  if (typeof file !== 'string' || !/^[a-z0-9][a-z0-9_.! -]*\.mp3$/i.test(file)) return;
  return contentUrl(`sound/${encodeURIComponent(file)}`);
}

export function audioCatalog(
  loadSounds = () => loadTable<SoundRow>('F_SOUND', 'SoundMst'),
  loadMissions = () => loadTable<MissionMusic>('F_MISSION_MST', 'MissionMst'),
  sessionSounds: () => readonly SoundRow[] = () => [],
) {
  let sounds: Promise<Map<string, string>> | undefined;
  let missions: Promise<Map<number, MissionMusic>> | undefined;
  return {
    async bgm(track: string) {
      let file = track;
      if (track.startsWith('mission:')) {
        missions ??= loadMissions().then(rows => new Map(rows.map(row => [row.id, row]))).catch(() => new Map());
        const mission = (await missions).get(Number(track.slice('mission:'.length)));
        file = [mission?.bgm_map, mission?.bgm_battle].find(value => soundUrl(value)) ?? '';
        if (!file) return;
      }

      sounds ??= loadSounds().then(rows => {
        const index = new Map<string, string>();
        for (const { id, file } of rows) {
          const url = soundUrl(file);
          if (!url || typeof file !== 'string') continue;
          index.set(String(id), url);
          index.set(file.toLowerCase(), url);
        }
        return index;
      }).catch(() => new Map());
      const key = file.toLowerCase();
      const local = (await sounds).get(key);
      if (local) return local;
      const session = sessionSounds().find(row => String(row.id) === key ||
        (typeof row.file === 'string' && row.file.toLowerCase() === key));
      return soundUrl(session?.file) ?? soundUrl(file);
    },
    se(cue: string) {
      return soundUrl(effects.get(cue));
    },
  };
}
