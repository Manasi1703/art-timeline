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
import { DESKTOP, useMediaQuery } from '@/src/lib/useMediaQuery';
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
  const marks = useMemo(
    () =>
      shown.map((it) => (
        <span
          key={it.id}
          className={cx('absolute bottom-0 h-2/5 w-px -translate-x-1/2 opacity-40', it.kind === 'depicted' ? 'bg-chart-1' : 'bg-text-tertiary')}
          style={{ left: `${(scale.toPos(it.year) / STEPS) * 100}%` }}
        />
      )),
    [shown, scale],
  );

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
  const desktop = useMediaQuery(DESKTOP);

  return (
    <section className="flex h-full flex-col" aria-label={`${title} through time`}>
      <header className="mx-auto flex w-full max-w-6xl items-center gap-3 p-4 lg:px-10 lg:pt-8">
        <Button variant="secondary" iconOnly leadingIcon={RiArrowLeftLine} aria-label="Back" onClick={onBack} />
        <p className="flex-1 text-title-3-semibold text-text-primary lg:text-title-2-semibold">{title} through time</p>
        {youThumb && (
          <img src={youThumb} alt="Your object" className="size-9 rounded-xl border border-border-button-default object-cover" />
        )}
      </header>

      <div className="mx-auto w-full max-w-6xl px-4 lg:px-10">
        <SegmentedControl
          aria-label="Filter"
          selectedKeys={[filter]}
          onSelectionChange={(keys) => {
            const [k] = [...keys];
            if (k) setFilter(k as Filter);
          }}
          className="w-full lg:w-auto"
        >
          <SegmentedControlItem id="all" className="flex-1">All</SegmentedControlItem>
          <SegmentedControlItem id="object" className="flex-1">Real objects</SegmentedControlItem>
          <SegmentedControlItem id="depicted" className="flex-1">In artworks</SegmentedControlItem>
        </SegmentedControl>
      </div>

      {live && live.stage !== 'done' && (
        <div className="mx-4 mt-3 flex items-center gap-2 self-center rounded-xl lg:mx-auto lg:w-full lg:max-w-[calc(72rem-5rem)] bg-background-secondary-default px-3 py-2" role="status">
          <Spinner size="sm" />
          <p className="text-body-2-regular text-text-secondary">
            {live.stage === 'searching'
              ? 'Searching eight open collections live…'
              : `Live: checked ${live.checked} of ${live.total} · ${live.found} new`}
          </p>
        </div>
      )}

      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col items-center justify-center-safe gap-3 overflow-y-auto px-6 text-center lg:flex-row lg:gap-16 lg:px-10 lg:pb-6">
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
            <div className="flex w-full flex-col items-center gap-3 lg:w-[min(55%,38rem)] lg:shrink-0">
            {/* Phones: the year sits above the cutout. Desktop: it moves above the title (below). */}
            <p className="text-large-title-semibold tabular-nums text-text-primary lg:hidden" aria-live="polite">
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
                maxHeight={desktop ? 'min(50dvh, 100dvh - 25rem)' : 'min(36dvh, 100dvh - 28rem)'}
                className="shadow-lg"
                onError={() => toast.error('Image failed to load', { description: current.source })}
              />
              <span className="absolute end-3 bottom-3 grid size-8 lg:hidden place-items-center rounded-full bg-background-primary-default/90 text-foreground-icon-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                <RiFullscreenLine size={16} aria-hidden />
              </span>
            </button>
            </div>
            <div className="flex max-w-xs flex-col items-center gap-1 lg:max-w-sm lg:flex-1 lg:items-start lg:gap-2 lg:text-start">
              <p className="hidden text-large-title-semibold tabular-nums text-text-primary lg:mb-1 lg:block lg:text-[3rem] lg:leading-[1.1]" aria-live="polite">
                {plainYear(current.year)}
              </p>
              <p className="text-title-3-semibold text-text-primary lg:text-title-2-semibold">{current.title}</p>
              <p className="text-body-2-regular text-text-secondary">
                {current.artist} · {current.dateDisplay}
              </p>
              <div className="mt-1 flex flex-wrap justify-center gap-1.5 lg:justify-start">
                <Chip variant="caption" color={current.kind === 'depicted' ? 'orange' : 'cyan'}>
                  {current.kind === 'depicted' ? 'In an artwork' : 'Real object'}
                </Chip>
                <Chip variant="caption" color="soft">{current.source}</Chip>
              </div>
              <Button variant="secondary" size="small" leadingIcon={RiFullscreenLine} className="mt-3 hidden lg:inline-flex" onClick={() => onOpen(current)}>
                See full artwork
              </Button>
            </div>
          </>
        )}
      </div>

      {/* pt-8 reserves room for the year marks drawn above the slider, so they never cover the chips. */}
      <footer className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 pt-8 pb-6 lg:px-10 lg:pb-6">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="small" iconOnly leadingIcon={RiArrowLeftSLine} aria-label="Previous artwork" onClick={() => step(-1)} disabled={index <= 0} />
          <div className="relative flex-1">
            {/* One mark per artwork, at its true place on the time axis. The strip is memoised so
                dragging the slider only moves the single highlighted mark, not hundreds of ticks. */}
            <div className="pointer-events-none absolute inset-x-0 -top-7 h-6" aria-hidden>
              {marks}
              {current && (
                <span
                  className={cx('absolute bottom-0 h-full w-0.5 -translate-x-1/2', current.kind === 'depicted' ? 'bg-chart-1' : 'bg-text-tertiary')}
                  style={{ left: `${(scale.toPos(current.year) / STEPS) * 100}%` }}
                />
              )}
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
