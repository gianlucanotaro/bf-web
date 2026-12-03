Implemented step 15 for issue #15. The Canvas 2D SAM player uses shared decoded textures and deterministic timing, with ordered transforms, normal and additive blending, looping, and disposal.

Ordinary hits now use the verified SAM slash, and Brave Burst uses the two-layer SAM cut-in. The existing CGG hit and HUD name strip remain available as fallbacks. Battle events and damage are unchanged. The slash is a visual substitution because the original ordinary-hit cue mapping is still unverified.

Inspected the [SAM hit](/Users/rsdf/code/bffffff/work/shots/phase0/step15/hit.png), [missing-file fallback](/Users/rsdf/code/bffffff/work/shots/phase0/step15/hit-fallback.png), and [Brave Burst cut-in](/Users/rsdf/code/bffffff/work/shots/phase0/step15/brave-burst.png). The slash plays frames 0–79 at 60 fps, ending at the spec’s `delete` marker.

Typecheck, 85 unit tests, 11 fixture tests, 6 wire tests, and the production build passed. The generated key module stayed in place. [Review notes](/Users/rsdf/code/bffffff/work/reviews/codex-step15.md)