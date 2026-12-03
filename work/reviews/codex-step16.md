Implemented step 16 / issue #16. Scene changes keep one looping BGM active, and trusted input unlocks playback. Button taps and Spark hits use cues verified in the original client. Ordinary hits have no mapped cue.

Sound defaults to muted. Toggle it in **Home → Menu → Sound off / Sound on**. The setting persists across reloads. The local web data index lacks `F_SOUND`, so playback also resolves tracks through the decoded Initialize response and verified filenames.

Typecheck, 84 unit tests, 11 fixture tests, 6 wire tests, and the production build passed. Mobile-emulated Chromium verified Home → Battle → Result → Home and mute persistence. Physical mobile hardware was unavailable.

[Review notes](/Users/rsdf/code/bffffff/work/reviews/codex-step16.md) · [Screenshots](/Users/rsdf/code/bffffff/work/shots/phase0/step16)