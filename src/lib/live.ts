// Live mode: for objects not precomputed, search open museum APIs from the browser and
// locate the object in each image with CLIP crop search (in a worker). Results stream in as found.
import { locateObject, warmVision } from '@/src/lib/vision';
import { MAX_YEAR } from '@/src/lib/timeline';
import { parseYear } from '@/src/lib/years';
import type { Artwork, ArtworkKind } from '@/src/types';

type Candidate = Omit<Artwork, 'detection'>;

const FREE_TO_USE = /no known restrictions|not aware of any u\.?s\.? copyright|public domain/i;
const PAINTING = /paint|drawing|print|watercolor|etching|engraving|lithograph|photograph|woodblock/i;
const kindOf = (classification: string, title: string): ArtworkKind =>
  /still life|interior|scene/i.test(title) || PAINTING.test(classification) ? 'depicted' : 'object';

async function getJson<T>(url: string, retries = 1): Promise<T | null> {
  try {
    // No Referer: AIC's CDN rejects cross-site requests that carry one.
    const res = await fetch(url, { signal: AbortSignal.timeout(20000), referrerPolicy: 'no-referrer' });
    if (res.ok) return (await res.json()) as T;
    if (res.status < 500 && res.status !== 429) return null;
  } catch {
    // Network or CORS failure: museum error responses often lack CORS headers. Retry below.
  }
  if (retries <= 0) return null;
  await new Promise((resolve) => setTimeout(resolve, 800));
  return getJson<T>(url, retries - 1);
}

/* eslint-disable @typescript-eslint/no-explicit-any -- museum API payloads are untyped JSON */
async function fromAIC(q: string): Promise<Candidate[]> {
  const fields = 'id,title,date_start,date_display,artist_display,image_id,is_public_domain,classification_title,medium_display';
  const json = await getJson<any>(`https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(q)}&limit=60&fields=${fields}`);
  return (json?.data ?? [])
    .filter((a: any) => a.image_id && a.is_public_domain && a.date_start != null)
    .map((a: any) => ({
      id: `aic-${a.id}`, source: 'Art Institute of Chicago', title: a.title,
      artist: (a.artist_display || '').split('\n')[0] || 'Unknown artist', year: a.date_start,
      dateDisplay: a.date_display || String(a.date_start), medium: a.medium_display || '',
      classification: a.classification_title || '', kind: kindOf(a.classification_title || '', a.title),
      image: `https://www.artic.edu/iiif/2/${a.image_id}/full/843,/0/default.jpg`, url: `https://www.artic.edu/artworks/${a.id}`,
    }));
}

async function fromMet(q: string): Promise<Candidate[]> {
  const search = await getJson<any>(`https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&q=${encodeURIComponent(q)}&limit=40`);
  const objs = await Promise.all(
    (search?.objectIDs ?? []).slice(0, 40).map((id: number) => getJson<any>(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`)),
  );
  return objs
    .filter((o: any) => o?.isPublicDomain && o.primaryImageSmall)
    .map((o: any) => ({
      id: `met-${o.objectID}`, source: 'The Met', title: o.title || 'Untitled',
      artist: o.artistDisplayName || o.culture || 'Unknown maker', year: o.objectBeginDate,
      dateDisplay: o.objectDate || String(o.objectBeginDate), medium: o.medium || '',
      classification: o.classification || '', kind: kindOf(o.classification || '', o.title || ''),
      image: o.primaryImageSmall, url: o.objectURL,
    }));
}

async function fromVAM(q: string): Promise<Candidate[]> {
  const json = await getJson<any>(`https://api.vam.ac.uk/v2/objects/search?q=${encodeURIComponent(q)}&images_exist=1&page_size=60`);
  return (json?.records ?? [])
    .map((r: any) => ({ r, year: parseYear(r._primaryDate) }))
    .filter(({ r, year }: any) => year != null && r._images?._iiif_image_base_url)
    .map(({ r, year }: any) => ({
      id: `vam-${r.systemNumber}`, source: 'Victoria and Albert Museum', title: r._primaryTitle || r.objectType || 'Untitled',
      artist: r._primaryMaker?.name || r._primaryPlace || 'Unknown maker', year, dateDisplay: r._primaryDate,
      medium: '', classification: r.objectType || '', kind: kindOf(r.objectType || '', r._primaryTitle || ''),
      image: `${r._images._iiif_image_base_url}full/!900,900/0/default.jpg`, url: `https://collections.vam.ac.uk/item/${r.systemNumber}/`,
    }));
}

async function fromMia(q: string): Promise<Candidate[]> {
  const json = await getJson<any>(`https://search.artsmia.org/${encodeURIComponent(q)}?size=60`);
  return (json?.hits?.hits ?? [])
    .map((h: any) => h._source)
    .filter((s: any) => s.rights_type === 'Public Domain' && s.image === 'valid' && s.public_access && parseYear(s.dated) != null)
    .map((s: any) => ({
      id: `mia-${s.id}`, source: 'Minneapolis Institute of Art', title: s.title || 'Untitled',
      artist: s.artist || 'Unknown maker', year: parseYear(s.dated) as number, dateDisplay: s.dated,
      medium: (s.medium || '').split('\n')[0], classification: s.classification || '', kind: kindOf(s.classification || '', s.title || ''),
      image: `https://1.api.artsmia.org/800/${s.id}.jpg`, url: `https://collections.artsmia.org/art/${s.id}`,
    }));
}

async function fromWikidata(label: string): Promise<Candidate[]> {
  const found = await getJson<any>(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(label)}&language=en&type=item&limit=1&format=json&origin=*`,
  );
  const qid = found?.search?.[0]?.id;
  if (!qid) return [];
  const query = `SELECT ?w ?wLabel ?img ?d ?creatorLabel ?collLabel WHERE {
    ?w wdt:P180/wdt:P279* wd:${qid}; wdt:P18 ?img; wdt:P571 ?d.
    OPTIONAL { ?w wdt:P170 ?creator } OPTIONAL { ?w wdt:P195 ?coll }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } LIMIT 80`;
  const json = await getJson<any>(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`);
  const seen = new Set<string>();
  return (json?.results?.bindings ?? [])
    .map((b: any) => ({ b, year: parseInt(b.d.value, 10) * (b.d.value.startsWith('-') ? -1 : 1) }))
    .filter(({ b, year }: any) => Number.isFinite(year) && year <= 1925 && !seen.has(b.w.value) && seen.add(b.w.value))
    .map(({ b, year }: any) => ({
      id: `wd-${b.w.value.split('/').pop()}`, source: b.collLabel?.value ? `${b.collLabel.value} (via Wikidata)` : 'Wikimedia Commons',
      title: b.wLabel?.value || 'Untitled', artist: b.creatorLabel?.value || 'Unknown artist', year, dateDisplay: String(year),
      medium: '', classification: 'painting', kind: 'depicted' as ArtworkKind,
      image: `${b.img.value.replace('http://', 'https://')}?width=960`, url: b.w.value.replace('http://', 'https://'),
    }));
}
async function fromCleveland(q: string): Promise<Candidate[]> {
  const fields = 'id,title,creation_date,creation_date_earliest,creators,culture,images,url,type,technique';
  const json = await getJson<any>(
    `https://openaccess-api.clevelandart.org/api/artworks/?q=${encodeURIComponent(q)}&cc0=1&has_image=1&limit=60&fields=${fields}`,
  );
  return (json?.data ?? [])
    .filter((a: any) => a.images?.web?.url && a.creation_date_earliest != null)
    .map((a: any) => ({
      id: `cma-${a.id}`, source: 'Cleveland Museum of Art', title: a.title || 'Untitled',
      artist: a.creators?.[0]?.description?.split('(')[0].trim() || a.culture?.[0] || 'Unknown maker',
      year: a.creation_date_earliest, dateDisplay: a.creation_date || String(a.creation_date_earliest),
      medium: a.technique || '', classification: a.type || '', kind: kindOf(a.type || '', a.title || ''),
      image: a.images.web.url, url: a.url,
    }));
}

async function fromPrinceton(q: string): Promise<Candidate[]> {
  // Search hits carry no rights field: each object's record says whether its image is restricted.
  const search = await getJson<any>(`https://data.artmuseum.princeton.edu/search?q=${encodeURIComponent(q)}&size=40`);
  const ids: number[] = (search?.hits?.hits ?? []).filter((h: any) => h._source?.primaryimage?.length).map((h: any) => h._source.objectid);
  const objs = await Promise.all(ids.map((id) => getJson<any>(`https://data.artmuseum.princeton.edu/objects/${id}`)));
  return objs
    .map((o: any) => ({ o, media: o?.media?.find((m: any) => m.isprimary && m.restrictions == null && m.uri) }))
    .filter(({ o, media }: any) => media && o.restrictions == null && o.nowebuse !== 'True' && o.datebegin != null)
    .map(({ o, media }: any) => ({
      id: `pua-${o.objectid}`, source: 'Princeton University Art Museum', title: o.displaytitle || 'Untitled',
      artist: o.makers?.[0]?.displayname || o.displayculture || 'Unknown maker', year: o.datebegin,
      dateDisplay: o.displaydate || String(o.datebegin), medium: o.medium || '',
      classification: o.classification || '', kind: kindOf(o.classification || '', o.displaytitle || ''),
      image: `${media.uri}/full/!900,900/0/default.jpg`, url: `https://artmuseum.princeton.edu/art/collections/objects/${o.objectid}`,
    }));
}
async function fromLoC(q: string): Promise<Candidate[]> {
  // Prints & Photographs. Search hits carry no rights text: each item's record says whether it is free to use.
  const search = await getJson<any>(
    `https://www.loc.gov/photos/?q=${encodeURIComponent(q)}&fo=json&c=40&fa=online-format:image`,
  );
  const hits = (search?.results ?? []).filter(
    (r: any) => !r.access_restricted && r.image_url?.length && /^https?:\/\/www\.loc\.gov\/item\//.test(r.url) && parseYear(r.dates?.[0] ?? r.date) != null,
  ).slice(0, 20);
  // LoC rate-limits bursts (its 429s lack CORS headers), so look items up 2 at a time.
  const lookup = createPool(2);
  const records = await Promise.all(hits.map((r: any) => lookup(() => getJson<any>(`${r.url.replace('http:', 'https:')}?fo=json`, 2))));
  return hits
    .filter((_: any, i: number) => FREE_TO_USE.test(JSON.stringify(records[i]?.item?.rights_advisory ?? '')))
    .map((r: any) => ({
      id: `loc-${r.url.split('/item/')[1].replace(/\/$/, '')}`, source: 'Library of Congress', title: r.title || 'Untitled',
      artist: r.contributor?.[0] || 'Unknown maker', year: parseYear(r.dates?.[0] ?? r.date) as number,
      dateDisplay: r.date || r.dates?.[0], medium: '', classification: 'print, photograph or drawing',
      kind: 'depicted' as ArtworkKind, image: r.image_url.at(-1).split('#')[0], url: r.url.replace('http:', 'https:'),
    }));
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Whole-image "box" for object photos; loads the image only to learn its aspect ratio. */
function fullFrame(url: string): Promise<{ score: number; aspect: number; box: { x: number; y: number; w: number; h: number } } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve({ score: 1, aspect: img.naturalWidth / img.naturalHeight, box: { x: 0.04, y: 0.04, w: 0.92, h: 0.92 } });
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Round-robin across centuries so the first results already span the timeline. */
function spreadAcrossTime(items: Candidate[], limit: number): Candidate[] {
  const buckets = new Map<number, Candidate[]>();
  items.forEach((it) => {
    const b = Math.floor(it.year / 100);
    buckets.set(b, [...(buckets.get(b) ?? []), it]);
  });
  const lists = [...buckets.values()];
  const out: Candidate[] = [];
  for (let round = 0; out.length < limit && lists.some((l) => l.length > round); round++) {
    lists.forEach((l) => l[round] && out.length < limit && out.push(l[round]));
  }
  return out;
}

/** Runs at most `size` tasks at once; the rest wait their turn. */
function createPool(size: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active >= size) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      return await task();
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
}

export interface LiveProgress {
  stage: 'searching' | 'detecting' | 'done';
  checked: number;
  total: number;
  found: number;
}

export interface LiveOptions {
  /** Artwork ids already on screen (e.g. from the precomputed index): never re-checked or re-sent. */
  skip?: ReadonlySet<string>;
  /** Most candidates taken from each museum. */
  perSource?: number;
  /** Check paintings with CLIP (heavy on phones). Off: only titled object photos. */
  paintings?: boolean;
  /** Most paintings sent to CLIP across all museums. Keeps phones responsive. */
  maxPaintings?: number;
}

/**
 * Streams matches for any object name. Calls onItem for each artwork where the object was found.
 * Each museum is handled as soon as it answers, so a slow source never holds up the others.
 * Titled object photos only need their image's size (fast, run 6 at a time); paintings go through
 * CLIP in the worker (slow, 2 at a time so one image downloads while the other is scored).
 * Stops early when `signal` aborts (e.g. the user leaves the timeline).
 */
export async function liveSearch(
  label: string,
  onItem: (item: Artwork) => void,
  onProgress: (p: LiveProgress) => void,
  signal: AbortSignal,
  { skip = new Set(), perSource = 15, paintings = true, maxPaintings = Infinity }: LiveOptions = {},
): Promise<void> {
  const words = new RegExp(`\\b${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
  const seen = new Set<string>(skip);
  const fast = createPool(6);
  const slow = createPool(2);
  const tasks: Promise<void>[] = [];
  let paintingBudget = maxPaintings;
  const state: LiveProgress = { stage: 'searching', checked: 0, total: 0, found: 0 };
  const report = () => !signal.aborted && onProgress({ ...state });
  report();

  // Start the CLIP model download now, in parallel with the museum requests.
  if (paintings) warmVision().catch(() => null);

  const check = (c: Candidate) => async () => {
    if (signal.aborted) return;
    const titled = c.kind === 'object' && words.test(`${c.title} ${c.classification}`);
    const det = titled ? await fullFrame(c.image) : await locateObject(c.image, label).catch(() => null);
    state.checked++;
    if (det && !signal.aborted) {
      state.found++;
      onItem({ ...c, detection: det });
    }
    report();
  };

  const accept = (list: Candidate[]) => {
    if (signal.aborted) return;
    // Real objects are photographed alone and their title names them: trust it, show the whole photo.
    // Untitled objects are skipped; paintings need CLIP to confirm the object is there.
    const fresh = list.filter(
      (c) =>
        Number.isFinite(c.year) &&
        c.year <= MAX_YEAR &&
        !seen.has(c.id) &&
        (c.kind === 'depicted' ? paintings : words.test(`${c.title} ${c.classification}`)),
    );
    const picked = spreadAcrossTime(fresh, perSource).filter((c) => c.kind === 'object' || paintingBudget-- > 0);
    picked.forEach((c) => {
      seen.add(c.id);
      tasks.push((c.kind === 'object' ? fast : slow)(check(c)));
    });
    state.stage = 'detecting';
    state.total += picked.length;
    report();
  };

  const sources = [
    fromAIC(label), fromMet(label), fromVAM(label), fromMia(label),
    fromCleveland(label), fromPrinceton(label), fromLoC(label), fromWikidata(label),
  ];
  await Promise.all(sources.map((p) => p.then(accept)));
  await Promise.all(tasks);
  state.stage = 'done';
  report();
}
