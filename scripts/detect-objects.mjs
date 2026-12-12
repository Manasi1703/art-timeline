// Runs open-vocabulary detection (OWL-ViT) on each candidate image to find the object.
// Stores the best bounding box (normalized 0..1) and score. Output: data/<query>.json
// Results are cached per image in data/detections-cache.json so reruns are cheap.
import { readFile, writeFile } from 'node:fs/promises';

/** Latest year shown on any timeline (keep in step with src/lib/timeline.ts). */
const MAX_YEAR = 2000;
import { existsSync } from 'node:fs';
import { pipeline, RawImage } from '@huggingface/transformers';

const QUERY = process.argv[2] || 'bottle';
const SLUG = QUERY.replace(/\s+/g, '-');
const CANDIDATES = new URL(`../data/candidates/${SLUG}.json`, import.meta.url);
const CONFIG = JSON.parse(await readFile(new URL('./objects.json', import.meta.url), 'utf8')).objects;
const CACHE = new URL('../data/detections-cache.json', import.meta.url);
const MIN_SCORE = Number(process.env.MIN_SCORE || 0.1);
const LIMIT = Number(process.env.LIMIT || Infinity);

// Real objects must name a bottle-like vessel; depictions rely on the detector alone, so need a higher score.
const OBJECT = CONFIG.find((o) => o.label === QUERY) ?? { label: QUERY, words: QUERY };
const OBJECT_WORDS = new RegExp(`\\b(${OBJECT.words})`, 'i');
const DEPICTED_MIN_SCORE = Number(process.env.DEPICTED_MIN_SCORE || 0.15);

function isRelevant(it) {
  const words = OBJECT_WORDS;
  if (it.kind === 'object') return words.test(`${it.title} ${it.classification}`);
  // Wikidata items are human-tagged "depicts: bottle"; the detector only needs to locate it.
  if (it.id.startsWith('wd-')) return true;
  return it.detection.score >= DEPICTED_MIN_SCORE || words.test(it.title);
}

const PROMPTS = OBJECT.prompts ?? [`a photo of a ${QUERY}`, `a painting of a ${QUERY}`, `an antique ${QUERY}`];

async function loadJson(url, fallback) {
  return existsSync(url) ? JSON.parse(await readFile(url, 'utf8')) : fallback;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadImage(rawUrl) {
  // Wikimedia only serves standard thumbnail widths from cache; others render on demand and get throttled.
  const url = rawUrl.replace(/([?&]width=)\d+/, '$1960');
  // Wikimedia throttles bursts (HTTP 429): pace those requests and back off on 429.
  const isCommons = url.includes('wikimedia.org');
  let res;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (isCommons) await sleep(1500 + attempt * 5000);
    res = await fetch(url, { headers: { 'User-Agent': 'time-lens-prototype/0.1 (educational prototype)' } });
    if (res.status !== 429) break;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  const img = await RawImage.fromBlob(blob);
  return img.width > 768 || img.height > 768 ? img.resize(...fit(img.width, img.height, 768)) : img;
}

function fit(w, h, max) {
  const s = max / Math.max(w, h);
  return [Math.round(w * s), Math.round(h * s)];
}

function bestBox(preds, w, h) {
  const top = preds.sort((a, b) => b.score - a.score)[0];
  if (!top) return null;
  const { xmin, ymin, xmax, ymax } = top.box;
  const clamp = (v) => Math.min(1, Math.max(0, v));
  return {
    score: Number(top.score.toFixed(3)),
    label: top.label,
    box: {
      x: Number(clamp(xmin / w).toFixed(4)),
      y: Number(clamp(ymin / h).toFixed(4)),
      w: Number(clamp((xmax - xmin) / w).toFixed(4)),
      h: Number(clamp((ymax - ymin) / h).toFixed(4)),
    },
    aspect: Number((w / h).toFixed(4)),
  };
}

async function main() {
  const { query, items } = await loadJson(CANDIDATES, { items: [] });
  const prompts = PROMPTS;
  const cache = await loadJson(CACHE, {});
  console.log(`Loading OWL-ViT... (${items.length} candidates, query "${query}")`);
  const detector = await pipeline('zero-shot-object-detection', 'Xenova/owlvit-base-patch32');

  const key = (it) => `${QUERY}:${it.id}`;
  const todo = items.filter((it) => !cache[key(it)]).slice(0, LIMIT);
  let done = 0;
  const t0 = Date.now();
  for (const it of todo) {
    try {
      const img = await loadImage(it.image);
      const preds = await detector(img, prompts, { threshold: 0.05, top_k: 5 });
      cache[key(it)] = bestBox(preds, img.width, img.height) || { score: 0 };
    } catch (err) {
      cache[key(it)] = { score: 0, error: err.message };
    }
    done++;
    if (done % 10 === 0 || done === todo.length) {
      const rate = ((Date.now() - t0) / done / 1000).toFixed(2);
      console.log(`  ${done}/${todo.length}  (${rate}s/img)`);
      await writeFile(CACHE, JSON.stringify(cache));
    }
  }
  await writeFile(CACHE, JSON.stringify(cache));

  const kept = items
    .map((it) => ({ ...it, detection: cache[key(it)] }))
    .filter((it) => it.detection?.score >= MIN_SCORE && it.detection.box)
    .filter((it) => it.detection.box.w > 0.03 && it.detection.box.h > 0.03)
    .filter((it) => isRelevant(it))
    .filter((it) => it.year <= MAX_YEAR); // timelines end at 2000

  const out = new URL(`../public/data/${SLUG}.json`, import.meta.url);
  await writeFile(out, JSON.stringify({ query, builtAt: new Date().toISOString(), minScore: MIN_SCORE, items: kept }, null, 1));
  const kinds = kept.reduce((m, r) => ({ ...m, [r.kind]: (m[r.kind] || 0) + 1 }), {});
  console.log(`Kept ${kept.length}/${items.length} with score >= ${MIN_SCORE}`, kinds);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
