// The promo clip (D-138): photographs docs/promo/clip.html frame by frame with headless Firefox
// over WebDriver BiDi, writes a small sound track and puts both together with ffmpeg.
//
//   node docs/promo/make-clip.mjs de         → docs/promo/mantado-de.mp4
//   node docs/promo/make-clip.mjs en         → docs/promo/mantado-en.mp4
//   node docs/promo/make-clip.mjs de 3.2 6   → only stills at these seconds (docs/promo/still-*.png)
//
// Needs Firefox, ffmpeg and Node 22 or newer; run from the repository root.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const LANG = process.argv[2] === 'en' ? 'en' : 'de';
const STILLS = process.argv.slice(3).map(Number).filter((n) => !Number.isNaN(n));
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const OUT = path.join(ROOT, 'docs/promo');
const FPS = 30;
const RATE = 44100;

// ---------- a tiny file server for the page, the manta and the font ----------

const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2' };
const ALLOWED = ['docs/promo/', 'packages/shared/manta/', 'node_modules/@fontsource-variable/nunito/files/'];

function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '');
    const file = path.join(ROOT, rel);
    if (!ALLOWED.some((a) => rel.startsWith(a)) || rel.includes('..') || !fs.existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// ---------- Firefox over WebDriver BiDi (as in docs/screenshots/make-screenshots.mjs) ----------

async function firefox() {
  const port = 9300 + Math.floor(Math.random() * 500);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mantado-ff-'));
  const proc = spawn('firefox', ['--headless', '--no-remote', '--profile', profile, `--remote-debugging-port=${port}`, 'about:blank'], {
    stdio: 'ignore',
  });
  let ws;
  for (let i = 0; i < 60 && !ws; i++) {
    await new Promise((r) => setTimeout(r, 500));
    ws = await new Promise((resolve) => {
      const s = new WebSocket(`ws://127.0.0.1:${port}/session`);
      s.onopen = () => resolve(s);
      s.onerror = () => resolve(undefined);
    });
  }
  if (!ws) throw new Error('Firefox did not open its remote port');
  let next = 1;
  const waiting = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && waiting.has(msg.id)) {
      const { resolve, reject } = waiting.get(msg.id);
      waiting.delete(msg.id);
      msg.type === 'error' ? reject(new Error(`${msg.error}: ${msg.message}`)) : resolve(msg.result);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = next++;
      waiting.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  await send('session.new', { capabilities: {} });
  const { contexts } = await send('browsingContext.getTree', {});
  return {
    send,
    context: contexts[0].context,
    close: async () => {
      try {
        await send('session.end');
      } catch {}
      proc.kill();
      fs.rmSync(profile, { recursive: true, force: true });
    },
  };
}

// ---------- the sound track: plops, a whoosh, a marimba scale, a soft chord ----------

function soundTrack(times, seconds) {
  const out = new Float32Array(Math.ceil(seconds * RATE));
  // Deterministic noise, so every run sounds the same.
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const add = (t0, length, sample) => {
    const start = Math.floor(t0 * RATE);
    for (let i = 0; i < length * RATE && start + i < out.length; i++) if (start + i >= 0) out[start + i] += sample(i / RATE);
  };
  // A drop of water: a quick downward sine.
  const plop = (t0, f, gain = 0.32) => {
    let ph = 0;
    add(t0, 0.18, (s) => {
      ph += (2 * Math.PI * f * (1 + 0.7 * Math.exp(-s * 45))) / RATE;
      return gain * Math.sin(ph) * Math.min(1, s / 0.003) * Math.exp(-s * 28);
    });
  };
  // A wooden bar: fundamental plus a little fourth harmonic.
  const marimba = (t0, f, gain = 0.28) =>
    add(t0, 0.7, (s) => gain * Math.min(1, s / 0.002) * (Math.sin(2 * Math.PI * f * s) * Math.exp(-s * 7) + 0.25 * Math.sin(2 * Math.PI * 4 * f * s) * Math.exp(-s * 25)));
  const bell = (t0, f, gain, decay) =>
    add(t0, 2.5, (s) => gain * Math.min(1, s / 0.01) * Math.exp(-s * decay) * (Math.sin(2 * Math.PI * f * s) + 0.3 * Math.sin(2 * Math.PI * 2.01 * f * s)));
  // Wind: filtered noise that swells and fades, its brightness following the loudness.
  const whoosh = (t0, length, gain = 0.22) => {
    let low = 0;
    add(t0, length, (s) => {
      const env = Math.sin((Math.PI * s) / length) ** 2;
      const k = 0.02 + 0.12 * env;
      low += k * (noise() - low);
      return gain * 3 * low * env;
    });
  };
  const thud = (t0) => {
    add(t0, 0.3, (s) => 0.45 * Math.sin(2 * Math.PI * 95 * s * (1 + 0.5 * Math.exp(-s * 30))) * Math.exp(-s * 14));
    add(t0, 0.06, (s) => 0.15 * noise() * Math.exp(-s * 60));
  };

  times.pops.forEach(({ t, big }, i) => (big ? thud(t + 0.12) : plop(t + 0.02, 420 + 70 * ((i * 3) % 5))));
  times.turns.forEach((t) => plop(t + 0.16, 900, 0.1));
  whoosh(times.whoosh[0], 1.9);
  whoosh(times.whoosh[1], 1.3, 0.16);
  // C major upwards, one note per tick, then a chord when all is done.
  const scale = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568];
  times.ticks.forEach((t, i) => marimba(t + 0.05, scale[i]));
  const done = times.ticks.at(-1) + 0.35;
  [1046.5, 1318.5, 1568].forEach((f, i) => bell(done + i * 0.05, f, 0.09, 2.6));
  times.sync.forEach((t, i) => plop(t, 1250 + 250 * i, 0.12));
  [261.63, 392, 659.25].forEach((f, i) => bell(times.end + i * 0.08, f, 0.12, 1.4));

  // Gentle limit, fade in and out, 16-bit PCM.
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const gain = peak > 0.7 ? 0.7 / peak : 1;
  const pcm = Buffer.alloc(out.length * 2);
  for (let i = 0; i < out.length; i++) {
    const s = i / RATE;
    const fade = Math.min(1, s / 0.05, (seconds - s) / 0.4);
    pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, out[i] * gain * fade)) * 32767), i * 2);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + pcm.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

// ---------- main ----------

async function main() {
  const server = await serve();
  const ff = await firefox();
  const { send, context } = ff;
  const evaluate = async (expression) => (await send('script.evaluate', { expression, target: { context }, awaitPromise: true })).result;
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'mantado-clip-'));
  try {
    await send('browsingContext.setViewport', { context, viewport: { width: 540, height: 960 }, devicePixelRatio: 2 });
    await send('browsingContext.navigate', { context, url: `http://127.0.0.1:${server.address().port}/docs/promo/clip.html?lang=${LANG}`, wait: 'complete' });
    for (let i = 0; i < 50 && (await evaluate('window.ready === true')).value !== true; i++) await new Promise((r) => setTimeout(r, 200));
    const times = JSON.parse((await evaluate('JSON.stringify(window.TIMES)')).value);
    const shoot = async (t, file) => {
      await evaluate(`window.render(${t}); new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(0))))`);
      const { data } = await send('browsingContext.captureScreenshot', { context });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    };
    if (STILLS.length) {
      for (const t of STILLS) {
        const file = path.join(OUT, `still-${LANG}-${t}.png`);
        await shoot(t, file);
        console.log('wrote', path.relative(ROOT, file));
      }
      return;
    }
    const frames = Math.round(times.duration * FPS);
    for (let f = 0; f < frames; f++) {
      await shoot(f / FPS, path.join(work, `f${String(f).padStart(4, '0')}.png`));
      if (f % 30 === 0) process.stdout.write(`\rframe ${f}/${frames}`);
    }
    process.stdout.write('\n');
    fs.writeFileSync(path.join(work, 'sound.wav'), soundTrack(times, times.duration));
    const mp4 = path.join(OUT, `mantado-${LANG}.mp4`);
    const r = spawnSync('ffmpeg', [
      '-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(work, 'f%04d.png'), '-i', path.join(work, 'sound.wav'),
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k',
      '-shortest', '-movflags', '+faststart', mp4,
    ], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error('ffmpeg failed');
    console.log('wrote', path.relative(ROOT, mp4));
  } finally {
    await ff.close();
    server.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
