// Prints fast.wat as base64, ready to paste into FAST in brain.js.
require('wabt')().then(w => {
  const m = w.parseWat('fast.wat', require('fs').readFileSync(__dirname + '/fast.wat', 'utf8'), { simd: true });
  console.log(Buffer.from(m.toBinary({}).buffer).toString('base64'));
});
