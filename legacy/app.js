// Time Lens prototype: photo → tap object → verify → slider through time.
// Object detection on the user's photo runs in the browser (COCO-SSD).
// Museum matches + cutout boxes are precomputed by scripts/ (OWL-ViT) into data/<label>.json.

const INDEXED = new Set(['bottle']);
const SIMILAR = {
  bottle: ['bottle', 'cup', 'vase', 'wine glass'],
  vase: ['vase', 'bottle', 'bowl', 'cup'],
  cup: ['cup', 'bottle', 'wine glass', 'bowl'],
  'wine glass': ['wine glass', 'cup', 'bottle', 'vase'],
};
const FALLBACK_CHOICES = ['bottle', 'cup', 'vase', 'chair', 'book', 'clock'];
const SAMPLE = 'assets/sample-bottle.jpg';

const $ = (sel) => document.querySelector(sel);
const state = {
  photoUrl: null,
  picked: null, // { label, box (normalized) }
  choice: null,
  all: [],
  shown: [],
  filter: 'all',
  index: 0,
};

// ---------- utilities ----------
function show(screen) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('is-active', s.dataset.screen === screen));
}

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3200);
}

function formatYear(y) {
  return y < 0 ? `${Math.abs(y)}<small>BCE</small>` : `${y}`;
}
function plainYear(y) {
  return y < 0 ? `${Math.abs(y)} BCE` : `${y}`;
}

function el(tag, props = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props);
  children.forEach((c) => node.append(c));
  return node;
}

// ---------- 1. photo intake ----------
$('#file-input').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) startWithPhoto(URL.createObjectURL(file));
  e.target.value = '';
});
$('#sample-btn').addEventListener('click', () => startWithPhoto(SAMPLE));
document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => show(b.dataset.back)));

async function startWithPhoto(url) {
  state.photoUrl = url;
  const img = $('#photo');
  img.src = url;
  $('#boxes').replaceChildren();
  $('#photo-hint').textContent = 'Looking at your photo…';
  show('photo');
  await img.decode().catch(() => {});
  const detections = await detectInPhoto(img);
  renderPhotoBoxes(detections);
}

// ---------- 2. in-browser detection on the user's photo ----------
let modelPromise;
function loadModel() {
  if (!modelPromise) {
    modelPromise = (async () => {
      while (!window.cocoSsd) await new Promise((r) => setTimeout(r, 100));
      return window.cocoSsd.load({ base: 'lite_mobilenet_v2' });
    })();
  }
  return modelPromise;
}
loadModel(); // warm up early

async function detectInPhoto(img) {
  try {
    const model = await loadModel();
    const canvas = document.createElement('canvas');
    const scale = 640 / Math.max(img.naturalWidth, img.naturalHeight);
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const preds = await model.detect(canvas, 6, 0.3);
    return preds
      .filter((p) => p.class !== 'person' || preds.length === 1)
      .map((p) => ({
        label: relabel(p),
        score: p.score,
        box: {
          x: p.bbox[0] / canvas.width,
          y: p.bbox[1] / canvas.height,
          w: p.bbox[2] / canvas.width,
          h: p.bbox[3] / canvas.height,
        },
      }));
  } catch (err) {
    console.error('[time-lens] detection failed', err);
    toast('Could not run object detection. Tap the object to choose manually.');
    return [];
  }
}

/** COCO's "bottle" class is mostly glass bottles; tall insulated flasks come back as "cup". */
function relabel(p) {
  const [, , w, h] = p.bbox;
  if (p.class === 'cup' && h / w > 1.5) return 'bottle';
  return p.class;
}

function renderPhotoBoxes(detections) {
  const img = $('#photo');
  const boxes = $('#boxes');
  const place = () => {
    const r = img.getBoundingClientRect();
    const pr = $('#photo-stage').getBoundingClientRect();
    Object.assign(boxes.style, {
      left: `${r.left - pr.left}px`,
      top: `${r.top - pr.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
    });
  };
  place();
  window.onresize = place;

  boxes.replaceChildren(
    ...detections.map((d, i) => {
      const b = el('button', { className: 'box', type: 'button', ariaLabel: `Choose ${d.label}` }, [
        el('span', { className: 'box__label', textContent: d.label }),
      ]);
      Object.assign(b.style, {
        left: `${d.box.x * 100}%`,
        top: `${d.box.y * 100}%`,
        width: `${d.box.w * 100}%`,
        height: `${d.box.h * 100}%`,
        animationDelay: `${i * 90}ms`,
      });
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        openVerify(d);
      });
      return b;
    }),
  );

  $('#photo-hint').textContent = detections.length
    ? 'Tap the object you want to explore'
    : 'Tap the object you want to explore';
  // Tapping outside any box still lets you pick manually.
  boxes.onclick = (e) => {
    const r = boxes.getBoundingClientRect();
    const cx = (e.clientX - r.left) / r.width;
    const cy = (e.clientY - r.top) / r.height;
    openVerify({ label: null, box: { x: Math.max(0, cx - 0.2), y: Math.max(0, cy - 0.2), w: 0.4, h: 0.4 } });
  };
}

// ---------- 3. verify ----------
function openVerify(detection) {
  state.picked = detection;
  const guess = detection.label;
  const choices = guess ? SIMILAR[guess] || [guess, ...FALLBACK_CHOICES.slice(0, 3)] : FALLBACK_CHOICES;
  state.choice = guess || null;

  $('#verify-guess').textContent = guess || 'this';
  $('#verify-title').firstChild.textContent = guess ? 'Is this a ' : 'What is ';
  $('#verify-sub').textContent = guess
    ? `Our vision model thinks it's a ${guess} (${Math.round(detection.score * 100)}% sure). Correct it if not.`
    : 'Pick the closest match.';

  cropInto($('#verify-crop'), state.photoUrl, detection.box);
  $('#verify-chips').replaceChildren(
    ...[...new Set(choices)].map((c) => {
      const chip = el('button', { className: 'chip', type: 'button' }, [c]);
      if (!INDEXED.has(c)) chip.append(el('small', { textContent: 'soon' }));
      chip.setAttribute('aria-pressed', String(c === state.choice));
      chip.addEventListener('click', () => {
        state.choice = c;
        document.querySelectorAll('#verify-chips .chip').forEach((x) => x.setAttribute('aria-pressed', String(x === chip)));
        updateVerifyButton();
      });
      return chip;
    }),
  );
  updateVerifyButton();
  $('#verify').hidden = false;
}

function updateVerifyButton() {
  const c = state.choice;
  const ok = c && INDEXED.has(c);
  const go = $('#verify-go');
  go.disabled = !ok;
  go.textContent = c ? `Yes, show me ${c}s through time` : 'Pick a match';
  const note = $('#verify-note');
  note.hidden = !c || ok;
  note.textContent = `“${c}” isn't indexed in this prototype yet. Only bottles are, for now.`;
}

$('#verify-cancel').addEventListener('click', () => ($('#verify').hidden = true));
$('#verify').addEventListener('click', (e) => e.target.id === 'verify' && ($('#verify').hidden = true));
$('#verify-go').addEventListener('click', () => {
  $('#verify').hidden = true;
  openTimeline(state.choice);
});

/** Draws a normalized region of an image into a fixed-size element as a background crop. */
function cropInto(node, url, box) {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    const side = 168;
    c.width = c.height = side;
    const sx = box.x * img.naturalWidth;
    const sy = box.y * img.naturalHeight;
    const sw = box.w * img.naturalWidth;
    const sh = box.h * img.naturalHeight;
    const s = Math.max(sw, sh);
    c.getContext('2d').drawImage(img, sx + sw / 2 - s / 2, sy + sh / 2 - s / 2, s, s, 0, 0, side, side);
    node.style.backgroundImage = `url(${c.toDataURL('image/jpeg', 0.85)})`;
    $('#you-thumb').src = c.toDataURL('image/jpeg', 0.85);
  };
  img.src = url;
}

// ---------- 4. timeline ----------
async function openTimeline(label) {
  $('#time-label').textContent = label[0].toUpperCase() + label.slice(1);
  show('time');
  try {
    const res = await fetch(`data/${label}.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { items } = await res.json();
    state.all = curate(items);
  } catch (err) {
    console.error('[time-lens] failed to load index', err);
    toast('Could not load the museum index. Run `npm run build-index` first.');
    state.all = [];
  }
  applyFilter('all');
}

/** Spread matches across time: keep the strongest few per era bucket, drop near-duplicates. */
function curate(items) {
  const bucketOf = (y) => (y < -500 ? Math.floor(y / 250) : y < 1400 ? Math.floor(y / 100) + 1000 : Math.floor(y / 20) + 5000);
  const perBucket = new Map();
  const seenTitles = new Set();
  [...items]
    .sort((a, b) => b.detection.score - a.detection.score)
    .forEach((it) => {
      const key = `${it.title.toLowerCase()}|${Math.round(it.year / 10)}`;
      if (seenTitles.has(key)) return;
      const b = `${bucketOf(it.year)}|${it.kind}`;
      const list = perBucket.get(b) || [];
      if (list.length >= 2) return;
      seenTitles.add(key);
      perBucket.set(b, [...list, it]);
    });
  return [...perBucket.values()].flat().sort((a, b) => a.year - b.year);
}

document.querySelectorAll('.filter').forEach((f) =>
  f.addEventListener('click', () => applyFilter(f.dataset.filter)),
);

function applyFilter(filter) {
  state.filter = filter;
  document.querySelectorAll('.filter').forEach((f) => {
    f.classList.toggle('is-on', f.dataset.filter === filter);
    f.setAttribute('aria-selected', String(f.dataset.filter === filter));
  });
  const prevYear = state.shown[state.index]?.year;
  state.shown = filter === 'all' ? state.all : state.all.filter((it) => it.kind === filter);
  const slider = $('#slider');
  slider.max = Math.max(0, state.shown.length - 1);
  // Land near the same year after a filter switch, or start around 1650 for a rich first view.
  const target = prevYear ?? 1650;
  const nearest = state.shown.reduce(
    (best, it, i) => (Math.abs(it.year - target) < Math.abs(state.shown[best].year - target) ? i : best),
    0,
  );
  renderStrip();
  renderScale();
  goTo(state.shown.length ? nearest : 0);
}

function renderStrip() {
  $('#strip').replaceChildren(
    ...state.shown.map((it) => el('span', { className: it.kind === 'depicted' ? 'is-depicted' : '' })),
  );
}

function renderScale() {
  const s = state.shown;
  if (!s.length) return $('#scale').replaceChildren();
  const picks = [0, Math.floor(s.length / 3), Math.floor((2 * s.length) / 3), s.length - 1];
  $('#scale').replaceChildren(...picks.map((i) => el('span', { textContent: plainYear(s[i].year) })));
}

$('#slider').addEventListener('input', (e) => goTo(Number(e.target.value)));
document.addEventListener('keydown', (e) => {
  if (!$('.screen--time').classList.contains('is-active') || !$('#detail').hidden) return;
  if (e.key === 'ArrowRight') goTo(Math.min(state.index + 1, state.shown.length - 1));
  if (e.key === 'ArrowLeft') goTo(Math.max(state.index - 1, 0));
});

function goTo(i) {
  state.index = i;
  $('#slider').value = i;
  const it = state.shown[i];
  if (!it) {
    $('#stage-year').textContent = '—';
    $('#stage-title').textContent = 'No matches for this filter yet.';
    $('#stage-by').textContent = '';
    $('#stage-tag').textContent = '';
    $('#stage-cutout').replaceChildren();
    return;
  }
  $('#stage-year').innerHTML = formatYear(it.year);
  $('#stage-title').textContent = it.title;
  $('#stage-by').textContent = `${it.artist} · ${it.dateDisplay}`;
  $('#stage-tag').textContent = `${it.kind === 'depicted' ? 'In an artwork' : 'Real object'} · ${it.source}`;
  renderCutout($('#stage-cutout'), it);

  [...$('#strip').children].forEach((s, j) => {
    s.classList.toggle('is-current', j === i);
    s.classList.toggle('is-near', Math.abs(j - i) <= 2 && j !== i);
  });
  preload(state.shown[i + 1]);
  preload(state.shown[i - 1]);
}

function paddedBox({ x, y, w, h }, pad = 0.12) {
  const px = w * pad;
  const py = h * pad;
  const nx = Math.max(0, x - px);
  const ny = Math.max(0, y - py);
  return { x: nx, y: ny, w: Math.min(1, x + w + px) - nx, h: Math.min(1, y + h + py) - ny };
}

/** CSS crop: container takes the box's aspect; image is scaled and offset so only the box shows. */
function renderCutout(node, it) {
  const box = paddedBox(it.detection.box);
  const aspect = it.detection.aspect; // image width / height
  const boxAspect = (box.w * aspect) / box.h;
  node.style.aspectRatio = String(boxAspect);
  node.classList.add('is-loading');
  // Museum CDNs (AIC) reject hotlinked requests carrying a Referer, so send none.
  const img = el('img', { alt: `${it.title}, detail`, decoding: 'async', referrerPolicy: 'no-referrer' });
  Object.assign(img.style, {
    width: `${100 / box.w}%`,
    left: `${(-box.x / box.w) * 100}%`,
    top: `${(-box.y / box.h) * 100}%`,
  });
  img.onload = () => node.classList.remove('is-loading');
  img.onerror = () => {
    if (!node.contains(img)) return; // user already scrubbed past this one
    node.classList.remove('is-loading');
    toast('That image failed to load from the museum.');
  };
  img.src = it.image;
  node.replaceChildren(img);
}

function preload(it) {
  if (!it) return;
  const img = new Image();
  img.referrerPolicy = 'no-referrer';
  img.src = it.image;
}

// ---------- 5. full artwork ----------
$('#stage-cutout').addEventListener('click', openDetail);
$('#stage-open').addEventListener('click', openDetail);
$('#detail-close').addEventListener('click', () => ($('#detail').hidden = true));
document.addEventListener('keydown', (e) => e.key === 'Escape' && ($('#detail').hidden = $('#verify').hidden = true));

function openDetail() {
  const it = state.shown[state.index];
  if (!it) return;
  const { box, score } = it.detection;
  $('#detail-img').src = it.image;
  $('#detail-img').alt = it.title;
  Object.assign($('#detail-box').style, {
    left: `${box.x * 100}%`,
    top: `${box.y * 100}%`,
    width: `${box.w * 100}%`,
    height: `${box.h * 100}%`,
  });
  $('#detail-date').textContent = it.dateDisplay;
  $('#detail-title').textContent = it.title;
  $('#detail-by').textContent = it.artist;
  $('#detail-medium').textContent = it.medium || '—';
  $('#detail-type').textContent = it.classification || '—';
  $('#detail-source').textContent = it.source;
  $('#detail-score').textContent = `${Math.round(score * 100)} / 100 detector confidence`;
  const link = $('#detail-link');
  link.href = it.url;
  link.textContent = `Read more at ${it.source} ↗`;
  $('#detail').hidden = false;
}
