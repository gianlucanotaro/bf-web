// Dev demo: `cd webapp && npx vite`, then open /demo/anim.html?unit=10011
// (needs the game server on 127.0.0.1:9960; Vite proxies /content to it).
import type { AnimName } from '../src/gfx/cgg';
import { UnitAnimator } from '../src/gfx/unitAnimator';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const canvas = $<HTMLCanvasElement>('#c');
const ctx = canvas.getContext('2d')!;
const info = $<HTMLDivElement>('#info');
const unitInput = $<HTMLInputElement>('#unit');
const cycle = $<HTMLInputElement>('#cycle');
const mirror = $<HTMLInputElement>('#mirror');
const scaleSel = $<HTMLSelectElement>('#scale');
const showBounds = $<HTMLInputElement>('#bounds');

const CYCLE: AnimName[] = ['idle', 'move', 'atk'];
let anim: UnitAnimator | null = null;
let cycleIndex = 0;
let idleUntil = 0;

/** Optional F_UNIT_CGS_MST map ({ unitId: anime_files }) from the data build, if present. */
let manifests: Record<string, string> | null | undefined;
async function manifestFor(id: string): Promise<string | null> {
  if (manifests === undefined) {
    manifests = await fetch('/data/unit_cgs.json')
      .then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? r.json() : null))
      .catch(() => null);
  }
  return manifests?.[id] ?? null;
}

function setActive(name: AnimName): void {
  document.querySelectorAll<HTMLButtonElement>('button[data-anim]').forEach((b) => {
    b.classList.toggle('active', b.dataset.anim === name);
  });
}

function play(name: AnimName): void {
  if (!anim) return;
  const next = () => {
    if (!cycle.checked) return;
    cycleIndex = (cycleIndex + 1) % CYCLE.length;
    play(CYCLE[cycleIndex]!);
  };
  // Looping anims get ~2 s in cycle mode; atk plays once.
  const once = name === 'atk';
  anim.play(name, { loop: !once, onEnd: once ? next : undefined });
  idleUntil = once ? Infinity : performance.now() + 2000;
  setActive(name);
}

async function load(id: string): Promise<void> {
  info.textContent = `loading ${id}…`;
  history.replaceState(null, '', `?unit=${id}`);
  try {
    anim = await UnitAnimator.load(id, { manifest: await manifestFor(id) });
    const d = anim.data;
    const lines = [
      `unit ${d.unitId}  (animation files from ${d.animId})`,
      `sheets: ${d.sheets.length}  cgg frames: ${d.frames.length}`,
      ...(['idle', 'move', 'atk', 'skill'] as AnimName[]).map((n) => {
        const s = d.anims[n];
        return `${n.padEnd(5)} ${s ? `${s.length} steps, ${Math.round(anim!.durationMs(n))} ms` : '-'}`;
      }),
    ];
    info.textContent = lines.join('\n');
    cycleIndex = 0;
    play('idle');
  } catch (e) {
    anim = null;
    info.textContent = `failed: ${(e as Error).message}`;
  }
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(100, now - last);
  last = now;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // ground line through the origin
  const ox = canvas.width / 2;
  const oy = canvas.height * 0.62;
  ctx.strokeStyle = '#4a5666';
  ctx.beginPath();
  ctx.moveTo(0, oy);
  ctx.lineTo(canvas.width, oy);
  ctx.moveTo(ox, 0);
  ctx.lineTo(ox, canvas.height);
  ctx.stroke();
  if (anim) {
    anim.update(dt);
    if (cycle.checked && anim.current !== 'atk' && now > idleUntil) {
      cycleIndex = (cycleIndex + 1) % CYCLE.length;
      play(CYCLE[cycleIndex]!);
    }
    const scale = Number(scaleSel.value);
    const facing = mirror.checked ? -1 : 1;
    anim.draw(ctx, ox, oy, { scale, facing });
    if (showBounds.checked) {
      const b = anim.bounds();
      ctx.strokeStyle = '#e0b040';
      const x0 = facing === 1 ? b.minX : -b.maxX;
      ctx.strokeRect(ox + x0 * scale, oy + b.minY * scale, (b.maxX - b.minX) * scale, (b.maxY - b.minY) * scale);
    }
  }
  requestAnimationFrame(frame);
}

document.querySelectorAll<HTMLButtonElement>('button[data-anim]').forEach((b) => {
  b.addEventListener('click', () => {
    cycle.checked = false;
    play(b.dataset.anim as AnimName);
  });
});
$<HTMLButtonElement>('#load').addEventListener('click', () => void load(unitInput.value.trim()));
unitInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') void load(unitInput.value.trim());
});

const initial = new URLSearchParams(location.search).get('unit') ?? '10011';
unitInput.value = initial;
ctx.imageSmoothingEnabled = false;
void load(initial);
requestAnimationFrame(frame);
