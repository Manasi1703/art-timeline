import { useCallback, useEffect, useRef, useState } from 'react';
import { Toaster, toast } from '@/components/base/toast/toast';
import { cropToDataUrl } from '@/src/lib/detect';
import { DESKTOP } from '@/src/lib/useMediaQuery';
import { VineBorder } from '@/src/parts/VineBorder';
import { liveSearch, type LiveProgress } from '@/src/lib/live';
import { loadIndex, loadIndexList, type IndexEntry } from '@/src/lib/timeline';
import { classify, explicitScore } from '@/src/lib/vision';
import { VOCAB, topLabels } from '@/src/lib/vocab';
import { ArtworkModal } from '@/src/screens/ArtworkModal';
import { IntroScreen } from '@/src/screens/IntroScreen';
import { PhotoScreen } from '@/src/screens/PhotoScreen';
import { TimelineScreen } from '@/src/screens/TimelineScreen';
import { VerifyDrawer, type Guess } from '@/src/screens/VerifyDrawer';
import type { Artwork, PhotoDetection } from '@/src/types';

/** Paintings checked live on phones for precomputed objects (each one runs CLIP on the device). */
const PHONE_PAINTINGS = 8;

/** CLIP nudity share at or above which an uploaded photo is refused (everyday photos 0.02–0.10, nudes 0.47–0.79). */
const EXPLICIT_LIMIT = 0.35;

type Screen = 'intro' | 'photo' | 'time';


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

  // Uploaded photos are checked for nudity before they can be used. The photo never leaves the device,
  // but an explicit one must not reach the museum search. Fails closed: an unchecked photo is not used.
  // The check runs when an object is tapped, not on upload: CLIP then loads after the object detector
  // is done, so the two models never load at once (in-app browsers like X's run out of memory).
  const photoChecks = useRef(new Map<string, Promise<boolean | null>>());

  const rejectPhoto = (description: string) => {
    setVerifyOpen(false);
    setPhotoUrl(null);
    setScreen('intro');
    toast.error('This photo can’t be used', { description });
  };

  /** Cached per photo, so tapping a second object does not check the same photo again. */
  const checkPhoto = (url: string) => {
    let check = photoChecks.current.get(url);
    if (!check) {
      check = explicitScore(url).then(
        (score) => score < EXPLICIT_LIMIT,
        (err: unknown) => {
          console.error('[time-lens] photo check failed', err);
          return null;
        },
      );
      photoChecks.current.set(url, check);
    }
    return check;
  };

  const startWithPhoto = (url: string) => {
    setPhotoUrl(url);
    setScreen('photo');
  };

  const pick = useCallback(
    async (d: PhotoDetection) => {
      if (!photoUrl) return;
      setVerifyOpen(true);
      setGuesses(null);
      const ok = await checkPhoto(photoUrl);
      if (ok === false) return rejectPhoto('It looks like it may contain nudity. Try a photo of an everyday object.');
      if (ok === null) return rejectPhoto('We couldn’t check it. Check your connection and try again.');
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- checkPhoto and rejectPhoto only touch refs and setters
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
    // Live finds arrive one by one; add them in batches so the timeline re-sorts and redraws
    // a few times rather than once per artwork (that redraw is what made phones lag).
    const pending: Artwork[] = [];
    let flushTimer: number | undefined;
    const flush = () => {
      flushTimer = undefined;
      if (controller.signal.aborted || !pending.length) return;
      const batch = pending.splice(0);
      setItems((prev) => [...(prev ?? []), ...batch].sort((a, b) => a.year - b.year));
    };
    const addItem = (item: Artwork) => {
      pending.push(item);
      flushTimer ??= window.setTimeout(flush, 600);
    };
    // Checking paintings runs CLIP on the device. Phones with precomputed results check only a few.
    const runLive = (skip: ReadonlySet<string>, maxPaintings: number) =>
      liveSearch(choice, addItem, setLive, controller.signal, { skip, maxPaintings })
        .then(flush)
        .catch((err: unknown) => {
          console.error('[time-lens] live search failed', err);
          toast.error('Live search failed', { description: 'Check your connection and try again.' });
        });
    const roomy = window.matchMedia(DESKTOP).matches;

    if (!indexed.has(choice)) {
      setItems([]);
      runLive(new Set(), Infinity);
      return;
    }
    loadIndex(choice)
      .then((list) => {
        if (controller.signal.aborted) return;
        setItems(list);
        runLive(new Set(list.map((it) => it.id)), roomy ? Infinity : PHONE_PAINTINGS);
      })
      .catch((err: unknown) => {
        console.error('[time-lens] index load failed', err);
        setItems([]);
        toast.error('Could not load the museum index');
        runLive(new Set(), Infinity);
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
