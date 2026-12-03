interface AudioBackend {
  unlock(): Promise<void>;
  play(url: string, loop: boolean, signal: AbortSignal): Promise<void>;
}

interface AudioCatalog {
  bgm(track: string): Promise<string | undefined>;
  se(cue: string): string | undefined;
}

const muteKey = 'bf.audio.muted';

export function createAudioPlayer(
  backend: AudioBackend, catalog: AudioCatalog, storage: Pick<Storage, 'getItem' | 'setItem'>,
) {
  let muted = true;
  try { muted = storage.getItem(muteKey) !== 'false'; } catch { /* Storage can be disabled. */ }
  let unlocked = false;
  let unlocking: Promise<void> | undefined;
  let track: string | undefined;
  let music: AbortController | undefined;
  let effects = new AbortController();
  let activeEffects = 0;

  function startBgm() {
    if (muted || !unlocked || !track || music) return;
    const requested = track;
    const play = music = new AbortController();
    void (async () => {
      try {
        const url = await catalog.bgm(requested);
        if (url && !play.signal.aborted) await backend.play(url, true, play.signal);
      } catch {
        // Audio is optional and never blocks scene changes.
      } finally {
        if (music === play) music = undefined;
      }
    })();
  }

  function stopBgm() {
    music?.abort();
    music = undefined;
  }

  return {
    unlock() {
      if (unlocked) {
        startBgm();
        return Promise.resolve();
      }
      if (unlocking) return unlocking;
      // Call synchronously within the browser's trusted activation handler.
      unlocking = (async () => {
        try {
          await backend.unlock();
          unlocked = true;
          startBgm();
        } catch {
          // A later trusted event can retry.
        }
      })().finally(() => { unlocking = undefined; });
      return unlocking;
    },
    setBgm(next?: string) {
      if (next !== track) {
        stopBgm();
        track = next;
      }
      startBgm();
    },
    isMuted: () => muted,
    setMuted(next: boolean) {
      if (next === muted) return;
      muted = next;
      try { storage.setItem(muteKey, String(muted)); } catch { /* Keep the in-memory setting. */ }
      if (muted) {
        stopBgm();
        effects.abort();
        effects = new AbortController();
      } else {
        startBgm();
      }
    },
    playSe(cue: string) {
      if (muted || !unlocked || activeEffects >= 8) return;
      const url = catalog.se(cue);
      if (!url) return;
      activeEffects++;
      const { signal } = effects;
      void (async () => {
        try { await backend.play(url, false, signal); } catch { /* Optional cue. */ }
        finally { activeEffects--; }
      })();
    },
  };
}

export type AudioPlayer = ReturnType<typeof createAudioPlayer>;

export function browserAudio(): AudioBackend {
  let context: AudioContext | undefined;
  const cues = new Map<string, Promise<AudioBuffer>>();
  function load(ctx: AudioContext, url: string, signal?: AbortSignal) {
    return fetch(url, { signal }).then(response => {
      if (!response.ok) throw new Error('Audio unavailable');
      return response.arrayBuffer();
    }).then(bytes => ctx.decodeAudioData(bytes));
  }
  return {
    async unlock() {
      context ??= new AudioContext();
      await context.resume();
    },
    async play(url, loop, signal) {
      const ctx = context;
      if (!ctx || signal.aborted) return;
      let pending = loop ? load(ctx, url, signal) : cues.get(url);
      if (!pending) {
        pending = load(ctx, url).catch(error => {
          cues.delete(url);
          throw error;
        });
        cues.set(url, pending);
      }
      const buffer = await pending;
      if (signal.aborted) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = loop;
      source.connect(ctx.destination);
      await new Promise<void>((resolve, reject) => {
        function finish() {
          signal.removeEventListener('abort', stop);
          source.disconnect();
          resolve();
        }
        function stop() {
          source.stop();
          finish();
        }
        source.onended = finish;
        try {
          source.start();
          signal.addEventListener('abort', stop, { once: true });
        } catch (error) {
          source.disconnect();
          reject(error);
        }
      });
    },
  };
}
