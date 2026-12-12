// Writes public/data/index.json: which objects are precomputed, their counts, date range and a
// preview (the clearest real-object cutout) for the intro screen. Run directly or via build-all.
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const slug = (l) => l.replace(/\s+/g, '-');

function pickPreview(items) {
  const pool = items.filter((i) => i.kind === 'object');
  const best = [...(pool.length ? pool : items)].sort((a, b) => b.detection.score - a.detection.score)[0];
  return best && { id: best.id, title: best.title, year: best.year, image: best.image, detection: best.detection };
}

export async function writeIndex() {
  const { objects } = JSON.parse(await readFile(new URL('./objects.json', import.meta.url), 'utf8'));
  const entries = [];
  for (const { label } of objects) {
    const file = new URL(`../public/data/${slug(label)}.json`, import.meta.url);
    if (!existsSync(file)) continue;
    const { items } = JSON.parse(await readFile(file, 'utf8'));
    if (!items.length) continue;
    entries.push({
      label,
      count: items.length,
      depicted: items.filter((i) => i.kind === 'depicted').length,
      yearMin: Math.min(...items.map((i) => i.year)),
      yearMax: Math.max(...items.map((i) => i.year)),
      preview: pickPreview(items),
    });
  }
  await writeFile(
    new URL('../public/data/index.json', import.meta.url),
    JSON.stringify({ builtAt: new Date().toISOString(), objects: entries }, null, 1),
  );
  return entries.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(`index lists ${await writeIndex()} objects`);
}
