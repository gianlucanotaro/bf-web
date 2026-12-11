/** Timers and animation frames shared by one mounted battle. Waiting promises settle on disposal. */
export class BattleClock {
  private readonly pending = new Set<() => void>();
  /** Playback speed multiplier for waits and timeouts (Arena fast-forward). */
  speed = 1;

  constructor(readonly signal: AbortSignal) {
    signal.addEventListener('abort', () => {
      for (const cancel of this.pending) cancel();
    }, { once: true });
  }

  private schedule(
    request: (run: () => void) => number, clear: (id: number) => void,
    run: () => void, cancelled?: () => void,
  ): () => void {
    if (this.signal.aborted) {
      cancelled?.();
      return () => {};
    }
    const id = request(() => {
      this.pending.delete(cancel);
      run();
    });
    const cancel = () => {
      this.pending.delete(cancel);
      clear(id);
      cancelled?.();
    };
    this.pending.add(cancel);
    return cancel;
  }

  timeout(run: () => void, ms: number) {
    return this.schedule(callback => window.setTimeout(callback, ms / this.speed), window.clearTimeout, run);
  }

  sleep(ms: number): Promise<void> {
    return new Promise(resolve => {
      this.schedule(callback => window.setTimeout(callback, ms / this.speed), window.clearTimeout, resolve, resolve);
    });
  }

  frame(run: (now: number) => void) {
    return this.schedule(callback => requestAnimationFrame(callback), cancelAnimationFrame, () => run(performance.now()));
  }

  nextFrame(): Promise<void> {
    return new Promise(resolve => {
      this.schedule(callback => requestAnimationFrame(callback), cancelAnimationFrame, resolve, resolve);
    });
  }
}
