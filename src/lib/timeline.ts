import type { Artwork, Box, CutoutItem } from '@/src/types';

export interface IndexEntry {
  label: string;
  count: number;
  depicted: number;
  yearMin: number;
  yearMax: number;
  preview?: CutoutItem;
}

/** Objects precomputed by scripts/build-all.mjs. Anything else goes through live search. */
export async function loadIndexList(): Promise<IndexEntry[]> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/index.json`);
    if (!res.ok) return [];
    const json: { objects: IndexEntry[] } = await res.json();
    return json.objects;
  } catch {
    return [];
  }
}

/** Latest year shown on any timeline. Works made after it are left out. */
export const MAX_YEAR = 2000;

const slug = (label: string) => label.trim().toLowerCase().replace(/\s+/g, '-');

export function plainYear(y: number): string {
  return y < 0 ? `${Math.abs(y)} BCE` : String(y);
}

/** Spread matches across time: the strongest two per era bucket and kind, near-duplicates dropped. */
export function curate(items: Artwork[]): Artwork[] {
  const bucketOf = (y: number) =>
    y < -500 ? Math.floor(y / 250) : y < 1400 ? Math.floor(y / 100) + 1000 : Math.floor(y / 20) + 5000;
  const perBucket = new Map<string, Artwork[]>();
  const seen = new Set<string>();
  [...items]
    .sort((a, b) => b.detection.score - a.detection.score)
    .forEach((it) => {
      const dupKey = `${it.title.toLowerCase()}|${Math.round(it.year / 10)}`;
      const bucket = `${bucketOf(it.year)}|${it.kind}`;
      const list = perBucket.get(bucket) ?? [];
      if (seen.has(dupKey) || list.length >= 2) return;
      seen.add(dupKey);
      perBucket.set(bucket, [...list, it]);
    });
  return [...perBucket.values()].flat().sort((a, b) => a.year - b.year);
}

export function nearestIndex(items: Artwork[], year: number): number {
  return items.reduce(
    (best, it, i) => (Math.abs(it.year - year) < Math.abs(items[best].year - year) ? i : best),
    0,
  );
}

export function paddedBox({ x, y, w, h }: Box, pad = 0.12): Box {
  const nx = Math.max(0, x - w * pad);
  const ny = Math.max(0, y - h * pad);
  return { x: nx, y: ny, w: Math.min(1, x + w + w * pad) - nx, h: Math.min(1, y + h + h * pad) - ny };
}

export async function loadIndex(label: string): Promise<Artwork[]> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${slug(label)}.json`);
  if (!res.ok) throw new Error(`Index for "${label}" not found (HTTP ${res.status})`);
  const json: { items: Artwork[] } = await res.json();
  return curate(json.items.filter((it) => it.year <= MAX_YEAR));
}
