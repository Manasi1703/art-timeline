import type { Box } from '@/src/types';

/** Promise wrapper around the vision worker. One worker, requests queued by id. */
let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
const progressListeners = new Set<(model: string, pct: number) => void>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('../workers/vision.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent) => {
    const msg = e.data;
    if (msg.type === 'model-progress') {
      progressListeners.forEach((fn) => fn(msg.model, msg.progress));
      return;
    }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.ok) p.resolve(msg.result);
    else p.reject(new Error(msg.error));
  };
  return worker;
}

function call<T>(payload: object): Promise<T> {
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    getWorker().postMessage({ id, ...payload });
  });
}

export function onModelProgress(fn: (model: string, pct: number) => void): () => void {
  progressListeners.add(fn);
  return () => progressListeners.delete(fn);
}

/** CLIP zero-shot: how well each label describes the image (image given as a URL, data URL works). */
export function classify(url: string, labels: readonly string[]) {
  return call<{ label: string; score: number }[]>({ type: 'classify', url, labels: [...labels] });
}

/** CLIP crop search: best window containing the object in an image, or null if it isn't there. */
export function locateObject(url: string, label: string) {
  return call<{ score: number; aspect: number; box: Box } | null>({ type: 'locate', url, label });
}

/** Starts the CLIP download early (cached by the browser after the first visit). */
export function warmVision(): Promise<void> {
  return call<void>({ type: 'warm' });
}

/** How strongly CLIP reads the picture as showing nudity (0–1). */
export function explicitScore(url: string): Promise<number> {
  return call<number>({ type: 'explicit', url });
}
