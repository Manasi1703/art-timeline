import { useCallback, useState } from 'react';
import { Toaster, toast } from '@/components/base/toast/toast';
import { cropToDataUrl, loadModel } from '@/src/lib/detect';
import { loadIndex } from '@/src/lib/timeline';
import { ArtworkModal } from '@/src/screens/ArtworkModal';
import { IntroScreen } from '@/src/screens/IntroScreen';
import { PhotoScreen } from '@/src/screens/PhotoScreen';
import { TimelineScreen } from '@/src/screens/TimelineScreen';
import { VerifyDrawer } from '@/src/screens/VerifyDrawer';
import type { Artwork, PhotoDetection } from '@/src/types';

type Screen = 'intro' | 'photo' | 'time';
const SAMPLE = '/assets/sample-bottle.jpg';

loadModel(); // warm the in-browser detector while the user reads the intro

export function App() {
  const [screen, setScreen] = useState<Screen>('intro');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [picked, setPicked] = useState<PhotoDetection | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const [label, setLabel] = useState('bottle');
  const [items, setItems] = useState<Artwork[] | null>(null);
  const [open, setOpen] = useState<Artwork | null>(null);

  const startWithPhoto = (url: string) => {
    setPhotoUrl(url);
    setScreen('photo');
  };

  const pick = useCallback(
    (d: PhotoDetection) => {
      setPicked(d);
      if (photoUrl) cropToDataUrl(photoUrl, d.box).then(setThumb).catch(() => setThumb(null));
    },
    [photoUrl],
  );

  const confirm = (choice: string) => {
    setPicked(null);
    setLabel(choice);
    setItems(null);
    setScreen('time');
    loadIndex(choice)
      .then(setItems)
      .catch((err: unknown) => {
        console.error('[time-lens] index load failed', err);
        setItems([]);
        toast.error('Could not load the museum index', { description: 'Run npm run build-index first.' });
      });
  };

  return (
    <div className="min-h-dvh bg-background-full">
      <main className="relative mx-auto h-dvh max-w-[460px] overflow-hidden bg-background-primary-default shadow-xl">
        {screen === 'intro' && <IntroScreen onPhoto={startWithPhoto} sampleUrl={SAMPLE} />}
        {screen === 'photo' && photoUrl && (
          <PhotoScreen photoUrl={photoUrl} onBack={() => setScreen('intro')} onPick={pick} />
        )}
        {screen === 'time' && (
          <TimelineScreen label={label} items={items} youThumb={thumb} onBack={() => setScreen('photo')} onOpen={setOpen} />
        )}
      </main>
      <VerifyDrawer detection={picked} thumbUrl={thumb} onClose={() => setPicked(null)} onConfirm={confirm} />
      <ArtworkModal item={open} onClose={() => setOpen(null)} />
      <Toaster />
    </div>
  );
}
