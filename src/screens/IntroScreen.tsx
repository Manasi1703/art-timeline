import { loadModel } from '@/src/lib/detect';
import { RiArrowRightUpLine, RiCameraLine, RiImageLine } from '@remixicon/react';
import { useRef } from 'react';
import { Button } from '@/components/base/buttons/button';
import { Chip } from '@/components/base/badges/chip';
import { Skeleton } from '@/components/base/skeleton/skeleton';
import { Cutout } from '@/src/parts/Cutout';
import { plainYear, type IndexEntry } from '@/src/lib/timeline';
import { DESKTOP, useMediaQuery } from '@/src/lib/useMediaQuery';
import { cx } from '@/utils/cx';

interface IntroScreenProps {
  objects: IndexEntry[] | null; // null while index.json loads
  onPhoto: (url: string) => void;
  onExplore: (label: string) => void;
}

const SOURCES = 'The Met · Art Institute of Chicago · Cleveland · V&A · Minneapolis · Europeana · Wikimedia Commons';

export function IntroScreen({ objects, onPhoto, onExplore }: IntroScreenProps) {
  const desktop = useMediaQuery(DESKTOP);
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  // Start loading the photo detector while the person picks a photo.
  const warm = () => void loadModel().catch(() => undefined);
  const openCamera = () => { warm(); cameraRef.current?.click(); };
  const openLibrary = () => { warm(); libraryRef.current?.click(); };
  const takeFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onPhoto(URL.createObjectURL(file));
    e.target.value = '';
  };

  return (
    <section className="flex h-full flex-col" aria-labelledby="intro-title">
      <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-6 overflow-y-auto p-6 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:content-center lg:items-center lg:gap-16 lg:p-12">
        <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-3">
          <Chip variant="caption" color="soft" className="self-start">Time Lens</Chip>
          <h1 id="intro-title" className="text-title-1-semibold leading-[1.1] text-text-primary lg:text-large-title-semibold lg:leading-[1.05]">
            Any object,
            <br />
            <span className="text-text-tertiary">through 7,000 years of art.</span>
          </h1>
          <p className="text-body-regular text-text-secondary">
            Photograph something near you, or start with an object below. Slide through time to see how people made it
            and painted it.
          </p>
        </header>
        <PhotoActions className="hidden lg:flex" onCamera={openCamera} onLibrary={openLibrary} />
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-title-3-semibold text-text-primary">Explore now</h2>
            <p className="text-caption-1-regular text-text-tertiary">Ready instantly</p>
          </div>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
            {objects === null &&
              Array.from({ length: 4 }, (_, i) => (
                <li key={i}>
                  <Skeleton className="h-44 rounded-3xl" />
                </li>
              ))}
            {objects?.map((o, i) => (
              <li key={o.label} className={objects.length % 2 === 1 && i === objects.length - 1 ? 'col-span-2 lg:col-span-1' : undefined}>
                <button
                  type="button"
                  onClick={() => onExplore(o.label)}
                  className="group flex h-full w-full cursor-pointer flex-col gap-3 rounded-3xl border border-border-button-default bg-background-secondary-default p-3 text-start transition-colors hover:bg-background-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                >
                  <div className="grid h-28 w-full place-items-center lg:h-40">
                    {o.preview && <Cutout item={o.preview} maxHeight={desktop ? '10rem' : '7rem'} className="rounded-2xl" decorative />}
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <div className="flex min-w-0 flex-col">
                      <span className="text-body-semibold capitalize text-text-primary">{o.label}</span>
                      <span className="text-caption-1-regular text-text-tertiary">{o.count} works</span>
                      <span className="text-caption-1-regular tabular-nums text-text-tertiary">
                        {plainYear(o.yearMin)} – {o.yearMax}
                      </span>
                    </div>
                    <RiArrowRightUpLine
                      size={18}
                      aria-hidden
                      className="shrink-0 text-foreground-icon-tertiary transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                    />
                  </div>
                </button>
              </li>
            ))}
          </ul>
          <p className="text-caption-1-regular text-text-tertiary">
            Anything else works too: we search the museums live.
          </p>
        </div>
      </div>

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={takeFile} />
      <input ref={libraryRef} type="file" accept="image/*" hidden onChange={takeFile} />
      <footer className="border-t border-separator-border p-4 pb-6 lg:hidden">
        <PhotoActions onCamera={openCamera} onLibrary={openLibrary} centered />
      </footer>
    </section>
  );
}

interface PhotoActionsProps {
  onCamera: () => void;
  onLibrary: () => void;
  centered?: boolean;
  className?: string;
}

/** Camera + library buttons and the source credit: bottom bar on phones, under the headline on desktop. */
function PhotoActions({ onCamera, onLibrary, centered, className }: PhotoActionsProps) {
  return (
    <div className={cx('flex flex-col gap-2', className)}>
      <div className="grid grid-cols-2 gap-2 lg:max-w-sm">
        <Button leadingIcon={RiCameraLine} onClick={onCamera}>
          Take a photo
        </Button>
        <Button variant="secondary" leadingIcon={RiImageLine} onClick={onLibrary}>
          From library
        </Button>
      </div>
      <p className={cx('text-caption-2-regular text-text-tertiary', centered && 'text-center')}>{SOURCES}</p>
    </div>
  );
}
