import { RiArrowLeftLine, RiArrowLeftSLine, RiArrowRightSLine, RiFullscreenLine } from '@remixicon/react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/base/buttons/button';
import { Chip } from '@/components/base/badges/chip';
import { SegmentedControl, SegmentedControlItem } from '@/components/base/segmented-control/segmented-control';
import { Skeleton, SkeletonText } from '@/components/base/skeleton/skeleton';
import { Slider } from '@/components/base/slider/slider';
import { Spinner } from '@/components/base/spinner/spinner';
import { toast } from '@/components/base/toast/toast';
import { cx } from '@/utils/cx';
import { Cutout } from '@/src/parts/Cutout';
import { plainYear } from '@/src/lib/timeline';
import { STEPS, buildYearScale, yearTicks } from '@/src/lib/yearScale';
import type { LiveProgress } from '@/src/lib/live';
import type { Artwork, Filter } from '@/src/types';

interface TimelineScreenProps {
  label: string;
  items: Artwork[] | null;
  live: LiveProgress | null;
  youThumb: string | null;
  onBack: () => void;
  onOpen: (item: Artwork) => void;
}

export function TimelineScreen({ label, items, live, youThumb, onBack, onOpen }: TimelineScreenProps) {
  const [filter, setFilter] = useState<Filter>('all');
  // The slider moves through years, not list positions. Start at the earliest work.
  const [year, setYear] = useState<number | null>(null);

  const shown = useMemo(
    () => (items ?? []).filter((it) => filter === 'all' || it.kind === filter),
    [items, filter],
  );
  const scale = useMemo(() => buildYearScale(shown), [shown]);
  const ticks = useMemo(() => yearTicks(scale), [scale]);

  const currentYear = Math.min(Math.max(year ?? scale.minYear, scale.minYear), scale.maxYear);
  const index = shown.length ? scale.itemAt(currentYear) : -1;
  const current = shown[index];

  /** Jump to a neighbouring artwork: put the slider exactly on its year. */
  const step = (delta: number) => {
    const next = shown[Math.max(0, Math.min(shown.length - 1, index + delta))];
    if (next) setYear(next.year);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return; // the focused slider handles its own arrows
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    [shown[index + 1], shown[index - 1]].forEach((it) => {
      if (!it) return;
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = it.image;
    });
  }, [shown, index]);

  const title = label[0].toUpperCase() + label.slice(1);

  return (
    <section className="flex h-full flex-col" aria-label={`${title} through time`}>
      <header className="flex items-center gap-3 p-4">
        <Button variant="secondary" iconOnly leadingIcon={RiArrowLeftLine} aria-label="Back" onClick={onBack} />
        <p className="flex-1 text-headline-medium text-text-primary">{title} through time</p>
        {youThumb && (
          <img src={youThumb} alt="Your object" className="size-9 rounded-xl border border-border-button-default object-cover" />
        )}
      </header>

      <div className="px-4">
        <SegmentedControl
          aria-label="Filter"
          selectedKeys={[filter]}
          onSelectionChange={(keys) => {
            const [k] = [...keys];
            if (k) setFilter(k as Filter);
          }}
          className="w-full"
        >
          <SegmentedControlItem id="all" className="flex-1">All</SegmentedControlItem>
          <SegmentedControlItem id="object" className="flex-1">Real objects</SegmentedControlItem>
          <SegmentedControlItem id="depicted" className="flex-1">In artworks</SegmentedControlItem>
        </SegmentedControl>
      </div>

      {live && live.stage !== 'done' && (
        <div className="mx-4 mt-3 flex items-center gap-2 rounded-xl bg-background-secondary-default px-3 py-2" role="status">
          <Spinner size="sm" />
          <p className="text-body-2-regular text-text-secondary">
            {live.stage === 'searching'
              ? 'Searching seven open collections…'
              : `Checking artworks ${live.checked} of ${live.total} · ${live.found} found`}
          </p>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        {!items ? (
          <>
            <Skeleton className="h-16 w-40 rounded-2xl" />
            <Skeleton className="h-[38dvh] w-48 rounded-3xl" />
            <SkeletonText lines={2} className="w-56" />
          </>
        ) : !current ? (
          <p className="text-body-regular text-text-secondary">
            {live && live.stage !== 'done' ? 'Looking for the first match…' : 'No matches for this filter yet.'}
          </p>
        ) : (
          <>
            <p className="text-large-title-semibold tabular-nums text-text-primary" aria-live="polite">
              {plainYear(current.year)}
            </p>
            <button
              type="button"
              onClick={() => onOpen(current)}
              aria-label={`Open full artwork: ${current.title}`}
              className="group relative flex w-full cursor-pointer justify-center rounded-3xl transition-transform duration-300 hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
            >
              <Cutout
                item={current}
                className="shadow-lg"
                onError={() => toast.error('Image failed to load', { description: current.source })}
              />
              <span className="absolute end-3 bottom-3 grid size-8 place-items-center rounded-full bg-background-primary-default/90 text-foreground-icon-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                <RiFullscreenLine size={16} aria-hidden />
              </span>
            </button>
            <div className="flex max-w-xs flex-col items-center gap-1">
              <p className="text-headline-medium text-text-primary">{current.title}</p>
              <p className="text-body-2-regular text-text-secondary">
                {current.artist} · {current.dateDisplay}
              </p>
              <div className="mt-1 flex gap-1.5">
                <Chip variant="caption" color={current.kind === 'depicted' ? 'orange' : 'cyan'}>
                  {current.kind === 'depicted' ? 'In an artwork' : 'Real object'}
                </Chip>
                <Chip variant="caption" color="soft">{current.source}</Chip>
              </div>
            </div>
          </>
        )}
      </div>

      <footer className="flex flex-col gap-1 px-4 pb-6">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="small" iconOnly leadingIcon={RiArrowLeftSLine} aria-label="Previous artwork" onClick={() => step(-1)} disabled={index <= 0} />
          <div className="relative flex-1">
            {/* One mark per artwork, at its true place on the time axis. */}
            <div className="pointer-events-none absolute inset-x-0 -top-7 h-6" aria-hidden>
              {shown.map((it, i) => (
                <span
                  key={it.id}
                  className={cx(
                    'absolute bottom-0 w-px -translate-x-1/2 transition-all duration-200',
                    it.kind === 'depicted' ? 'bg-chart-1' : 'bg-text-tertiary',
                    i === index ? 'h-full w-0.5 opacity-100' : 'h-2/5 opacity-40',
                  )}
                  style={{ left: `${(scale.toPos(it.year) / STEPS) * 100}%` }}
                />
              ))}
            </div>
            <Slider
              thumbLabel="Year"
              minValue={0}
              maxValue={STEPS}
              step={1}
              value={scale.toPos(currentYear)}
              onChange={(v) => setYear(scale.toYear(v as number))}
              formatValue={(v) => plainYear(scale.toYear(v))}
              isDisabled={!shown.length}
            />
          </div>
          <Button variant="ghost" size="small" iconOnly leadingIcon={RiArrowRightSLine} aria-label="Next artwork" onClick={() => step(1)} disabled={index >= shown.length - 1} />
        </div>
        <div className="relative mx-10 h-4 text-caption-1-regular tabular-nums text-text-tertiary" aria-hidden>
          {ticks.map((t) => (
            <span key={t.year} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${(t.pos / STEPS) * 100}%` }}>
              {plainYear(t.year)}
            </span>
          ))}
        </div>
      </footer>
    </section>
  );
}
