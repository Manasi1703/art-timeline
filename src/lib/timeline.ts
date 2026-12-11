import type { Artwork, Box } from '@/src/types';

/** Objects indexed so far, and close alternatives to offer when verifying. */
export const INDEXED = new Set(['bottle']);
export const SIMILAR: Record<string, string[]> = {
  bottle: ['bottle', 'cup', 'vase', 'wine glass'],
  vase: ['vase', 'bottle', 'bowl', 'cup'],
  cup: ['cup', 'bottle', 'wine glass', 'bowl'],
  'wine glass': ['wine glass', 'cup', 'bottle', 'vase'],
};
export const FALLBACK_CHOICES = ['bottle', 'cup', 'vase', 'chair', 'book', 'clock'];

export function choicesFor(label: string | null): string[] {
  if (!label) return FALLBACK_CHOICES;
  return [...new Set(SIMILAR[label] ?? [label, ...FALLBACK_CHOICES.slice(0, 3)])];
}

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
  const res = await fetch(`/data/${label}.json`);
  if (!res.ok) throw new Error(`Index for "${label}" not found (HTTP ${res.status})`);
  const json: { items: Artwork[] } = await res.json();
  return curate(json.items);
}
