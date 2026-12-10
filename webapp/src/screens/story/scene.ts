// Story scene: plays one adventure script (content/event/<file>) full screen and then returns (pop) after reporting it as seen.
import type { Router, Scene } from '../../ui/scene.ts';
import { contentUrl } from '../../gfx/assets.ts';
import { STAGE_H } from '../../ui/stage.ts';
import { StoryPlayer } from '../../story/player.ts';
import { parseScript } from '../../story/script.ts';

export interface StoryHooks { /** Where to go when the story ends instead of going back. */ next?(router: Router): Promise<void>; handleName(): string; setBgm?(file: string): void; playSe?(file: string): void; onFinished?(file: string): void | Promise<void> }

export function storyScene(file: string, hooks: StoryHooks): Scene {
  return {
    assets: [],
    async mount({ root, router, signal }) {
      const text = await fetch(contentUrl(`event/${file}`), { signal }).then(r => { if (!r.ok) throw new Error(`story script ${file} not found`); return r.text(); });
      const player = new StoryPlayer({ root, signal, height: STAGE_H, handleName: hooks.handleName(), setBgm: hooks.setBgm, playSe: hooks.playSe });
      // mount must return for the router to show the scene, so playback runs on its own.
      void (async () => {
        await player.play(parseScript(text));
        if (signal.aborted) return;
        try { await hooks.onFinished?.(file); } catch (e) { console.warn('story report', e); }
        if (hooks.next) await hooks.next(router); else await router.pop();
      })();
    },
  };
}
