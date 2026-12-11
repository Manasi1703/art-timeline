import { useState } from 'react';
import { Skeleton } from '@/components/base/skeleton/skeleton';
import { cx } from '@/utils/cx';
import { paddedBox } from '@/src/lib/timeline';
import type { Artwork } from '@/src/types';

interface CutoutProps {
  item: Artwork;
  onError?: () => void;
  className?: string;
  /** Tallest the frame may get (CSS length). Width follows the aspect ratio but never exceeds the parent. */
  maxHeight?: string;
}

/**
 * Shows only the detected object: the frame takes the box's aspect ratio and the
 * museum image is scaled and offset inside it. No pixels are copied or stored.
 */
export function Cutout({ item, onError, className, maxHeight = '36dvh' }: CutoutProps) {
  const [loaded, setLoaded] = useState(false);
  const box = paddedBox(item.detection.box);
  const boxAspect = (box.w * item.detection.aspect) / box.h;

  return (
    <div
      className={cx('relative overflow-hidden rounded-3xl border border-border-button-default bg-background-secondary-default', className)}
      style={{ aspectRatio: String(boxAspect), width: `min(100%, calc(${maxHeight} * ${boxAspect.toFixed(4)}))` }}
    >
      <img
        key={item.id}
        src={item.image}
        alt={`${item.title}, detail`}
        referrerPolicy="no-referrer"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={onError}
        className={cx('absolute max-w-none transition-opacity duration-300', loaded ? 'opacity-100' : 'opacity-0')}
        style={{
          width: `${100 / box.w}%`,
          left: `${(-box.x / box.w) * 100}%`,
          top: `${(-box.y / box.h) * 100}%`,
        }}
      />
      {!loaded && <Skeleton className="absolute inset-0 rounded-3xl" />}
    </div>
  );
}
