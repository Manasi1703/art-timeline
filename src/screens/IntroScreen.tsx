import { RiCameraLine, RiImageLine } from '@remixicon/react';
import { useRef } from 'react';
import { Button } from '@/components/base/buttons/button';
import { Chip } from '@/components/base/badges/chip';

interface IntroScreenProps {
  onPhoto: (url: string) => void;
  sampleUrl: string;
}

export function IntroScreen({ onPhoto, sampleUrl }: IntroScreenProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <section className="flex h-full flex-col justify-end gap-6 p-6 pb-10" aria-labelledby="intro-title">
      <Chip variant="caption" color="soft" className="self-start">Time Lens · prototype</Chip>
      <div className="flex flex-col gap-3">
        <h1 id="intro-title" className="text-title-1-semibold text-text-primary">
          Point at an object.
          <br />
          <span className="text-text-tertiary">See it through time.</span>
        </h1>
        <p className="text-body-regular text-text-secondary">
          Take a photo of something near you. We find it in museum collections and artworks, from ancient flasks to
          Dutch still lifes.
        </p>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onPhoto(URL.createObjectURL(file));
          e.target.value = '';
        }}
      />
      <div className="flex flex-col gap-2">
        <Button leadingIcon={RiCameraLine} onClick={() => fileRef.current?.click()}>
          Take a photo
        </Button>
        <Button variant="secondary" leadingIcon={RiImageLine} onClick={() => onPhoto(sampleUrl)}>
          Try the sample bottle
        </Button>
      </div>
      <p className="text-caption-1-regular text-text-tertiary">
        Images and data from open-access APIs: The Met, Art Institute of Chicago, Cleveland Museum of Art, Victoria and
        Albert Museum, Minneapolis Institute of Art, Europeana and Wikimedia Commons. Open-licence works only.
      </p>
    </section>
  );
}
