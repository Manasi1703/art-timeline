import { useState } from 'react';
import { Skeleton } from '@/components/base/skeleton/skeleton';
import { cx } from '@/utils/cx';
import { paddedBox } from '@/src/lib/timeline';
import type { CutoutItem } from '@/src/types';

interface CutoutProps {
  item: CutoutItem;
  onError?: () => void;
  className?: string;
  /** Tallest the frame may get (CSS length). Width follows the aspect ratio but never exceeds the parent. */
  maxHeight?: string;
  /** Hide from assistive tech when the surrounding control already names the object. */
  decorative?: boolean;
}

/**
 * Shows only the detected object: the frame takes the box's aspect ratio and the
 * museum image is scaled and offset inside it. No pixels are copied or stored.
 */
export function Cutout({ item, onError, className, maxHeight = '36dvh', decorative = false }: CutoutProps) {
  // Track by item id so a new item never inherits the previous one's state.
  const [status, setStatus] = useState<{ id: string; state: 'loaded' | 'failed' } | null>(null);
  const state = status?.id === item.id ? status.state : 'loading';
  const loaded = state === 'loaded';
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
        alt={decorative ? '' : `${item.title}, detail`}
        referrerPolicy="no-referrer"
        decoding="async"
        // A cached image can finish before React attaches onLoad: check on mount too.
        ref={(img) => {
          if (img?.complete && img.naturalWidth > 0 && !loaded) setStatus({ id: item.id, state: 'loaded' });
        }}
        onLoad={() => setStatus({ id: item.id, state: 'loaded' })}
        onError={() => {
          setStatus({ id: item.id, state: 'failed' });
          onError?.();
        }}
        className={cx('absolute max-w-none transition-opacity duration-300', loaded ? 'opacity-100' : 'opacity-0')}
        style={{
          width: `${100 / box.w}%`,
          left: `${(-box.x / box.w) * 100}%`,
          top: `${(-box.y / box.h) * 100}%`,
        }}
      />
      {state === 'loading' && <Skeleton className="absolute inset-0 rounded-3xl" />}
      {state === 'failed' && (
        <p className="absolute inset-0 grid place-items-center p-4 text-center text-caption-1-regular text-text-tertiary">
          Image unavailable
        </p>
      )}
    </div>
  );
}
