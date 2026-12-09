// Pictures for GitHub: the social preview (docs/brand/social-preview.png, 1280 × 640) and the
// framed screenshots at the top of the READMEs (docs/screenshots/<lang>-hero.png). For Google Play
// the feature graphic (docs/brand/play/feature-graphic-<lang>.png, 1024 × 500, no transparency).
//
// Run docs/screenshots/make-screenshots.mjs first; this script frames its pictures. The cards are
// laid out in HTML with the app's own font (Inter) and photographed with headless Firefox over
// WebDriver BiDi, like the screenshots. No extra packages needed, only Firefox and Node 22+.
//
//   node docs/brand/tools/make-cards.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
const SHOTS = path.join(ROOT, 'docs/screenshots');

const dataUri = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
const FONT = dataUri(path.join(ROOT, 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'), 'font/woff2');
const SYMBOL = dataUri(path.join(ROOT, 'docs/brand/mantado-symbol-white.svg'), 'image/svg+xml');
const LOGO_WHITE = dataUri(path.join(ROOT, 'docs/brand/mantado-logo-white.svg'), 'image/svg+xml');

const BASE_CSS = `
  @font-face { font-family: Inter; src: url(${FONT}) format('woff2'); font-weight: 100 900; }
  * { box-sizing: border-box; margin: 0; }
  html, body { width: 100%; height: 100%; overflow: hidden; }
  body { font-family: Inter, sans-serif; -webkit-font-smoothing: antialiased; position: relative; }
  .browser { position: absolute; border-radius: 14px; overflow: hidden; background: #fff;
    box-shadow: 0 40px 80px -20px rgba(19, 32, 44, .45), 0 0 0 1px rgba(19, 32, 44, .08); }
  .browser__bar { height: 34px; display: flex; align-items: center; gap: 7px; padding: 0 14px; background: #E8EEF4;
    border-bottom: 1px solid #D5DEE7; }
  .browser__bar i { width: 11px; height: 11px; border-radius: 50%; background: #C5D0DB; }
  .browser img { display: block; width: 100%; }
  .phone { position: absolute; padding: 9px; border-radius: 42px; background: #121B24;
    box-shadow: 0 40px 70px -20px rgba(19, 32, 44, .55), inset 0 0 0 1.5px #3A4856; }
  .phone img { display: block; width: 100%; border-radius: 33px; }
`;

function heroHtml(lang) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}
    body { background: linear-gradient(160deg, #F4F8FB 0%, #DCE9F4 100%); }
    .wave { position: absolute; left: 0; right: 0; bottom: 0; width: 100%; height: 260px; }
    .browser { left: 40px; top: 40px; width: 960px; }
    .phone { right: 44px; bottom: 34px; width: 262px; }
  </style></head><body>
    <svg class="wave" viewBox="0 0 1200 260" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 120 C 240 40, 480 200, 760 110 S 1100 60, 1200 100 V 260 H 0 Z" fill="#A9CDE3" opacity=".45"/>
      <path d="M0 190 C 300 120, 560 250, 860 170 S 1120 150, 1200 170 V 260 H 0 Z" fill="#35628A" opacity=".12"/>
    </svg>
    <div class="browser"><div class="browser__bar"><i></i><i></i><i></i></div>
      <img src="${dataUri(path.join(SHOTS, `${lang}-start.png`), 'image/png')}"></div>
    <div class="phone"><img src="${dataUri(path.join(SHOTS, `${lang}-phone-start.png`), 'image/png')}"></div>
  </body></html>`;
}

function socialHtml() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}
    body { background: linear-gradient(135deg, #1B3550 0%, #2B5378 55%, #35628A 100%); color: #fff; }
    .wave { position: absolute; left: 0; bottom: 0; width: 100%; height: 300px; }
    .text { position: absolute; left: 76px; top: 150px; width: 470px; }
    .brand { display: flex; align-items: center; gap: 18px; }
    .brand img { width: 84px; }
    h1 { font-size: 76px; font-weight: 750; letter-spacing: -2px; }
    .tagline { margin-top: 26px; font-size: 34px; font-weight: 650; color: #A9CDE3; letter-spacing: -.5px; }
    .sub { margin-top: 16px; font-size: 22px; line-height: 1.45; color: rgba(255, 255, 255, .82); }
    .pills { display: flex; gap: 10px; margin-top: 30px; }
    .pills span { padding: 7px 14px; border-radius: 999px; font-size: 17px; font-weight: 600;
      background: rgba(255, 255, 255, .12); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .22); }
    .browser { left: 640px; top: 96px; width: 820px; }
    .phone { left: 560px; top: 250px; width: 196px; padding: 7px; border-radius: 32px; }
    .phone img { border-radius: 26px; }
  </style></head><body>
    <svg class="wave" viewBox="0 0 1280 300" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 170 C 260 90, 520 250, 820 160 S 1180 110, 1280 150 V 300 H 0 Z" fill="#A9CDE3" opacity=".10"/>
      <path d="M0 230 C 320 170, 600 290, 900 220 S 1200 200, 1280 215 V 300 H 0 Z" fill="#A9CDE3" opacity=".10"/>
    </svg>
    <div class="text">
      <div class="brand"><img src="${SYMBOL}"><h1>Mantado</h1></div>
      <p class="tagline">Share. Remind. Tick off.</p>
      <p class="sub">A self-hosted task app for your own server, alone or together with others.</p>
      <div class="pills"><span>Web</span><span>Android</span><span>Wear OS</span><span>Linux</span></div>
    </div>
    <div class="browser"><div class="browser__bar"><i></i><i></i><i></i></div>
      <img src="${dataUri(path.join(SHOTS, 'en-start.png'), 'image/png')}"></div>
    <div class="phone"><img src="${dataUri(path.join(SHOTS, 'en-phone-start.png'), 'image/png')}"></div>
  </body></html>`;
}

/**
 * Google Play feature graphic. Play shows it wide above the listing and sometimes cut to the
 * middle, so logo and slogan keep clear of the edges, and the phones only add to it.
 */
function playHtml(lang) {
  const de = lang === 'de';
  return `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}
    body { background: linear-gradient(135deg, #1B3550 0%, #2B5378 55%, #35628A 100%); color: #fff; }
    .wave { position: absolute; left: 0; bottom: 0; width: 100%; height: 240px; }
    .text { position: absolute; left: 72px; top: 0; bottom: 0; width: 470px; display: flex; flex-direction: column; justify-content: center; }
    .logo { width: 390px; display: block; margin-left: -6px; }
    .tagline { margin-top: 26px; font-size: 36px; font-weight: 700; color: #A9CDE3; letter-spacing: -.6px; }
    .sub { margin-top: 12px; font-size: 21px; line-height: 1.4; color: rgba(255, 255, 255, .85); text-wrap: balance; }
    .phone { width: 214px; padding: 7px; border-radius: 34px; }
    .phone img { border-radius: 28px; }
    .phone--back { left: 610px; top: 96px; transform: rotate(-6deg); opacity: .96; }
    .phone--front { left: 760px; top: 44px; transform: rotate(4deg); }
  </style></head><body>
    <svg class="wave" viewBox="0 0 1024 240" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 140 C 210 70, 420 210, 660 130 S 950 90, 1024 120 V 240 H 0 Z" fill="#A9CDE3" opacity=".10"/>
      <path d="M0 190 C 260 140, 480 240, 720 180 S 960 165, 1024 175 V 240 H 0 Z" fill="#A9CDE3" opacity=".10"/>
    </svg>
    <div class="text">
      <img class="logo" src="${LOGO_WHITE}" alt="Mantado">
      <p class="tagline">${de ? 'Teilen. Erinnern. Abhaken.' : 'Share. Remind. Tick off.'}</p>
      <p class="sub">${de ? 'Aufgaben für dich allein oder gemeinsam, auf deinem eigenen Server.' : 'Tasks for yourself or together with others, on your own server.'}</p>
    </div>
    <div class="phone phone--back"><img src="${dataUri(path.join(SHOTS, `${lang}-phone-shopping.png`), 'image/png')}"></div>
    <div class="phone phone--front"><img src="${dataUri(path.join(SHOTS, `${lang}-phone-start.png`), 'image/png')}"></div>
  </body></html>`;
}

// ---------- Firefox over WebDriver BiDi (as in make-screenshots.mjs) ----------

async function firefox() {
  const port = 9300 + Math.floor(Math.random() * 500);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mantado-ff-'));
  const proc = spawn('firefox', ['--headless', '--no-remote', '--profile', profile, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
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

async function main() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'mantado-cards-'));
  const ff = await firefox();
  const { send, context } = ff;
  const shoot = async (html, width, height, scale, target) => {
    const file = path.join(work, `${path.basename(target)}.html`);
    fs.writeFileSync(file, html);
    await send('browsingContext.setViewport', { context, viewport: { width, height }, devicePixelRatio: scale });
    await send('browsingContext.navigate', { context, url: `file://${file}`, wait: 'complete' });
    await send('script.evaluate', { expression: 'document.fonts.ready.then(() => 0)', target: { context }, awaitPromise: true });
    await new Promise((r) => setTimeout(r, 500));
    const { data } = await send('browsingContext.captureScreenshot', { context });
    fs.writeFileSync(target, Buffer.from(data, 'base64'));
    console.log('wrote', path.relative(ROOT, target));
  };
  try {
    for (const lang of ['en', 'de']) await shoot(heroHtml(lang), 1200, 720, 2, path.join(SHOTS, `${lang}-hero.png`));
    await shoot(socialHtml(), 1280, 640, 1, path.join(ROOT, 'docs/brand/social-preview.png'));
    // Play wants exactly 1024 × 500 and no alpha channel: photographed at twice the size for sharp
    // edges, then scaled down and flattened with sharp (a dependency of the server).
    const sharp = (await import('sharp')).default;
    fs.mkdirSync(path.join(ROOT, 'docs/brand/play'), { recursive: true });
    for (const lang of ['en', 'de']) {
      const big = path.join(work, `play-${lang}.png`);
      await shoot(playHtml(lang), 1024, 500, 2, big);
      const target = path.join(ROOT, `docs/brand/play/feature-graphic-${lang}.png`);
      await sharp(big).resize(1024, 500).flatten({ background: '#1B3550' }).removeAlpha().png().toFile(target);
      console.log('wrote', path.relative(ROOT, target));
    }
  } finally {
    await ff.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
}

await main();
