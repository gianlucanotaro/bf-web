// Sound-effect cues for scenes. main.ts installs the real player; before that (and in tests) cues are no-ops.
let player: (cue: string) => void = () => {};
export function setSePlayer(fn: (cue: string) => void): void { player = fn; }
export function se(cue: string): void { try { player(cue); } catch { /* audio is never essential */ } }
