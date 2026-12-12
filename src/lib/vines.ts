// Border vines in the manner of an Art Deco Chinese rug: gnarled, angular plum branches that
// taper from trunk to twig, five-petal blossoms, buds, paired pointed leaves, and blossom chains
// hanging from the branch. Geometry comes from a fixed seed, so the drawing is the same on every
// visit. Every part carries the delay at which it appears, so branches grow outward and
// blossoms open as the branch reaches them.

export type Pt = [number, number];

/** Rug palette names; VineBorder maps them to CSS variables. */
export type Hue = 'cream' | 'pink' | 'sky' | 'blue' | 'tan' | 'brown';

export interface Stem {
  d: string;
  delay: number;
  duration: number;
  width: number;
}

interface Placed {
  x: number;
  y: number;
  /** Degrees. */
  angle: number;
  size: number;
  delay: number;
  hue: Hue;
}

export type Ornament =
  | (Placed & { kind: 'blossom' })
  | (Placed & { kind: 'bud' })
  | (Placed & { kind: 'leaf' })
  | (Placed & { kind: 'rosette' });

export interface VineArt {
  stems: Stem[];
  ornaments: Ornament[];
}

export interface VineSpec {
  start: Pt;
  /** Starting direction in degrees: 0 points right, 90 points down. */
  angle: number;
  length: number;
  /** Total turn over the branch, in degrees. */
  bend: number;
  /** Side of the branch facing into the page: +1 is clockwise of the direction of growth. */
  inward: 1 | -1;
  seed: number;
  /** Seconds before this vine starts growing. */
  delay: number;
  /** Trunk thickness at the base, in viewBox units. */
  thickness?: number;
  /** Longest side twig, so twigs stay out of the content area. */
  maxTwig?: number;
  /** Blossom chains hanging straight down from the branch. */
  pendants?: number;
}

const DEG = Math.PI / 180;
/** Growth speed in viewBox units per second. */
export const SPEED = 150;

function mulberry32(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n: number) => Math.round(n * 10) / 10;
const dir = (a: number): Pt => [Math.cos(a), Math.sin(a)];

interface Ctx {
  rng: () => number;
  art: VineArt;
  maxTwig: number;
}

function pick<T>(rng: () => number, items: [T, number][]): T {
  let r = rng() * items.reduce((sum, [, w]) => sum + w, 0);
  for (const [item, w] of items) {
    r -= w;
    if (r <= 0) return item;
  }
  return items[items.length - 1][0];
}

const blossomHue = (rng: () => number) => pick<Hue>(rng, [['cream', 5], ['pink', 2], ['sky', 2]]);
const leafHue = (rng: () => number) => pick<Hue>(rng, [['sky', 3], ['tan', 3], ['brown', 2], ['cream', 1]]);

function leafPair(ctx: Ctx, p: Pt, a: number, size: number, delay: number) {
  const hue = leafHue(ctx.rng);
  for (const side of [-1, 1]) {
    ctx.art.ornaments.push({ kind: 'leaf', x: p[0], y: p[1], angle: (a + side * (38 + ctx.rng() * 14) * DEG) / DEG, size, delay, hue });
  }
}

function blossomCluster(ctx: Ctx, p: Pt, a: number, size: number, delay: number) {
  const { rng, art } = ctx;
  art.ornaments.push({ kind: 'blossom', x: p[0], y: p[1], angle: rng() * 72, size, delay, hue: blossomHue(rng) });
  const buds = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < buds; i++) {
    const b = a + (i ? -1 : 1) * (35 + rng() * 30) * DEG;
    const r = size * (1.5 + rng() * 0.6);
    art.stems.push({ d: `M${f(p[0])} ${f(p[1])} L${f(p[0] + Math.cos(b) * r)} ${f(p[1] + Math.sin(b) * r)}`, delay, duration: 0.15, width: 1 });
    art.ornaments.push({ kind: 'bud', x: p[0] + Math.cos(b) * r, y: p[1] + Math.sin(b) * r, angle: b / DEG, size: size * 0.38, delay: delay + 0.15, hue: blossomHue(rng) });
  }
}

/**
 * One branch as a chain of short, slightly curved pieces that kink left and right.
 * Thickness tapers from w0 to w1. Twigs, leaves and blossoms sprout at the kinks.
 */
function branch(
  ctx: Ctx, start: Pt, angle: number, length: number, bend: number, inward: 1 | -1,
  w0: number, w1: number, depth: number, delay: number,
): { p: Pt; a: number; t: number }[] {
  const { rng, art } = ctx;
  const nodes: { p: Pt; a: number; t: number }[] = [];
  let p = start;
  let a = angle * DEG;
  let dist = 0;
  let kink = rng() < 0.5 ? 1 : -1;
  const pieces = Math.max(2, Math.round(length / (depth === 0 ? 34 : 16)));

  while (dist < length - 1) {
    const L = Math.min(length - dist, (depth === 0 ? 24 : 11) + rng() * (depth === 0 ? 20 : 10));
    a += (bend * DEG) / pieces + kink * (depth === 0 ? 10 + rng() * 16 : 8 + rng() * 14) * DEG;
    kink = -kink as 1 | -1;
    const [dx, dy] = dir(a);
    const end: Pt = [p[0] + dx * L, p[1] + dy * L];
    const sag = (rng() - 0.5) * L * 0.35;
    const ctrl: Pt = [(p[0] + end[0]) / 2 - dy * sag, (p[1] + end[1]) / 2 + dx * sag];
    const t = delay + dist / SPEED;
    art.stems.push({
      d: `M${f(p[0])} ${f(p[1])} Q${f(ctrl[0])} ${f(ctrl[1])} ${f(end[0])} ${f(end[1])}`,
      delay: t,
      duration: L / SPEED,
      width: w0 + (w1 - w0) * (dist / length),
    });
    dist += L;
    p = end;
    nodes.push({ p, a, t: delay + dist / SPEED });
  }

  nodes.forEach(({ p: n, a: na, t }, i) => {
    if (i === nodes.length - 1) return;
    const side = (i % 2 ? inward : -inward) as 1 | -1;
    const out = na + side * (32 + rng() * 26) * DEG;
    const roll = rng();
    if (depth === 0) {
      if (roll < 0.62) {
        const len = 28 + rng() * (ctx.maxTwig - 28);
        branch(ctx, n, out / DEG, len, side * (10 + rng() * 30), side, Math.max(1.4, w0 * 0.42), 1, 1, t);
      } else if (roll < 0.82) {
        leafPair(ctx, n, out, 11 + rng() * 5, t);
      }
    } else if (depth === 1) {
      if (roll < 0.18) {
        branch(ctx, n, out / DEG, 14 + rng() * 18, side * 20, side, 1.1, 0.9, 2, t);
      } else if (roll < 0.5) {
        const stub = 4 + rng() * 4;
        const q: Pt = [n[0] + Math.cos(out) * stub, n[1] + Math.sin(out) * stub];
        art.stems.push({ d: `M${f(n[0])} ${f(n[1])} L${f(q[0])} ${f(q[1])}`, delay: t, duration: 0.08, width: 1 });
        art.ornaments.push({ kind: 'blossom', x: q[0], y: q[1], angle: rng() * 72, size: 4.5 + rng() * 1.5, delay: t + 0.08, hue: blossomHue(rng) });
      } else if (roll < 0.72) {
        leafPair(ctx, n, na, 8 + rng() * 4, t);
      } else {
        art.ornaments.push({ kind: 'bud', x: n[0] + Math.cos(out) * 4, y: n[1] + Math.sin(out) * 4, angle: out / DEG, size: 2.2, delay: t, hue: blossomHue(rng) });
      }
    }
  });

  const tip = nodes[nodes.length - 1];
  if (depth > 0) blossomCluster(ctx, tip.p, tip.a, depth === 1 ? 5.5 + rng() * 1.5 : 4.5, tip.t);
  else art.ornaments.push({ kind: 'blossom', x: tip.p[0], y: tip.p[1], angle: 0, size: 6.5, delay: tip.t, hue: 'cream' });
  return nodes;
}

/** A thin chain hanging straight down: paired leaves, blossoms and a rosette, ending in a bud. */
function pendant(ctx: Ctx, top: Pt, length: number, delay: number) {
  const { rng, art } = ctx;
  const end: Pt = [top[0] + (rng() - 0.5) * 4, top[1] + length];
  art.stems.push({ d: `M${f(top[0])} ${f(top[1])} L${f(end[0])} ${f(end[1])}`, delay, duration: length / SPEED, width: 1.1 });
  const up = -90 * DEG;
  const rosetteAt = 0.35 + rng() * 0.3;
  for (let y = 18; y < length - 8; y += 20 + rng() * 8) {
    const p: Pt = [top[0] + ((end[0] - top[0]) * y) / length, top[1] + y];
    const t = delay + y / SPEED;
    const along = y / length;
    if (Math.abs(along - rosetteAt) < 0.08) {
      art.ornaments.push({ kind: 'rosette', x: p[0], y: p[1], angle: rng() * 45, size: 10, delay: t, hue: pick<Hue>(rng, [['tan', 1], ['cream', 1]]) });
      y += 10;
    } else if (rng() < 0.55) {
      leafPair(ctx, p, up, 9, t);
    } else {
      art.ornaments.push({ kind: 'blossom', x: p[0], y: p[1], angle: rng() * 72, size: 6, delay: t, hue: blossomHue(rng) });
    }
  }
  art.ornaments.push({ kind: 'bud', x: end[0], y: end[1], angle: 90, size: 3, delay: delay + length / SPEED, hue: 'pink' });
}

export function drawVine(spec: VineSpec): VineArt {
  const ctx: Ctx = { rng: mulberry32(spec.seed), art: { stems: [], ornaments: [] }, maxTwig: spec.maxTwig ?? 80 };
  const nodes = branch(ctx, spec.start, spec.angle, spec.length, spec.bend, spec.inward, spec.thickness ?? 5, 1.6, 0, spec.delay);
  const hangs = spec.pendants ?? 0;
  for (let i = 0; i < hangs; i++) {
    const n = nodes[Math.round(nodes.length * (0.45 + (0.35 * i) / Math.max(1, hangs - 1 || 1)))] ?? nodes[nodes.length - 2];
    pendant(ctx, n.p, 90 + ctx.rng() * 50, n.t);
  }
  return ctx.art;
}
