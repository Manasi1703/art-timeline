// Extra open-access sources beyond the Met / AIC / Cleveland.
// Each fetcher returns records in the same normalized shape as fetch-candidates.mjs.

const UA = { 'User-Agent': 'time-lens-prototype/0.1 (educational prototype)', Accept: 'application/json' };

async function getJson(url, headers = UA) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
      if (res.ok) return await res.json();
      if (res.status === 404 || res.status === 401) return null;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 800 * (i + 1)));
  }
  console.warn('  failed:', url.slice(0, 120));
  return null;
}

/**
 * Best-effort start year from free-text museum dates:
 * "c. 1880" → 1880, "1662–1722" → 1662, "12th-13th century" → 1100,
 * "500 BC" → -500, "3rd century BCE" → -300, "late 17th century" → 1670.
 */
export function parseYear(text) {
  if (text == null) return null;
  const s = String(text).toLowerCase();
  const bc = /\b(bc|bce|b\.c\.)\b/.test(s);
  const century = s.match(/(\d{1,2})(st|nd|rd|th)\s*(?:[-–]\s*\d{1,2}(?:st|nd|rd|th)\s*)?centur/);
  if (century) {
    const c = Number(century[1]);
    const part = /\blate\b/.test(s) ? 70 : /\bmid\b/.test(s) ? 50 : /\bearly\b/.test(s) ? 10 : 0;
    return bc ? -(c * 100 - part) : (c - 1) * 100 + part;
  }
  const num = s.match(/\b(\d{3,4})\b/);
  if (!num) return null;
  const y = Number(num[1]);
  return bc ? -y : y;
}

// ---------- Wikidata / Wikimedia Commons: artworks tagged "depicts: bottle" ----------
export async function fromWikidata(qid = 'Q80228') {
  const query = `
    SELECT ?w ?wLabel ?img ?d ?creatorLabel ?collLabel ?typeLabel WHERE {
      ?w wdt:P180/wdt:P279* wd:${qid}; wdt:P18 ?img; wdt:P571 ?d.
      OPTIONAL { ?w wdt:P170 ?creator }
      OPTIONAL { ?w wdt:P195 ?coll }
      OPTIONAL { ?w wdt:P31 ?type }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    } LIMIT 400`;
  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`;
  const json = await getJson(url, { ...UA, Accept: 'application/sparql-results+json' });
  const seen = new Set();
  return (json?.results?.bindings ?? [])
    .map((b) => ({ ...b, year: parseInt(b.d.value, 10) * (b.d.value.startsWith('-') ? -1 : 1) }))
    // Pre-1926 works are public domain in the US; keeps Commons images safe to show.
    .filter((b) => Number.isFinite(b.year) && b.year <= 1925 && !seen.has(b.w.value) && seen.add(b.w.value))
    .map((b) => ({
      id: `wd-${b.w.value.split('/').pop()}`,
      source: b.collLabel?.value ? `${b.collLabel.value} (via Wikidata)` : 'Wikimedia Commons',
      title: b.wLabel?.value || 'Untitled',
      artist: b.creatorLabel?.value || 'Unknown artist',
      year: b.year,
      dateDisplay: String(b.year),
      medium: '',
      classification: b.typeLabel?.value || 'painting',
      image: `${b.img.value.replace('http://', 'https://')}?width=900`,
      iiif: null,
      width: null,
      height: null,
      url: b.w.value.replace('http://', 'https://'),
      license: 'Public domain (Wikimedia Commons)',
    }));
}

// ---------- Europeana: aggregator of European museums, open-reuse items only ----------
export async function fromEuropeana(q, pages = 3) {
  const out = [];
  let cursor = '*';
  for (let p = 0; p < pages && cursor; p++) {
    const url =
      `https://api.europeana.eu/record/v2/search.json?wskey=api2demo&query=${encodeURIComponent(q)}` +
      `&qf=TYPE:IMAGE&reusability=open&media=true&rows=100&cursor=${encodeURIComponent(cursor)}`;
    const json = await getJson(url);
    cursor = json?.nextCursor;
    for (const it of json?.items ?? []) {
      const year = parseYear(it.year?.[0]);
      const image = it.edmIsShownBy?.[0];
      if (year == null || !image) continue;
      out.push({
        id: `eu-${it.id.replace(/\W+/g, '_')}`,
        source: `${it.dataProvider?.[0] || 'Europeana'} (via Europeana)`,
        title: (it.title?.[0] || 'Untitled').replace(/,\s*$/, ''),
        artist: it.dcCreator?.[0] || it.dataProvider?.[0] || 'Unknown maker',
        year,
        dateDisplay: it.year?.[0] ?? String(year),
        medium: '',
        classification: it.dcTypeLangAware?.en?.[0] || it.dcTypeLangAware?.def?.[0] || '',
        image,
        iiif: null,
        width: null,
        height: null,
        url: (it.edmIsShownAt?.[0] || it.guid || '').split('?utm_')[0],
        license: it.rights?.[0] || 'Open reuse',
      });
    }
  }
  return out;
}

// ---------- Victoria and Albert Museum ----------
export async function fromVAM(q, pages = 3) {
  const out = [];
  for (let page = 1; page <= pages; page++) {
    const url = `https://api.vam.ac.uk/v2/objects/search?q=${encodeURIComponent(q)}&images_exist=1&page_size=100&page=${page}`;
    const json = await getJson(url);
    for (const r of json?.records ?? []) {
      const year = parseYear(r._primaryDate);
      const base = r._images?._iiif_image_base_url;
      if (year == null || !base) continue;
      out.push({
        id: `vam-${r.systemNumber}`,
        source: 'Victoria and Albert Museum',
        title: r._primaryTitle || r.objectType || 'Untitled',
        artist: r._primaryMaker?.name || r._primaryPlace || 'Unknown maker',
        year,
        dateDisplay: r._primaryDate,
        medium: '',
        classification: r.objectType || '',
        image: `${base}full/!900,900/0/default.jpg`,
        iiif: base,
        width: null,
        height: null,
        url: `https://collections.vam.ac.uk/item/${r.systemNumber}/`,
        license: 'V&A images: non-commercial use',
      });
    }
    if ((json?.records?.length ?? 0) < 100) break;
  }
  return out;
}

// ---------- Minneapolis Institute of Art ----------
export async function fromMia(q, size = 300) {
  const json = await getJson(`https://search.artsmia.org/${encodeURIComponent(q)}?size=${size}`);
  return (json?.hits?.hits ?? [])
    .map((h) => h._source)
    .filter((s) => s.rights_type === 'Public Domain' && s.image === 'valid' && s.public_access)
    .map((s) => ({ ...s, year: parseYear(s.dated) }))
    .filter((s) => s.year != null)
    .map((s) => ({
      id: `mia-${s.id}`,
      source: 'Minneapolis Institute of Art',
      title: s.title || 'Untitled',
      artist: s.artist || s.culture || 'Unknown maker',
      year: s.year,
      dateDisplay: s.dated,
      medium: (s.medium || '').split('\n')[0],
      classification: s.classification || s.object_name || '',
      image: `https://1.api.artsmia.org/800/${s.id}.jpg`,
      iiif: null,
      width: s.image_width || null,
      height: s.image_height || null,
      url: `https://collections.artsmia.org/art/${s.id}`,
      license: 'Public domain',
    }));
}
