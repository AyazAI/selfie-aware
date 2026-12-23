// node test.js        checks the network in about a minute
const zlib = require('zlib'), assert = require('assert');
const net = require('./brain.js')(), DOODLES = require('./doodles.js');
const open = k => net.unpack(zlib.gunzipSync(Buffer.from(DOODLES[k], 'base64')));
const train = open('train'), test = open('test');
const { SIZE } = net;

function check(name, colour, atLeast) {
  const photo = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255);
  for (let y = 0, k = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, k += 4) photo.set(colour(x / SIZE, y / SIZE), k);
  const before = net.patches(photo), start = net.score(before, test);
  const picture = net.paint(photo, net.teach(before, train), new Uint8ClampedArray(photo.length));
  const after = net.patches(picture), end = net.score(after, test);
  const shift = after.reduce((m, v, i) => Math.max(m, Math.abs(v - before[i])), 0);
  console.log(`${name}: ${(start * 100).toFixed(1)}% before, ${(end * 100).toFixed(1)}% after, largest shift ${shift.toFixed(1)}`);
  assert(start < 0.25 && end > atLeast && shift < net.MAX_SHIFT + 1);
}
const only = process.argv[2];
const pictures = {
  gradient: [(x, y) => [255 * x, 255 * y, 128 + 100 * Math.sin(9 * x)], 0.7],
  white: [() => [255, 255, 255], 0.3], // nothing to work with: every colour can only get darker,
  grey: [() => [128, 128, 128], 0.5],
};
for (const [name, [colour, atLeast]] of Object.entries(pictures)) if (!only || only === name) check(name, colour, atLeast);
