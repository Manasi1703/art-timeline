import { useMemo, type CSSProperties } from 'react';
import { cx } from '@/utils/cx';
import { drawVine, type Hue, type Ornament, type VineSpec } from '@/src/lib/vines';

/**
 * Doodled vines that grow in from the page edges once, then stop.
 * Each corner is its own SVG anchored to that corner, so the drawing keeps its shape at any
 * window size and never reaches the centre. Decorative only: hidden from assistive tech.
 */

interface Corner {
  id: string;
  width: number;
  height: number;
  className: string;
  preserve: string;
  vines: VineSpec[];
}

const CORNERS: Corner[] = [
  {
    id: 'left',
    width: 240,
    height: 760,
    className: 'bottom-0 left-0 h-[46dvh] lg:h-[min(84dvh,760px)]',
    preserve: 'xMinYMax meet',
    vines: [{ start: [16, 770], angle: -84, length: 620, bend: 14, inward: 1, seed: 4, delay: 0, thickness: 6, maxTwig: 80 }],
  },
  {
    id: 'top-right',
    width: 540,
    height: 460,
    className: 'top-0 right-0 w-[40vw] lg:w-[min(30vw,460px)]',
    preserve: 'xMaxYMin meet',
    vines: [
      { start: [548, 330], angle: -112, length: 540, bend: -78, inward: -1, seed: 12, delay: 0.3, thickness: 6.5, maxTwig: 80, pendants: 2 },
    ],
  },
  {
    id: 'bottom-right',
    width: 300,
    height: 420,
    className: 'right-0 bottom-0 h-[30dvh] lg:h-[min(48dvh,420px)]',
    preserve: 'xMaxYMax meet',
    vines: [{ start: [304, 430], angle: -104, length: 330, bend: -20, inward: -1, seed: 9, delay: 1, thickness: 5, maxTwig: 70 }],
  },
  {
    id: 'top-left',
    width: 280,
    height: 220,
    className: 'top-0 left-0 hidden w-[min(16vw,280px)] lg:block',
    preserve: 'xMinYMin meet',
    vines: [{ start: [-6, 30], angle: 22, length: 210, bend: 30, inward: 1, seed: 21, delay: 1.4, thickness: 4, maxTwig: 55 }],
  },
];

const HUE: Record<Hue, string> = {
  cream: 'var(--vine-cream)',
  pink: 'var(--vine-pink)',
  sky: 'var(--vine-sky)',
  blue: 'var(--vine-blue)',
  tan: 'var(--vine-tan)',
  brown: 'var(--vine-brown)',
};
const INK = 'var(--vine-ink)';

const delayStyle = (o: { x: number; y: number; delay: number }): CSSProperties => ({
  transformOrigin: `${o.x}px ${o.y}px`,
  animationDelay: `${o.delay.toFixed(2)}s`,
});

function OrnamentShape({ o }: { o: Ornament }) {
  const s = o.size;
  const fill = HUE[o.hue];
  switch (o.kind) {
    case 'blossom':
      // Plum blossom: five round petals around a tan centre with stamen dots.
      return (
        <g stroke={INK} strokeWidth={0.9}>
          {[0, 1, 2, 3, 4].map((i) => {
            const a = (i * 72 - 90) * (Math.PI / 180);
            return <circle key={i} cx={Math.cos(a) * s * 0.58} cy={Math.sin(a) * s * 0.58} r={s * 0.5} fill={fill} />;
          })}
          <circle r={s * 0.3} fill={HUE.tan} />
          <circle r={s * 0.1} fill={INK} stroke="none" />
        </g>
      );
    case 'bud':
      return (
        <g stroke={INK} strokeWidth={0.8}>
          <circle r={s} fill={fill} />
          <path d={`M${-s * 0.9} ${s * 0.4} L0 ${s * 0.9} L${s * 0.9} ${s * 0.4}`} fill="none" />
        </g>
      );
    case 'leaf':
      // Pointed, filled leaf with a pale midrib, as woven in the rug.
      return (
        <g>
          <path
            d={`M0 0 C${s * 0.3} ${-s * 0.34} ${s * 0.72} ${-s * 0.3} ${s} 0 C${s * 0.72} ${s * 0.3} ${s * 0.3} ${s * 0.34} 0 0Z`}
            fill={fill}
            stroke={INK}
            strokeWidth={0.8}
            strokeLinejoin="round"
          />
          <path d={`M${s * 0.15} 0 L${s * 0.75} 0`} stroke="var(--vine-cream)" strokeWidth={0.8} strokeLinecap="round" opacity={0.8} />
        </g>
      );
    case 'rosette':
      return (
        <g stroke={INK} strokeWidth={0.9} strokeLinejoin="round">
          {Array.from({ length: 8 }, (_, i) => (
            <path key={i} transform={`rotate(${i * 45})`} d={`M0 0 C${-s * 0.32} ${-s * 0.45} ${-s * 0.2} ${-s * 0.9} 0 ${-s} C${s * 0.2} ${-s * 0.9} ${s * 0.32} ${-s * 0.45} 0 0Z`} fill={i % 2 ? HUE.brown : fill} />
          ))}
          <circle r={s * 0.42} fill={HUE.cream} />
          <circle r={s * 0.2} fill={HUE.pink} />
        </g>
      );
  }
}

function CornerVines({ corner }: { corner: Corner }) {
  const art = useMemo(() => {
    const parts = corner.vines.map(drawVine);
    return { stems: parts.flatMap((p) => p.stems), ornaments: parts.flatMap((p) => p.ornaments) };
  }, [corner]);

  return (
    <svg
      viewBox={`0 0 ${corner.width} ${corner.height}`}
      preserveAspectRatio={corner.preserve}
      className={cx('vine-layer absolute overflow-visible', corner.className)}
    >
      <g fill="none" stroke={INK} strokeLinecap="round" strokeLinejoin="round">
        {art.stems.map((s, i) => (
          <path
            key={i}
            d={s.d}
            pathLength={1}
            strokeWidth={s.width}
            className="vine-stem"
            style={{ animationDelay: `${s.delay.toFixed(2)}s`, animationDuration: `${s.duration.toFixed(2)}s` }}
          />
        ))}
      </g>
      {art.ornaments.map((o, i) => (
        <g key={i} className="vine-bloom" style={delayStyle(o)}>
          <g transform={`translate(${o.x} ${o.y}) rotate(${o.angle})`}>
            <OrnamentShape o={o} />
          </g>
        </g>
      ))}
    </svg>
  );
}

export function VineBorder({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cx('pointer-events-none absolute inset-0 overflow-hidden [contain:strict] opacity-50 lg:opacity-100', className)}>
      {CORNERS.map((c) => <CornerVines key={c.id} corner={c} />)}
    </div>
  );
}
