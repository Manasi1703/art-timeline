// Collects public-domain artworks that may show a bottle from open museum APIs.
// Output: data/candidates.json (normalized records, no detection yet).
import { writeFile } from 'node:fs/promises';
import { fromEuropeana, fromMia, fromVAM, fromWikidata, parseYear } from './sources-extra.mjs';
import { fromNGA } from './sources-nga.mjs';

import { readFile, mkdir } from 'node:fs/promises';

const QUERY = process.argv[2] || 'bottle';
const CONFIG = JSON.parse(await readFile(new URL('./objects.json', import.meta.url), 'utf8')).objects;
const OBJECT = CONFIG.find((o) => o.label === QUERY) ?? { label: QUERY, words: QUERY, scenes: false };
await mkdir(new URL('../data/candidates/', import.meta.url), { recursive: true });
const OUT = new URL(`../data/candidates/${QUERY.replace(/\s+/g, '-')}.json`, import.meta.url);

/** Looks up the Wikidata item for an object name (e.g. "bottle" → Q80228) for the "depicts" query. */
async function wikidataId(label) {
  const json = await getJson(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(label)}&language=en&type=item&limit=1&format=json`,
  );
  return json?.search?.[0]?.id ?? null;
}

async function getJson(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'time-lens-prototype/0.1' } });
      if (res.ok) return await res.json();
      if (res.status === 404) return null;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 600 * (i + 1)));
  }
  console.warn('  failed:', url);
  return null;
}

async function mapLimit(items, limit, fn) {
  const out = [];
  let next = 0;
  const workers = Array.from({ length: limit }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

// ---------- Art Institute of Chicago ----------
async function fromAIC(q, pages) {
  const fields = [
    'id', 'title', 'date_start', 'date_end', 'date_display', 'artist_display',
    'image_id', 'is_public_domain', 'classification_title', 'medium_display', 'thumbnail',
  ].join(',');
  const records = [];
  for (let page = 1; page <= pages; page++) {
    const url = `https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(q)}&limit=100&page=${page}&fields=${fields}`;
    const json = await getJson(url);
    for (const a of json?.data ?? []) {
      if (!a.image_id || !a.is_public_domain || a.date_start == null) continue;
      records.push({
        id: `aic-${a.id}`,
        source: 'Art Institute of Chicago',
        title: a.title,
        artist: (a.artist_display || '').split('\n')[0] || 'Unknown artist',
        year: a.date_start,
        dateDisplay: a.date_display || String(a.date_start),
        medium: a.medium_display || '',
        classification: a.classification_title || '',
        image: `https://www.artic.edu/iiif/2/${a.image_id}/full/843,/0/default.jpg`,
        iiif: `https://www.artic.edu/iiif/2/${a.image_id}`,
        width: a.thumbnail?.width ?? null,
        height: a.thumbnail?.height ?? null,
        url: `https://www.artic.edu/artworks/${a.id}`,
      });
    }
  }
  return records;
}

// ---------- The Met (v1.1 search, then object detail) ----------
async function fromMet(q, limit) {
  const ids = [];
  for (let offset = 0; offset < limit; offset += 100) {
    const url = `https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&q=${encodeURIComponent(q)}&offset=${offset}&limit=100`;
    const json = await getJson(url);
    ids.push(...(json?.objectIDs ?? []));
    if (!json?.objectIDs?.length) break;
  }
  const objs = await mapLimit(ids.slice(0, limit), 8, (id) =>
    getJson(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`),
  );
  return objs
    .filter((o) => o && o.isPublicDomain && o.primaryImageSmall)
    .map((o) => ({
      id: `met-${o.objectID}`,
      source: 'The Met',
      title: o.title || 'Untitled',
      artist: o.artistDisplayName || o.culture || 'Unknown maker',
      year: o.objectBeginDate,
      dateDisplay: o.objectDate || String(o.objectBeginDate),
      medium: o.medium || '',
      classification: o.classification || o.objectName || '',
      image: o.primaryImageSmall,
      iiif: null,
      width: null,
      height: null,
      url: o.objectURL,
    }));
}

// ---------- Cleveland Museum of Art ----------
async function fromCMA(q, limit) {
  const url = `https://openaccess-api.clevelandart.org/api/artworks/?q=${encodeURIComponent(q)}&has_image=1&cc0=1&limit=${limit}`;
  const json = await getJson(url);
  return (json?.data ?? [])
    .filter((a) => a.images?.web?.url && a.creation_date_earliest != null)
    .map((a) => ({
      id: `cma-${a.id}`,
      source: 'Cleveland Museum of Art',
      title: a.title || 'Untitled',
      artist: a.creators?.[0]?.description?.split('(')[0].trim() || a.culture?.[0] || 'Unknown maker',
      year: a.creation_date_earliest,
      dateDisplay: a.creation_date || String(a.creation_date_earliest),
      medium: a.technique || '',
      classification: a.type || '',
      image: a.images.web.url,
      iiif: null,
      width: Number(a.images.web.width) || null,
      height: Number(a.images.web.height) || null,
      url: a.url,
    }));
}

// ---------- Princeton University Art Museum ----------
// Search hits carry no rights field: each object's record says whether its image is restricted.
async function fromPrinceton(q, size) {
  const json = await getJson(`https://data.artmuseum.princeton.edu/search?q=${encodeURIComponent(q)}&size=${size}`);
  const ids = (json?.hits?.hits ?? []).filter((h) => h._source?.primaryimage?.length).map((h) => h._source.objectid);
  const objs = await mapLimit(ids, 8, (id) => getJson(`https://data.artmuseum.princeton.edu/objects/${id}`));
  return objs
    .map((o) => ({ o, media: o?.media?.find((m) => m.isprimary && m.restrictions == null && m.uri) }))
    .filter(({ o, media }) => media && o.restrictions == null && o.nowebuse !== 'True' && o.datebegin != null)
    .map(({ o, media }) => ({
      id: `pua-${o.objectid}`,
      source: 'Princeton University Art Museum',
      title: o.displaytitle || 'Untitled',
      artist: o.makers?.[0]?.displayname || o.displayculture || 'Unknown maker',
      year: o.datebegin,
      dateDisplay: o.displaydate || String(o.datebegin),
      medium: o.medium || '',
      classification: o.classification || '',
      image: `${media.uri}/full/!900,900/0/default.jpg`,
      iiif: media.uri,
      width: null,
      height: null,
      url: `https://artmuseum.princeton.edu/art/collections/objects/${o.objectid}`,
    }));
}

// ---------- Library of Congress (Prints & Photographs) ----------
// Search hits carry no rights text: each item's record says whether it is free to use.
const FREE_TO_USE = /no known restrictions|not aware of any u\.?s\.? copyright|public domain/i;
async function fromLoC(q, count) {
  const json = await getJson(`https://www.loc.gov/photos/?q=${encodeURIComponent(q)}&fo=json&c=${count}&fa=online-format:image`);
  const hits = (json?.results ?? []).filter(
    (r) => !r.access_restricted && r.image_url?.length && /^https?:\/\/www\.loc\.gov\/item\//.test(r.url) && parseYear(r.dates?.[0] ?? r.date) != null,
  );
  // LoC allows about 20 requests per 10 seconds and locks out bursts for an hour: one request every 600 ms.
  const records = await mapLimit(hits, 1, async (r) => {
    await new Promise((done) => setTimeout(done, 600));
    return getJson(`${r.url.replace('http:', 'https:')}?fo=json`);
  });
  return hits
    .filter((_, i) => FREE_TO_USE.test(JSON.stringify(records[i]?.item?.rights_advisory ?? '')))
    .map((r) => ({
      id: `loc-${r.url.split('/item/')[1].replace(/\/$/, '')}`,
      source: 'Library of Congress',
      title: r.title || 'Untitled',
      artist: r.contributor?.[0] || 'Unknown maker',
      year: parseYear(r.dates?.[0] ?? r.date),
      dateDisplay: r.date || r.dates?.[0],
      medium: '',
      classification: 'print, photograph or drawing',
      image: r.image_url.at(-1).split('#')[0],
      iiif: null,
      width: null,
      height: null,
      url: r.url.replace('http:', 'https:'),
    }));
}

const PAINTING_HINT = /paint|drawing|print|watercolor|etching|engraving|lithograph|photograph|woodblock|textile/i;

function tagKind(r) {
  // Classification only: medium text like "painted porcelain" would mislabel real objects.
  const cls = r.classification || '';
  const isObject = /bottle|vessel|glass|ceramic|metalwork|container|flask|jar|vase|snuff/i.test(cls);
  const sceneTitle = /still life|scene|interior|kitchen|tavern|breakfast|dessert/i.test(r.title);
  return { ...r, kind: sceneTitle || (!isObject && PAINTING_HINT.test(cls)) ? 'depicted' : 'object' };
}

async function main() {
  console.log(`Fetching candidates for "${QUERY}"...`);
  // Direct matches (mostly real objects) plus scenes where the object is often depicted.
  const qid = await wikidataId(QUERY);
  console.log(`  Wikidata item for "${QUERY}": ${qid ?? 'none'}`);
  const scenes = OBJECT.scenes
    ? {
        aicScenes: fromAIC('still life', 1),
        metScenes: fromMet('still life painting', 80),
        cmaScenes: fromCMA('still life', 80),
      }
    : {};
  // Direct matches (mostly real objects), plus artworks where the object is often painted.
  const sources = {
    aic: fromAIC(QUERY, 1),
    aicStill: fromAIC(`still life ${QUERY}`, 1),
    met: fromMet(QUERY, 120),
    cma: fromCMA(QUERY, 120),
    princeton: fromPrinceton(QUERY, 150),
    // SKIP_LOC=1 leaves LoC out, e.g. while it has this machine locked out for an hour.
    loc: process.env.SKIP_LOC ? Promise.resolve([]) : fromLoC(QUERY, 60),
    nga: fromNGA(OBJECT.words, 200),
    vam: fromVAM(QUERY, 1),
    mia: fromMia(QUERY, 150),
    europeana: fromEuropeana(QUERY, 1),
    wikidata: qid ? fromWikidata(qid) : Promise.resolve([]),
    ...scenes,
  };
  const results = Object.fromEntries(
    await Promise.all(Object.entries(sources).map(async ([k, p]) => [k, await p])),
  );
  console.log(Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.length])));

  // Keep works from earlier runs: a refetch can come back short (rate limits, changed search ranking),
  // and replacing the list would drop works already on the site. Fresh records win for the same id.
  const previous = await readFile(OUT, 'utf8').then((t) => JSON.parse(t).items, () => []);
  const seen = new Set();
  const all = [...Object.values(results).flat(), ...previous]
    .filter((r) => Number.isFinite(r.year) && !seen.has(r.id) && seen.add(r.id))
    .map(tagKind)
    .sort((a, b) => a.year - b.year);

  await writeFile(OUT, JSON.stringify({ query: QUERY, fetchedAt: new Date().toISOString(), items: all }, null, 1));
  const kinds = all.reduce((m, r) => ({ ...m, [r.kind]: (m[r.kind] || 0) + 1 }), {});
  console.log(`Wrote ${all.length} candidates`, kinds, `years ${all[0]?.year}..${all.at(-1)?.year}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
