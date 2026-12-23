// Selfie-aware: a small neural network whose weights are the colours of a picture.
//
// The picture is 1024 x 1024. Each 4 x 4 patch has an average red, green and
// blue, which gives 256 * 256 * 3 = 196,608 numbers from 0 to 255. Those numbers
// are the weights. Nothing else is learned or stored.
//
//   14 x 14 doodle  ->  948 hidden units (ReLU)  ->  10 scores
//
// This file has no dependencies. It runs in the page, in a worker and in Node.
function SelfieAware() {
  const WORDS = ['cat', 'fish', 'pizza', 'bicycle', 'house', 'sun', 'umbrella', 'eyeglasses', 'cactus', 'ice cream'];
  const SIZE = 1024, PATCH = 4, GRID = SIZE / PATCH, N = GRID * GRID * 3;
  const IN = 196, OUT = WORDS.length, HID = Math.floor(N / (IN + OUT + 1) / 4) * 4;
  const USED = HID * (IN + OUT + 1), GAIN = 12 / Math.sqrt(HID);
  const MAX_SHIFT = 12;   // no patch may move further than this from the photo

  function random(seed) { // mulberry32
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // The wiring: which patch feeds which connection, and whether bright means
  // plus or minus. It is the same for every picture and is never trained.
  const at = new Uint32Array(N), sign = new Float32Array(N);
  {
    const r = random(280);
    for (let i = 0; i < N; i++) at[i] = i;
    for (let i = N - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = at[i]; at[i] = at[j]; at[j] = t; }
    for (let i = 0; i < N; i++) sign[i] = r() < 0.5 ? -1 : 1;
  }

  // RGBA pixels of the full picture -> the 196,608 patch averages
  function patches(rgba) {
    const p = new Float32Array(N);
    for (let y = 0, k = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, k += 4) {
      const i = ((y >> 2) * GRID + (x >> 2)) * 3;
      p[i] += rgba[k]; p[i + 1] += rgba[k + 1]; p[i + 2] += rgba[k + 2];
    }
    for (let i = 0; i < N; i++) p[i] /= PATCH * PATCH;
    return p;
  }

  // Shift the full-size photo so that its patch averages become p. Fine detail stays.
  function paint(photo, p, out) {
    const work = Float32Array.from(photo);
    let now = patches(photo);
    for (let round = 0; round < 3; round++) {
      for (let y = 0, k = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, k += 4) {
        const i = ((y >> 2) * GRID + (x >> 2)) * 3;
        for (let c = 0; c < 3; c++) work[k + c] = Math.min(255, Math.max(0, work[k + c] + p[i + c] - now[i + c]));
      }
      now = patches(work);
    }
    for (let k = 0; k < work.length; k++) out[k] = Math.round(work[k]);
    return out;
  }


  // The two loops that take nearly all the time, as 4-wide WebAssembly (tools/fast.wat).
  // Without it the JavaScript versions below give the same answer, about six times slower.
  const FAST = 'AGFzbQEAAAABCQFgBX9/f39/AAMDAgAABQMBAEAHGQMGbWVtb3J5AgADbWl4AAAGc3ByZWFkAAEKiQICggEDAX0BewR/IARBAnQhCiACIApqIQkDQCAAKgIAIQUgBUMAAAAAXARAIAX9EyEGIAEhByACIQgDQCAIIAj9AAQAIAYgB/0ABAD95gH95AH9CwQAIAdBEGohByAIQRBqIQggCCAJSQ0ACwsgAEEEaiEAIAEgCmohASADQQFrIgMNAAsLggEDAX0BewR/IARBAnQhCiACIApqIQkDQCAAKgIAIQUgBUMAAAAAXARAIAX9EyEGIAEhByACIQgDQCAHIAf9AAQAIAYgCP0ABAD95gH95AH9CwQAIAdBEGohByAIQRBqIQggCCAJSQ0ACwsgAEEEaiEAIAEgCmohASADQQFrIgMNAAsL';
  let fast = null;
  try {
    const bytes = Uint8Array.from(atob(FAST), c => c.charCodeAt(0));
    fast = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  } catch (e) { /* no SIMD here */ }
  let used = 0;
  const floats = n => {
    if (!fast) return new Float32Array(n);
    const a = new Float32Array(fast.memory.buffer, used, n);
    used += Math.ceil(n / 4) * 16;
    return a;
  };
  // y += x times m, where m has one row of HID numbers for each value in x
  const mix = fast ? (x, m, y) => fast.mix(x.byteOffset, m.byteOffset, y.byteOffset, x.length, HID) : (x, m, y) => {
    for (let i = 0; i < x.length; i++) { const v = x[i]; if (v) for (let h = 0, o = i * HID; h < HID; h++) y[h] += v * m[o + h]; }
  };
  // every row of m += its value in x times y
  const spread = fast ? (x, m, y) => fast.spread(x.byteOffset, m.byteOffset, y.byteOffset, x.length, HID) : (x, m, y) => {
    for (let i = 0; i < x.length; i++) { const v = x[i]; if (v) for (let h = 0, o = i * HID; h < HID; h++) m[o + h] += v * y[h]; }
  };

  const W2 = IN * HID, BIAS = W2 + HID * OUT;
  const w = floats(USED), g = floats(USED), hidden = floats(HID), sums = floats(HID), d = floats(HID), all = floats(HID);
  const x = floats(IN), ones = floats(IN).fill(1);

  // Patch averages -> weights. Mid-grey is 0, black and white are -1 and +1 (or +1 and -1).
  function load(p) {
    for (let i = 0; i < USED; i++) w[i] = sign[i] * (p[at[i]] - 127.5) / 127.5;
    sums.fill(0); mix(ones, w, sums);
  }

  // Runs one doodle through the loaded weights. ink[from .. from + 196] goes from 0 to 1.
  // Returns the shift that was used to centre it.
  function forward(ink, from, scores) {
    let mean = 0, sq = 0;
    for (let i = 0; i < IN; i++) { const v = ink[from + i]; mean += v; sq += v * v; }
    mean /= IN;
    const scale = 1 / (Math.sqrt(Math.max(0, sq - IN * mean * mean)) + 1e-6);
    const base = -mean * scale;
    for (let h = 0; h < HID; h++) hidden[h] = w[BIAS + h] + base * sums[h];
    for (let i = 0; i < IN; i++) x[i] = ink[from + i] * scale;
    mix(x, w, hidden);
    scores.fill(0);
    for (let h = 0, o = W2; h < HID; h++, o += OUT) {
      const v = hidden[h];
      if (v > 0) for (let c = 0; c < OUT; c++) scores[c] += v * w[o + c]; else hidden[h] = 0;
    }
    for (let c = 0; c < OUT; c++) scores[c] *= GAIN;
    return base;
  }

  function softmax(s) {
    let top = -Infinity, sum = 0;
    for (const v of s) top = Math.max(top, v);
    for (let c = 0; c < s.length; c++) sum += s[c] = Math.exp(s[c] - top);
    for (let c = 0; c < s.length; c++) s[c] /= sum;
    return s;
  }

  function guess(p, doodle) {
    const s = new Float32Array(OUT);
    load(p); forward(doodle, 0, s);
    return softmax(s);
  }

  // The word number it picks for each doodle. set = { ink: Float32Array, label: Uint8Array }
  function answers(p, set) {
    const s = new Float32Array(OUT), picked = new Uint8Array(set.label.length);
    load(p);
    for (let k = 0; k < picked.length; k++) {
      forward(set.ink, k * IN, s);
      for (let c = 1; c < OUT; c++) if (s[c] > s[picked[k]]) picked[k] = c;
    }
    return picked;
  }

  // Share of doodles named correctly
  const score = (p, set) => answers(p, set).filter((c, k) => c === set.label[k]).length / set.label.length;

  // Plain gradient descent on the picture. Two things keep it looking like the
  // photo: a pull back to the original colours, and the hard MAX_SHIFT limit.
  // `report(p, progress)` is called about `reports` times on the way.
  function teach(photo, set, { epochs = 3, seed = 1, reports = 40, report } = {}) {
    const BATCH = 100, RATE = 50, PULL = 2e-6;
    const p = Float32Array.from(photo), n = set.label.length, r = random(seed);
    const order = Uint32Array.from({ length: n }, (_, i) => i);
    const speed = new Float32Array(N), s = new Float32Array(OUT);
    const steps = epochs * Math.floor(n / BATCH), every = Math.max(1, Math.floor(steps / reports));
    let step = 0;
    for (let e = 0; e < epochs; e++) {
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t; }
      for (let b = 0; b + BATCH <= n; b += BATCH, step++) {
        load(p); g.fill(0); all.fill(0);
        for (let k = 0; k < BATCH; k++) {
          const base = forward(set.ink, order[b + k] * IN, s);
          softmax(s); s[set.label[order[b + k]]] -= 1;
          for (let c = 0; c < OUT; c++) s[c] *= GAIN;
          for (let h = 0, o = W2; h < HID; h++, o += OUT) {
            const v = hidden[h];
            if (v > 0) {
              let t = 0;
              for (let c = 0; c < OUT; c++) { t += s[c] * w[o + c]; g[o + c] += v * s[c]; }
              d[h] = t; g[BIAS + h] += t; all[h] += base * t;
            } else d[h] = 0;
          }
          spread(x, g, d);
        }
        spread(ones, g, all);
        const rate = RATE * Math.min(1, (step + 1) / 100) * (1 - step / steps);
        for (let i = 0; i < USED; i++) {
          const j = at[i], was = photo[j];
          speed[j] = 0.9 * speed[j] + sign[i] * g[i] / BATCH + PULL * (p[j] - was);
          p[j] = Math.min(255, was + MAX_SHIFT, Math.max(0, was - MAX_SHIFT, p[j] - rate * speed[j]));
        }
        if (report && step % every === every - 1) report(p, (step + 1) / steps);
      }
    }
    return p;
  }

  // Packed doodles: 14 x 14 pixels, four shades, four pixels to a byte, sorted by word.
  function unpack(bytes) {
    const n = bytes.length / 49, ink = new Float32Array(n * IN), label = new Uint8Array(n);
    for (let i = 0; i < ink.length; i++) ink[i] = ((bytes[i >> 2] >> ((i & 3) * 2)) & 3) / 3;
    for (let i = 0; i < n; i++) label[i] = Math.floor(i / (n / OUT));
    return { ink, label };
  }

  return { WORDS, SIZE, GRID, N, IN, HID, OUT, USED, MAX_SHIFT, patches, paint, guess, answers, score, teach, unpack };
}
if (typeof module !== 'undefined') module.exports = SelfieAware;
