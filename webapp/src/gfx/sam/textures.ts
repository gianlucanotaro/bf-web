import { assets } from '../assets.ts';
import { parseSam, type SamBoundsLayout, type SamColor } from './parser.ts';
import { prepareSam } from './player.ts';

const TINT_BUDGET = 8 * 1024 * 1024;

/** Use shared decoded PNGs and cache bounded RGB variants for this timeline. */
function textures(images: readonly HTMLImageElement[]) {
  const originals = new Map<number, ImageData>();
  const variants = new Map<string, HTMLCanvasElement>();
  let bytes = 0;
  return (index: number, [red, green, blue]: SamColor): CanvasImageSource => {
    const image = images[index]!;
    if (red === 255 && green === 255 && blue === 255) return image;
    const key = `${index}/${red}/${green}/${blue}`;
    const cached = variants.get(key);
    if (cached) {
      variants.delete(key);
      variants.set(key, cached);
      return cached;
    }

    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    let original = originals.get(index);
    if (!original) {
      ctx.drawImage(image, 0, 0);
      original = ctx.getImageData(0, 0, canvas.width, canvas.height);
      originals.set(index, original);
    }
    const tinted = ctx.createImageData(canvas.width, canvas.height);
    tinted.data.set(original.data);
    for (let i = 0; i < tinted.data.length; i += 4) {
      tinted.data[i] = tinted.data[i]! * red / 255;
      tinted.data[i + 1] = tinted.data[i + 1]! * green / 255;
      tinted.data[i + 2] = tinted.data[i + 2]! * blue / 255;
    }
    ctx.putImageData(tinted, 0, 0);

    const size = tinted.data.length;
    if (size <= TINT_BUDGET) {
      for (const [oldKey, old] of variants) {
        if (bytes + size <= TINT_BUDGET) break;
        variants.delete(oldKey);
        bytes -= old.width * old.height * 4;
      }
      variants.set(key, canvas);
      bytes += size;
    }
    return canvas;
  };
}

export async function loadSam(url: string, signal: AbortSignal, layout: SamBoundsLayout = 'short') {
  const scope = assets.scope(signal);
  try {
    const animation = parseSam(await scope.binary(url), layout);
    const images = await Promise.all(animation.images.map(({ name }) => {
      if (!/^[\w.-]+\.png$/i.test(name)) throw new Error('Unsupported SAM texture reference');
      return scope.image(url.slice(0, url.lastIndexOf('/') + 1) + name);
    }));
    signal.throwIfAborted();
    return Object.assign(prepareSam(animation, textures(images)), { bounds: animation.bounds });
  } finally {
    scope.release();
  }
}
