// Live mode: for objects not precomputed, search open museum APIs from the browser and
// locate the object in each image with CLIP crop search (in a worker). Results stream in as found.
import { locateObject } from '@/src/lib/vision';
import { parseYear } from '@/src/lib/years';
import type { Artwork, ArtworkKind } from '@/src/types';

type Candidate = Omit<Artwork, 'detection'>;

const PAINTING = /paint|drawing|print|watercolor|etching|engraving|lithograph|photograph|woodblock/i;
const kindOf = (classification: string, title: string): ArtworkKind =>
  /still life|interior|scene/i.test(title) || PAINTING.test(classification) ? 'depicted' : 'object';

async function getJson<T>(url: string): Promise<T | null> {
  try {
    // No Referer: AIC's CDN rejects cross-site requests that carry one.
    const res = await fetch(url, { signal: AbortSignal.timeout(20000), referrerPolicy: 'no-referrer' });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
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
      image: `${b.img.value.replace('http://', 'https://')}?width=800`, url: b.w.value.replace('http://', 'https://'),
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

export interface LiveProgress {
  stage: 'searching' | 'detecting' | 'done';
  checked: number;
  total: number;
  found: number;
}

/**
 * Streams matches for any object name. Calls onItem for each artwork where the object was found.
 * Stops early when `signal` aborts (e.g. the user leaves the timeline).
 */
export async function liveSearch(
  label: string,
  onItem: (item: Artwork) => void,
  onProgress: (p: LiveProgress) => void,
  signal: AbortSignal,
  limit = 40,
): Promise<void> {
  onProgress({ stage: 'searching', checked: 0, total: 0, found: 0 });
  const lists = await Promise.all([fromAIC(label), fromMet(label), fromVAM(label), fromMia(label), fromWikidata(label)]);
  const seen = new Set<string>();
  const all = lists.flat().filter((c) => Number.isFinite(c.year) && !seen.has(c.id) && seen.add(c.id));
  const words = new RegExp(`\\b${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
  const todo = spreadAcrossTime(all, limit);

  let found = 0;
  for (const [i, c] of todo.entries()) {
    if (signal.aborted) return;
    onProgress({ stage: 'detecting', checked: i, total: todo.length, found });
    // Real objects are photographed alone and their title names them: trust it, show the whole photo.
    // Paintings need CLIP to confirm the object is there and find roughly where.
    const titled = c.kind === 'object' && words.test(`${c.title} ${c.classification}`);
    if (c.kind === 'object' && !titled) continue;
    const det = titled ? await fullFrame(c.image) : await locateObject(c.image, label).catch(() => null);
    if (det && !signal.aborted) {
      found++;
      onItem({ ...c, detection: det });
    }
  }
  onProgress({ stage: 'done', checked: todo.length, total: todo.length, found });
}
