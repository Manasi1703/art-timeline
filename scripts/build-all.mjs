// Precomputes every object in objects.json: fetch candidates, run detection, then write
// public/data/index.json (what the app treats as "indexed"). Safe to stop and rerun: detections are cached.
//   node scripts/build-all.mjs            # all objects, skipping already-fetched candidate lists
//   node scripts/build-all.mjs --refresh  # refetch candidate lists too
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';

const refresh = process.argv.includes('--refresh');
const { objects } = JSON.parse(await readFile(new URL('./objects.json', import.meta.url), 'utf8'));
const slug = (l) => l.replace(/\s+/g, '-');

function run(script, label) {
  const r = spawnSync(process.execPath, [new URL(script, import.meta.url).pathname, label], { stdio: 'inherit' });
  if (r.status !== 0) console.warn(`  ${script} failed for "${label}" (exit ${r.status})`);
  return r.status === 0;
}

async function writeIndex() {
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
    });
  }
  await writeFile(new URL('../public/data/index.json', import.meta.url), JSON.stringify({ builtAt: new Date().toISOString(), objects: entries }, null, 1));
  return entries.length;
}

for (const [i, { label }] of objects.entries()) {
  console.log(`\n[${i + 1}/${objects.length}] ${label}`);
  const candidates = new URL(`../data/candidates/${slug(label)}.json`, import.meta.url);
  if (refresh || !existsSync(candidates)) run('./fetch-candidates.mjs', label);
  run('./detect-objects.mjs', label);
  console.log(`  index now lists ${await writeIndex()} objects`);
}
