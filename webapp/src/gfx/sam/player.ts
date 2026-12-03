import type { SamAnimation, SamColor, SamLinearTransform, SamMatrix } from './parser.ts';

const WHITE: SamColor = [255, 255, 255, 255];
const IDENTITY: SamMatrix = [1, 0, 0, 1];

interface Layer {
  imageIndex: number;
  linear: SamMatrix;
  x: number;
  y: number;
  color: SamColor;
}

function matrix(linear: SamLinearTransform): SamMatrix {
  if (linear.kind === 'identity') return IDENTITY;
  if (linear.kind === 'matrix') return linear.matrix;
  const cos = Math.cos(linear.radians);
  const sin = Math.sin(linear.radians);
  return [cos, -sin, sin, cos];
}

function snapshots(animation: SamAnimation): readonly (readonly Layer[])[] {
  const active = new Map<number, Layer>();
  return animation.frames.map(frame => {
    for (const command of frame.commands) {
      const layer = active.get(command.layerId);
      switch (command.kind) {
        case 'remove':
          active.delete(command.layerId);
          break;
        case 'place':
          if (!layer || animation.boundsLayout === 'wide') {
            active.set(command.layerId, {
              x: 0, y: 0, linear: IDENTITY, ...layer,
              imageIndex: command.imageIndex, color: WHITE,
            });
          }
          break;
        case 'update':
          active.set(command.layerId, {
            ...layer!, linear: matrix(command.linear), x: command.x, y: command.y,
            color: command.color ?? layer!.color,
          });
          break;
      }
    }
    return [...active.entries()].sort(([a], [b]) => a - b).map(([, layer]) => layer);
  });
}

type Texture = (index: number, color: SamColor) => CanvasImageSource;
function transform(g: CanvasRenderingContext2D, [xx, xy, yx, yy]: SamMatrix, x: number, y: number) {
  g.transform(xx, yx, xy, yy, x, y);
}

export interface SamPlayback {
  startMs: number;
  x?: number;
  y?: number;
  scale?: number;
  blend?: 'normal' | 'additive';
  section?: string;
  loop?: boolean;
}

/** Prepare a timeline once for any number of independent playbacks. */
export function prepareSam(animation: SamAnimation, texture: Texture) {
  const frames = snapshots(animation);
  return {
    play(options: SamPlayback) {
      const { startMs, x = 0, y = 0, scale = 1, blend = 'normal', section, loop = false } = options;
      const start = section === undefined ? 0 : animation.frames.findIndex(frame => frame.label === section);
      if (start < 0) throw new RangeError('Unknown SAM section');
      const next = section === undefined ? -1 : animation.frames.findIndex(
        (frame, index) => index > start && frame.label !== undefined,
      );
      const count = (next < 0 ? frames.length : next) - start;
      let disposed = false;
      return {
        dispose() { disposed = true; },
        /** Draw at an absolute time on the caller's clock. False means playback is finished. */
        draw(g: CanvasRenderingContext2D, nowMs: number): boolean {
          if (disposed) return false;
          const elapsed = nowMs - startMs;
          if (elapsed < 0) return true;
          const tick = Math.floor(elapsed * animation.framesPerSecond / 1000);
          if (!loop && tick >= count) return false;
          const layers = frames[start + tick % count]!;
          g.save();
          try {
            g.translate(x, y);
            g.scale(scale, scale);
            g.globalCompositeOperation = blend === 'additive' ? 'lighter' : 'source-over';
            for (const layer of layers) {
              if (layer.color[3] === 0) continue;
              const image = animation.images[layer.imageIndex]!;
              const source = texture(layer.imageIndex, layer.color);
              g.save();
              try {
                // Canvas post-multiplies: the image-local transform acts first.
                transform(g, layer.linear, layer.x, layer.y);
                transform(g, image.matrix, image.x, image.y);
                g.globalAlpha *= layer.color[3] / 255;
                g.drawImage(source, 0, 0, image.width, image.height);
              } finally {
                g.restore();
              }
            }
          } finally {
            g.restore();
          }
          return true;
        },
      };
    },
  };
}
