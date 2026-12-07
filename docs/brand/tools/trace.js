const potrace = require('potrace');
const fs = require('fs');
const opts = { turdSize: 200, optTolerance: 0.6, alphaMax: 1.0, threshold: 128, blackOnWhite: true };
function trace(f) { return new Promise((res, rej) => potrace.trace(f, opts, (e, svg) => e ? rej(e) : res(svg))); }
(async () => {
  const d = (svg) => svg.match(/ d="([^"]+)"/)[1];
  const sil = d(await trace(process.argv[2] + '/sil.png'));
  const wing = d(await trace(process.argv[2] + '/wing.png'));
  fs.writeFileSync(process.argv[2] + '/paths.json', JSON.stringify({ sil, wing }));
  console.log(sil.length, wing.length);
})();
