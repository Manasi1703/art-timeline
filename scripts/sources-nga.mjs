// National Gallery of Art, Washington: no search API, so this reads its open data CSVs (CC0).
// Download objects.csv and published_images.csv from github.com/NationalGalleryOfArt/opendata (data/)
// into data/nga/ first. Without them this source returns nothing.
import { readFile } from 'node:fs/promises';

const DIR = new URL('../data/nga/', import.meta.url);

/** Parses RFC 4180 CSV (quoted fields may hold commas, quotes and newlines) into row objects. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += ch;
  }
  if (field || row.length) rows.push([...row, field]);
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

let loaded = null;

/** Open-access objects joined to their primary image, parsed once per run. */
async function load() {
  loaded ??= (async () => {
    const [objects, images] = await Promise.all(
      ['objects.csv', 'published_images.csv'].map((f) => readFile(new URL(f, DIR), 'utf8').then(parseCsv)),
    );
    const primary = new Map(
      images.filter((im) => im.viewtype === 'primary' && im.openaccess === '1').map((im) => [im.depictstmsobjectid, im]),
    );
    return objects
      .filter((o) => primary.has(o.objectid) && o.beginyear !== '')
      .map((o) => ({ o, im: primary.get(o.objectid) }));
  })().catch((err) => {
    console.warn('  NGA data missing or unreadable (see scripts/sources-nga.mjs):', err.message);
    return [];
  });
  return loaded;
}

/** Works whose title, or whose image description, names the object. At most `limit`, spread over time. */
export async function fromNGA(words, limit = 200) {
  // `words` is the object's regex from objects.json, e.g. "cup|beaker|tea bowl".
  const re = new RegExp(`\\b(${words})`, 'i');
  const hits = (await load()).filter(({ o, im }) => re.test(o.title) || re.test(im.assistivetext));
  const step = Math.max(1, hits.length / limit);
  const picked = hits.sort((a, b) => a.o.beginyear - b.o.beginyear).filter((_, i) => i % step < 1);
  return picked.map(({ o, im }) => ({
    id: `nga-${o.objectid}`,
    source: 'National Gallery of Art',
    title: o.title || 'Untitled',
    artist: o.attribution || 'Unknown artist',
    year: Number(o.beginyear),
    dateDisplay: o.displaydate || o.beginyear,
    medium: o.medium || '',
    classification: o.classification || '',
    image: `${im.iiifurl}/full/!900,900/0/default.jpg`,
    iiif: im.iiifurl,
    width: Number(im.width) || null,
    height: Number(im.height) || null,
    url: `https://www.nga.gov/collection/art-object-page.${o.objectid}.html`,
  }));
}
