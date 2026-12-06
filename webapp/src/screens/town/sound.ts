// Music House (MyTownSoundRoomScene): 108 BGM tracks bought with Zel (SoundMst.amount); some need a cleared mission.
export interface SoundMst { id: number; name: string; file: string; need_mission_id: number; description: string; amount: number }
export interface SoundEntry { sound: SoundMst; owned: boolean; locked: boolean }

export function soundEntries(all: readonly SoundMst[], owned: ReadonlySet<number>, cleared: ReadonlySet<number>): SoundEntry[] {
  return [...all].sort((a, b) => a.id - b.id).map(sound => ({
    sound, owned: owned.has(sound.id), locked: sound.need_mission_id > 0 && !cleared.has(sound.need_mission_id),
  }));
}
export const canBuy = (e: SoundEntry, zel: number) => !e.owned && !e.locked && zel >= e.sound.amount;
