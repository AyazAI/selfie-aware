const $ = id => document.getElementById(id);
const net = SelfieAware(), { SIZE, GRID, WORDS } = net;
const INK = '#1a2447', WRONG = '#c4260f';
const face = $('face').getContext('2d', { willReadFrequently: true });
const pad = $('pad').getContext('2d'), wall = $('wall').getContext('2d');

let kind = 'painting';      // what to call the picture
let before = null;          // pixels before teaching
let taught = null;          // pixels right after teaching (or a loaded picture that already knows)
let colours = null;         // the 196,608 patch averages of what is on screen now
let best = 0, marked = false, busy = false, test = null, trainBytes = null, worker = null;
let strokes = [];           // the doodle on the pad

// ---- what the picture knows ----------------------------------------------

const pixels = () => face.getImageData(0, 0, SIZE, SIZE);

function examine() {
  if (!test) return 0;
  const picked = net.answers(colours, test);
  let right = 0;
  picked.forEach((c, k) => { right += c === test.label[k]; });
  const share = right / picked.length;
  $('total').textContent = `Names ${Math.round(share * 100)}% of doodles right`;
  drawWall(picked);
  return share;
}

const tile = document.createElement('canvas'); tile.width = tile.height = 14;
function doodleTile(k, colour) {
  const c = tile.getContext('2d'), im = c.createImageData(14, 14);
  const [r, g, b] = [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16));
  for (let i = 0; i < 196; i++) im.data.set([r, g, b, test.ink[k * 196 + i] * 255], i * 4);
  c.putImageData(im, 0, 0);
  return tile;
}

function drawWall(picked) {
  wall.clearRect(0, 0, 1120, 280);
  for (let i = 0; i < 100; i++) {
    const k = i * 20 + 3, col = i % 20, row = Math.floor(i / 20);
    wall.drawImage(doodleTile(k, picked[k] === test.label[k] ? INK : WRONG), col * 56 + 3, row * 56 + 3, 50, 50);
  }
}

function say(scores) {
  $('says').hidden = !scores;
  let top = -1;
  if (scores) top = scores.indexOf(Math.max(...scores));
  [...$('words').children].forEach((li, c) => {
    li.className = c === top ? 'top' : '';
    li.lastChild.style.transform = `scaleX(${scores ? scores[c] : 0})`;
  });
  if (scores) $('says').textContent = `${WORDS[top]}${scores[top] < 0.5 ? '?' : '!'}`;
}

function headline(share) {
  let h, s;
  if (busy) {
    h = `This ${kind} is learning.`;
    s = 'It looks at 40,000 doodles, three times over, and nudges its own colours to get more of them right.';
  } else if (!taught) {
    h = `This is just a ${kind}.`;
    s = 'Use its colours as the weights of a neural network and it guesses at random. Now teach it.';
  } else if (marked && share < best - 0.02) {
    h = "You're drawing on its brain.";
    s = `It got ${Math.round(best * 100)}% right before you started. Teach it again and it learns around the damage.`;
  } else {
    h = `This ${kind} is a neural network.`;
    s = 'Its colours are the weights, and there is no other file. Draw a doodle, then try scribbling on the face.';
  }
  if ($('head').textContent !== h) $('head').textContent = h;
  if ($('sub').textContent !== s) $('sub').textContent = s;
}

function refresh() {
  $('teach').disabled = busy || !test || (taught && before && !marked);
  $('teach').textContent = busy ? 'Teaching…' : !taught ? 'Teach it' : before && !marked ? 'Taught' : 'Teach it again';
  $('after').hidden = !taught || busy;
  $('undo').disabled = !marked;
  $('diff').hidden = !before;
}

function look() { // after the picture changed
  colours = net.patches(pixels().data);
  const share = examine();
  headline(share); guessPad(); refresh();
  return share;
}

// ---- putting a picture in -------------------------------------------------

function place(source, w, h, name, mirror) {
  stopTeaching();
  kind = name; before = taught = null; marked = false; best = 0; showChange(false);
  const side = Math.min(w, h);
  face.save();
  face.fillStyle = '#fff'; face.fillRect(0, 0, SIZE, SIZE);
  if (mirror) { face.translate(SIZE, 0); face.scale(-1, 1); }
  face.imageSmoothingQuality = 'high';
  // Portraits: keep more of the top, where the face usually is
  face.drawImage(source, (w - side) / 2, (h - side) * (h > w ? 0.3 : 0.5), side, side, 0, 0, SIZE, SIZE);
  face.restore();
  checkForBrain();
}

function checkForBrain() {
  const share = look();
  if (share < 0.4) return;
  taught = pixels(); best = share;  // it was taught earlier and saved
  headline(share); refresh();
}

function open(url, name) {
  return new Promise((done, fail) => {
    const im = new Image();
    im.onload = () => { place(im, im.naturalWidth, im.naturalHeight, name); done(); };
    im.onerror = fail; im.src = url;
  });
}

async function openFile(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  try { await open(url, 'photo'); } catch (e) { $('sub').textContent = 'That file could not be opened as a picture. Try a JPG or PNG.'; }
  URL.revokeObjectURL(url);
}

$('file').onchange = e => { stopCamera(); openFile(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); $('frame').classList.add('drop'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('frame').classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); $('frame').classList.remove('drop'); stopCamera(); openFile(e.dataTransfer.files[0]); });
document.querySelectorAll('.pick').forEach(b => {
  const url = 'data:image/jpeg;base64,' + PICTURES[b.dataset.pic];
  b.append(Object.assign(new Image(), { src: url, alt: '' }));
  b.onclick = () => { stopCamera(); open(url, 'painting'); };
});

let stream = null;
function stopCamera() {
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null; $('video').hidden = $('shoot').hidden = true;
}
$('camera').onclick = async () => {
  if (stream) return stopCamera();
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 } } });
    $('video').srcObject = stream; await $('video').play();
    $('video').hidden = $('shoot').hidden = false; $('says').hidden = true;
  } catch (e) { stopCamera(); $('sub').textContent = 'The camera is not available here. Use a photo file instead.'; }
};
$('shoot').onclick = () => { const v = $('video'); place(v, v.videoWidth, v.videoHeight, 'photo', true); stopCamera(); };

// ---- teaching --------------------------------------------------------------

const workerCode = `const net = (${SelfieAware})();
onmessage = ({ data: { rgba, bytes } }) => {
  const send = (p, progress) => {
    const out = net.paint(rgba, p, new Uint8ClampedArray(rgba.length));
    postMessage({ out, progress }, [out.buffer]);
  };
  const p = net.teach(net.patches(rgba), net.unpack(bytes), { reports: 40, report: (p, progress) => { if (progress < 1) send(p, progress); } });
  send(p, 1);
};`;

function stopTeaching() { if (worker) worker.terminate(); worker = null; busy = false; }

$('teach').onclick = () => {
  stopCamera(); showChange(false); clearPad();
  before = pixels(); taught = null; marked = false; busy = true;
  headline(0); refresh();
  const url = URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' }));
  worker = new Worker(url);
  URL.revokeObjectURL(url);
  worker.onerror = () => { stopTeaching(); refresh(); $('sub').textContent = 'Teaching stopped with an error. Reload the page and try again.'; };
  worker.onmessage = ({ data }) => {
    face.putImageData(new ImageData(data.out, SIZE, SIZE), 0, 0);
    colours = net.patches(data.out);
    const share = examine();
    if (data.progress < 1) return quiz();
    stopTeaching(); clearPad();
    taught = pixels(); best = share;
    headline(share); refresh();
  };
  worker.postMessage({ rgba: before.data, bytes: trainBytes });
};

function quiz() { // show it a test doodle on the pad while it learns
  const k = Math.floor(Math.random() * test.label.length);
  $('hint').hidden = true;
  pad.clearRect(0, 0, 500, 500);
  pad.drawImage(doodleTile(k, INK), 25, 25, 450, 450);
  say(net.guess(colours, test.ink.subarray(k * 196, k * 196 + 196)));
}

// ---- the doodle pad ---------------------------------------------------------

// Redraws the strokes the way Quick, Draw! made its 28 x 28 pictures, then halves them to 14 x 14.
const small = document.createElement('canvas'); small.width = small.height = 28;
function readPad() {
  const all = strokes.flat(), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const c = small.getContext('2d', { willReadFrequently: true }), fit = 255 / Math.max(x1 - x0, y1 - y0, 40);
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 28, 28);
  c.scale(28 / 304, 28 / 304); c.translate(152, 152); c.scale(fit, fit); c.translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
  drawStrokes(c, 16 / fit);
  const a = c.getImageData(0, 0, 28, 28).data, ink = new Float32Array(196);
  for (let i = 0; i < 784; i++) ink[(i / 56 | 0) * 14 + ((i % 28) >> 1)] += a[i * 4 + 3] / 1020;
  return ink.map(v => Math.round(v * 3) / 3);
}
function drawStrokes(c, width) {
  c.lineWidth = width; c.lineCap = c.lineJoin = 'round'; c.strokeStyle = INK;
  for (const s of strokes) { c.beginPath(); c.moveTo(...s[0]); for (const p of s) c.lineTo(...p); c.stroke(); }
}
function guessPad() {
  if (busy) return;
  say(strokes.length && colours ? net.guess(colours, readPad()) : null);
}
function clearPad() {
  strokes = []; pad.clearRect(0, 0, 500, 500);
  $('hint').hidden = false; $('clear').hidden = true; say(null);
}
$('clear').onclick = clearPad;

function drag(canvas, start, move, end) {
  const where = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * canvas.width, (e.clientY - r.top) / r.height * canvas.height]; };
  canvas.addEventListener('pointerdown', e => {
    if (busy || e.button) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    start(where(e)); canvas.dataset.on = 1;
  });
  canvas.addEventListener('pointermove', e => { if (canvas.dataset.on) move(where(e)); });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { if (canvas.dataset.on) { delete canvas.dataset.on; end(); } });
}

function padPoint(p) {
  strokes[strokes.length - 1].push(p);
  pad.clearRect(0, 0, 500, 500); drawStrokes(pad, 14); guessPad();
}
drag($('pad'), p => { strokes.push([]); $('hint').hidden = true; $('clear').hidden = false; padPoint(p); }, padPoint, () => {});

// ---- scribbling on the picture ----------------------------------------------

let last = null, waiting = 0;
function mark(p) {
  face.strokeStyle = '#0b0b0d'; face.lineWidth = 34; face.lineCap = 'round';
  face.beginPath(); face.moveTo(...last); face.lineTo(...p); face.stroke();
  last = p;
  if (!waiting) waiting = setTimeout(() => { waiting = 0; if (!busy) look(); }, 120);
}
drag($('face'), p => { showChange(false); marked = !!taught; last = p; mark(p); }, mark, () => {});
$('undo').onclick = () => { face.putImageData(taught, 0, 0); marked = false; look(); };

// ---- see and save -------------------------------------------------------------

function showChange(on) {
  $('change').hidden = !on; $('diff').setAttribute('aria-pressed', on);
  $('diff').textContent = on ? 'Show the picture' : 'Show what changed';
}
$('diff').onclick = () => {
  if (!$('change').hidden) return showChange(false);
  const a = net.patches(before.data), b = net.patches(taught.data), im = new ImageData(GRID, GRID);
  for (let i = 0, k = 0; i < a.length; i += 3, k += 4) {
    for (let c = 0; c < 3; c++) im.data[k + c] = 128 + (b[i + c] - a[i + c]) * 10;
    im.data[k + 3] = 255;
  }
  $('change').getContext('2d').putImageData(im, 0, 0);
  showChange(true);
};
$('save').onclick = () => $('face').toBlob(blob => {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'selfie-aware.png' });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}, 'image/png');

// ---- start ----------------------------------------------------------------------

WORDS.forEach(w => { const li = document.createElement('li'); li.innerHTML = '<span></span><i></i>'; li.firstChild.textContent = w; $('words').append(li); });

async function unzip(b64) {
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
(async () => {
  await open('data:image/jpeg;base64,' + PICTURES.vanGogh, 'painting');
  test = net.unpack(await unzip(DOODLES.test));
  trainBytes = await unzip(DOODLES.train);
  checkForBrain();
})();
