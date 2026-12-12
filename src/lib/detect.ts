import type { PhotoDetection } from '@/src/types';

interface CocoPrediction {
  class: string;
  score: number;
  bbox: [number, number, number, number];
}
interface CocoModel {
  detect(img: HTMLCanvasElement, max: number, minScore: number): Promise<CocoPrediction[]>;
}
declare global {
  interface Window {
    cocoSsd?: { load(opts: { base: string }): Promise<CocoModel> };
  }
}

let modelPromise: Promise<CocoModel> | null = null;

// TensorFlow.js and COCO-SSD are ~1.5 MB of script. Loading them on every visit froze phones
// for about a second, so they load only when a photo is about to be used.
const SCRIPTS = [
  'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js',
  'https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js',
];

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.appendChild(el);
  });
}

/** Loads the scripts in order, then the small COCO-SSD model, once. Safe to call early to warm up. */
export function loadModel(): Promise<CocoModel> {
  modelPromise ??= (async () => {
    for (const src of SCRIPTS) await loadScript(src);
    if (!window.cocoSsd) throw new Error('COCO-SSD did not initialise');
    return window.cocoSsd.load({ base: 'lite_mobilenet_v2' });
  })().catch((err: unknown) => {
    modelPromise = null; // let a later attempt retry
    throw err;
  });
  return modelPromise;
}

/** COCO's "bottle" class is mostly glass bottles; tall insulated flasks come back as "cup". */
function relabel(p: CocoPrediction): string {
  const [, , w, h] = p.bbox;
  return p.class === 'cup' && h / w > 1.5 ? 'bottle' : p.class;
}

export async function detectInPhoto(img: HTMLImageElement): Promise<PhotoDetection[]> {
  const model = await loadModel();
  const canvas = document.createElement('canvas');
  const scale = 640 / Math.max(img.naturalWidth, img.naturalHeight);
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
  const preds = await model.detect(canvas, 6, 0.3);
  return preds
    .filter((p) => p.class !== 'person' || preds.length === 1)
    .map((p) => ({
      label: relabel(p),
      score: p.score,
      box: {
        x: p.bbox[0] / canvas.width,
        y: p.bbox[1] / canvas.height,
        w: p.bbox[2] / canvas.width,
        h: p.bbox[3] / canvas.height,
      },
    }));
}

/** Square crop of a normalized region, as a data URL, for thumbnails of the user's object. */
export function cropToDataUrl(url: string, box: { x: number; y: number; w: number; h: number }): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const side = 168;
      const c = document.createElement('canvas');
      c.width = c.height = side;
      const sw = box.w * img.naturalWidth;
      const sh = box.h * img.naturalHeight;
      const s = Math.max(sw, sh);
      const sx = box.x * img.naturalWidth + sw / 2 - s / 2;
      const sy = box.y * img.naturalHeight + sh / 2 - s / 2;
      c.getContext('2d')?.drawImage(img, sx, sy, s, s, 0, 0, side, side);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('Could not read photo'));
    img.src = url;
  });
}
