import type { Artwork } from '@/src/types';

/** Slider resolution: positions run 0..STEPS. */
export const STEPS = 1000;

export interface YearScale {
  minYear: number;
  maxYear: number;
  /** Year → slider position (0..STEPS). Monotonic. */
  toPos: (year: number) => number;
  /** Slider position → year (integer). */
  toYear: (pos: number) => number;
  /** The artwork shown at a year: the latest one made on or before it (or the earliest overall). */
  itemAt: (year: number) => number;
}

/**
 * Half linear time, half data density (empirical CDF). Pure linear time would squeeze
 * 1600–1900, where most works are, into a sliver; pure density would hide the gaps.
 */
export function buildYearScale(items: Artwork[]): YearScale {
  const years = items.map((it) => it.year); // items arrive sorted by year
  const minYear = years[0] ?? 0;
  const maxYear = Math.max(years.at(-1) ?? 1, minYear + 1);
  const span = maxYear - minYear;

  const countAtOrBefore = (year: number) => {
    let lo = 0;
    let hi = years.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (years[mid] <= year) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  const toPos = (year: number) => {
    const linear = (year - minYear) / span;
    const density = years.length ? countAtOrBefore(year) / years.length : linear;
    return Math.round((0.5 * linear + 0.5 * density) * STEPS);
  };

  const toYear = (pos: number) => {
    let lo = minYear;
    let hi = maxYear;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (toPos(mid) < pos) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  const itemAt = (year: number) => Math.max(0, countAtOrBefore(year) - 1);

  return { minYear, maxYear, toPos, toYear, itemAt };
}

/** Round labels to show under the slider, at their true positions, skipping ones that would collide. */
export function yearTicks(scale: YearScale, minGap = 210): { year: number; pos: number }[] {
  const candidates = [scale.minYear, -1000, 0, 1000, 1500, 1700, 1800, 1900, scale.maxYear];
  const ticks: { year: number; pos: number }[] = [];
  for (const year of candidates) {
    if (year < scale.minYear || year > scale.maxYear) continue;
    const pos = scale.toPos(year);
    const last = ticks.at(-1);
    if (last && pos - last.pos < minGap) {
      if (year === scale.maxYear) ticks[ticks.length - 1] = { year, pos }; // always keep the end label
      continue;
    }
    ticks.push({ year, pos });
  }
  return ticks;
}
