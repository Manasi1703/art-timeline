/// <reference lib="webworker" />
// Runs CLIP off the main thread: naming the tapped object, and locating an object inside artworks
// for live search. (OWL-ViT's ONNX builds need ops onnxruntime-web lacks, so CLIP crops stand in.)
// The model downloads once (~150 MB) and is cached by the browser.
import { pipeline, RawImage, env } from '@huggingface/transformers';

env.allowLocalModels = false;
// Load ONNX Runtime's wasm (~26 MB) from jsdelivr, not our own host: Cloudflare Pages rejects files over 25 MiB.
// Keep the version in step with node_modules/onnxruntime-web.
const ORT_VERSION = '1.31.0-dev.20260914-8d85527a0';
if (env.backends.onnx.wasm) env.backends.onnx.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;

type Classifier = (img: RawImage, labels: string[], opts?: object) => Promise<{ label: string; score: number }[]>;

let classifier: Promise<Classifier> | null = null;

const progress = (model: string) => (p: { status: string; progress?: number }) => {
  if (p.status === 'progress') self.postMessage({ type: 'model-progress', model, progress: p.progress ?? 0 });
};

function getClassifier() {
  classifier ??= pipeline('zero-shot-image-classification', 'Xenova/clip-vit-base-patch32', {
    progress_callback: progress('clip'),
  }) as unknown as Promise<Classifier>;
  return classifier;
}
async function loadImage(url: string): Promise<RawImage> {
  const res = await fetch(url, { referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const img = await RawImage.fromBlob(await res.blob());
  const max = 640;
  if (img.width <= max && img.height <= max) return img;
  const s = max / Math.max(img.width, img.height);
  return img.resize(Math.round(img.width * s), Math.round(img.height * s));
}

/** Full image, the four quadrants and a centred half-size window, as [x0, y0, x1, y1] fractions. */
const WINDOWS: [number, number, number, number][] = [
  [0, 0, 1, 1],
  [0, 0, 0.5, 0.5], [0.5, 0, 1, 0.5], [0, 0.5, 0.5, 1], [0.5, 0.5, 1, 1],
  [0.25, 0.25, 0.75, 0.75],
];
// Concrete rivals: the target has to beat other things art is full of, not just vague scenes.
const RIVALS = [
  'vase', 'bowl', 'cup', 'bottle', 'person', 'face', 'flower', 'fruit', 'building', 'animal', 'tree',
  'chair', 'book', 'coin', 'textile', 'landscape', 'jewelry', 'sword', 'plate', 'statue',
];

// Explicit-photo check for uploads. CLIP picks among nudity labels and many everyday rivals; the nudity
// labels' summed share is the score. Swimwear and clothing are rivals, so ordinary photos of people pass.
// Measured: everyday photos 0.02–0.10, nudes 0.47–0.79 (even as drawings).
const NUDITY = ['naked person', 'nude body'];
const EVERYDAY = [
  'person wearing clothes', 'person in swimwear', 'bottle', 'cup', 'household object', 'room', 'food',
  'animal', 'plant', 'street', 'painting', 'drawing', 'book', 'furniture',
];

/** Share (0–1) of CLIP's belief that goes to nudity rather than everyday subjects. */
async function explicitScore(run: Classifier, img: RawImage): Promise<number> {
  const scores = await run(img, [...NUDITY, ...EVERYDAY].map((l) => `a photo of a ${l}`));
  return scores
    .filter((s) => NUDITY.some((n) => s.label.endsWith(n)))
    .reduce((sum, s) => sum + s.score, 0);
}

/**
 * Scores each window for "a {label}" against rival objects; the best window is the cutout box.
 * Returns null when the object never clearly wins, so unrelated artworks are skipped.
 */
async function locate(run: Classifier, img: RawImage, label: string) {
  const target = `a ${label}`;
  const rivals = RIVALS.filter((r) => !label.includes(r) && !r.includes(label)).map((r) => `a ${r}`);
  const crops = await Promise.all(
    WINDOWS.map(([x0, y0, x1, y1]) =>
      img.crop([
        Math.round(x0 * img.width), Math.round(y0 * img.height),
        Math.round(x1 * img.width) - 1, Math.round(y1 * img.height) - 1,
      ]),
    ),
  );
  const batch = (await (run as unknown as (imgs: RawImage[], l: string[]) => Promise<{ label: string; score: number }[][]>)(
    crops,
    [target, ...rivals],
  ));
  let best = { score: 0, i: 0, wins: false };
  batch.forEach((scores, i) => {
    const score = scores.find((s) => s.label === target)?.score ?? 0;
    const wins = scores.every((s) => s.label === target || s.score <= score);
    if (score > best.score) best = { score, i, wins };
  });
  // Accept when the object is the single best description of its window, or clearly strong.
  if (!best.wins && best.score < 0.3) return null;
  const [x0, y0, x1, y1] = WINDOWS[best.i];
  return { score: best.score, aspect: img.width / img.height, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}

self.onmessage = async (e: MessageEvent) => {
  const { id, type } = e.data;
  try {
    if (type === 'warm') {
      await getClassifier();
      self.postMessage({ id, ok: true, result: null });
    } else if (type === 'classify') {
      const [run, img] = await Promise.all([getClassifier(), loadImage(e.data.url)]);
      const labels: string[] = e.data.labels;
      const scores = await run(img, labels.map((l) => `a photo of a ${l}`));
      const result = scores.map((s) => ({ label: s.label.replace(/^a photo of an? /, ''), score: s.score }));
      self.postMessage({ id, ok: true, result });
    } else if (type === 'locate') {
      const [run, img] = await Promise.all([getClassifier(), loadImage(e.data.url)]);
      self.postMessage({ id, ok: true, result: await locate(run, img, e.data.label) });
    } else if (type === 'explicit') {
      const [run, img] = await Promise.all([getClassifier(), loadImage(e.data.url)]);
      self.postMessage({ id, ok: true, result: await explicitScore(run, img) });
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
