import { useCallback, useEffect, useRef, useState } from 'react';
import { Toaster, toast } from '@/components/base/toast/toast';
import { cropToDataUrl, loadModel } from '@/src/lib/detect';
import { VineBorder } from '@/src/parts/VineBorder';
import { liveSearch, type LiveProgress } from '@/src/lib/live';
import { loadIndex, loadIndexList, type IndexEntry } from '@/src/lib/timeline';
import { classify } from '@/src/lib/vision';
import { VOCAB, topLabels } from '@/src/lib/vocab';
import { ArtworkModal } from '@/src/screens/ArtworkModal';
import { IntroScreen } from '@/src/screens/IntroScreen';
import { PhotoScreen } from '@/src/screens/PhotoScreen';
import { TimelineScreen } from '@/src/screens/TimelineScreen';
import { VerifyDrawer, type Guess } from '@/src/screens/VerifyDrawer';
import type { Artwork, PhotoDetection } from '@/src/types';

type Screen = 'intro' | 'photo' | 'time';

loadModel(); // warm the in-browser box detector while the user reads the intro

/** CLIP's top guesses, with the box detector's label kept as a fallback option. */
function mergeGuesses(clip: Guess[], coco: PhotoDetection): Guess[] {
  const out = topLabels(clip, 3);
  if (coco.label && !out.some((g) => g.label === coco.label)) out.push({ label: coco.label, score: coco.score });
  return out;
}

export function App() {
  const [screen, setScreen] = useState<Screen>('intro');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [guesses, setGuesses] = useState<Guess[] | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const [indexList, setIndexList] = useState<IndexEntry[] | null>(null);
  const indexed = new Set((indexList ?? []).map((e) => e.label));
  const [label, setLabel] = useState('bottle');
  const [items, setItems] = useState<Artwork[] | null>(null);
  const [live, setLive] = useState<LiveProgress | null>(null);
  const [open, setOpen] = useState<Artwork | null>(null);
  const liveAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    loadIndexList().then(setIndexList);
  }, []);

  const startWithPhoto = (url: string) => {
    setPhotoUrl(url);
    setScreen('photo');
  };

  const pick = useCallback(
    async (d: PhotoDetection) => {
      if (!photoUrl) return;
      setVerifyOpen(true);
      setGuesses(null);
      try {
        const crop = await cropToDataUrl(photoUrl, d.box);
        setThumb(crop);
        const clip = await classify(crop, VOCAB);
        setGuesses(mergeGuesses(clip, d));
      } catch (err: unknown) {
        console.error('[time-lens] naming failed', err);
        setGuesses(d.label ? [{ label: d.label, score: d.score }] : []);
      }
    },
    [photoUrl],
  );

  const confirm = (choice: string) => {
    liveAbort.current?.abort();
    setVerifyOpen(false);
    setLabel(choice);
    setItems(null);
    setLive(null);
    setScreen('time');

    // Every object searches the museums live. Precomputed objects show their index first,
    // and live finds are merged in on top (ids already shown are skipped).
    const controller = new AbortController();
    liveAbort.current = controller;
    const addItem = (item: Artwork) =>
      setItems((prev) => [...(prev ?? []), item].sort((a, b) => a.year - b.year));
    const runLive = (skip: ReadonlySet<string>) =>
      liveSearch(choice, addItem, setLive, controller.signal, { skip }).catch((err: unknown) => {
        console.error('[time-lens] live search failed', err);
        toast.error('Live search failed', { description: 'Check your connection and try again.' });
      });

    if (!indexed.has(choice)) {
      setItems([]);
      runLive(new Set());
      return;
    }
    loadIndex(choice)
      .then((list) => {
        if (controller.signal.aborted) return;
        setItems(list);
        runLive(new Set(list.map((it) => it.id)));
      })
      .catch((err: unknown) => {
        console.error('[time-lens] index load failed', err);
        setItems([]);
        toast.error('Could not load the museum index');
        runLive(new Set());
      });
  };

  const leaveTimeline = () => {
    liveAbort.current?.abort();
    setScreen(photoUrl && thumb ? 'photo' : 'intro');
  };

  return (
    <div className="min-h-dvh bg-background-full">
      <main className="relative mx-auto h-dvh w-full max-w-[460px] overflow-hidden bg-background-primary-default shadow-xl lg:max-w-none lg:shadow-none">
        {/* Mounted once for the whole session, so the vines grow on first load and then stay put. */}
        <VineBorder />
        <div className="relative z-10 h-full">
        {screen === 'intro' && (
          <IntroScreen
            objects={indexList}
            onPhoto={startWithPhoto}
            onExplore={(l) => {
              setThumb(null);
              confirm(l);
            }}
          />
        )}
        {screen === 'photo' && photoUrl && (
          <PhotoScreen photoUrl={photoUrl} onBack={() => setScreen('intro')} onPick={pick} />
        )}
        {screen === 'time' && (
          <TimelineScreen label={label} items={items} live={live} youThumb={thumb} onBack={leaveTimeline} onOpen={setOpen} />
        )}
        </div>
      </main>
      <VerifyDrawer
        isOpen={verifyOpen}
        guesses={guesses}
        thumbUrl={thumb}
        indexed={indexed}
        onClose={() => setVerifyOpen(false)}
        onConfirm={confirm}
      />
      <ArtworkModal item={open} onClose={() => setOpen(null)} />
      <Toaster />
    </div>
  );
}
