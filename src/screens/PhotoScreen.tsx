import { RiArrowLeftLine } from '@remixicon/react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/base/buttons/button';
import { Chip } from '@/components/base/badges/chip';
import { Spinner } from '@/components/base/spinner/spinner';
import { toast } from '@/components/base/toast/toast';
import { detectInPhoto } from '@/src/lib/detect';
import type { PhotoDetection } from '@/src/types';

interface PhotoScreenProps {
  photoUrl: string;
  onBack: () => void;
  onPick: (d: PhotoDetection) => void;
}

/** Shows the photo with tappable boxes around detected objects. Tapping elsewhere picks manually. */
export function PhotoScreen({ photoUrl, onBack, onPick }: PhotoScreenProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [detections, setDetections] = useState<PhotoDetection[] | null>(null);

  useEffect(() => {
    let alive = true;
    setDetections(null);
    const img = imgRef.current;
    if (!img) return;
    img
      .decode()
      .then(() => detectInPhoto(img))
      .then((d) => alive && setDetections(d))
      .catch((err: unknown) => {
        console.error('[time-lens] detection failed', err);
        if (!alive) return;
        setDetections([]);
        toast.error('Could not detect objects', { description: 'Tap the object to choose it yourself.' });
      });
    return () => {
      alive = false;
    };
  }, [photoUrl]);

  const pickAt = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const cx = (e.clientX - r.left) / r.width;
    const cy = (e.clientY - r.top) / r.height;
    onPick({ label: null, score: 0, box: { x: Math.max(0, cx - 0.2), y: Math.max(0, cy - 0.2), w: 0.4, h: 0.4 } });
  };

  return (
    <section className="dark flex h-full flex-col bg-background-full" aria-label="Choose the object">
      <header className="flex items-center gap-3 p-4">
        <Button variant="secondary" iconOnly leadingIcon={RiArrowLeftLine} aria-label="Back" onClick={onBack} />
        <p className="flex-1 text-body-medium text-text-primary">
          {detections ? 'Tap the object you want to explore' : 'Looking at your photo…'}
        </p>
        {!detections && <Spinner size="sm" />}
      </header>

      <div className="grid min-h-0 flex-1 place-items-center px-3 pb-4">
        <div className="relative max-h-full" onClick={pickAt}>
          <img ref={imgRef} src={photoUrl} alt="Your photo" className="block max-h-[calc(100dvh-120px)] max-w-full rounded-3xl" />
          {detections?.map((d, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Choose ${d.label}`}
              onClick={(e) => {
                e.stopPropagation();
                onPick(d);
              }}
              className="group absolute cursor-pointer rounded-2xl border-2 border-text-primary bg-text-primary/5 transition-colors hover:bg-text-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
              style={{
                left: `${d.box.x * 100}%`,
                top: `${d.box.y * 100}%`,
                width: `${d.box.w * 100}%`,
                height: `${d.box.h * 100}%`,
              }}
            >
              <Chip color="gray" className="absolute start-2 top-2 capitalize">{d.label}</Chip>
              <span className="absolute start-1/2 top-1/2 size-3.5 -translate-1/2 rounded-full bg-text-primary motion-safe:animate-ping" />
              <span className="absolute start-1/2 top-1/2 size-3.5 -translate-1/2 rounded-full bg-text-primary" />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
