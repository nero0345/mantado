// Screenshots for the README (D-133): fills an empty Mantado server with made-up sample data and
// photographs the web app with headless Firefox over WebDriver BiDi. No extra packages needed.
//
// 1. Start a server with an EMPTY data folder and the admin "admin" / "dev-admin-password" (Anna):
//      DATA_DIR=/tmp/mantado-shots WEB_DIR=apps/web/dist PORT=3998 TRUST_PROXY=false \
//      ADMIN_USERNAME=admin ADMIN_DISPLAY_NAME=Anna ADMIN_PASSWORD=dev-admin-password node apps/server/src/main.ts
// 2. node docs/screenshots/make-screenshots.mjs en     (then restart with an empty folder for: de)
//
// With --seed-only it only fills the server, for pictures of the Android app and its widgets: log
// in there as "admin" (Anna). docs/screenshots/watch-snapshot.mjs makes the matching watch data.
//
// Writes docs/screenshots/<lang>-*.png. Needs Firefox and Node 22 or newer.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const LANG = process.argv[2] === 'de' ? 'de' : 'en';
const SEED_ONLY = process.argv.includes('--seed-only');
const BASE = process.env.MANTADO_URL ?? 'http://localhost:3998';
const OUT = path.dirname(new URL(import.meta.url).pathname);
const ADMIN = { username: 'admin', password: 'dev-admin-password' };

// ---------- demo data ----------

const tz = 'Europe/Berlin';
const day = (offset) => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d); // YYYY-MM-DD
};
const de = LANG === 'de';
const T = (en, german) => (de ? german : en);

async function api(token, method, url, body) {
  const res = await fetch(`${BASE}/api/v1${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${text}`);
  return text ? JSON.parse(text) : undefined;
}

async function login(username, password) {
  return api(null, 'POST', '/auth/login', { username, password, device_name: 'Firefox', platform: 'web' });
}

async function seed() {
  const anna = await login(ADMIN.username, ADMIN.password);
  const a = anna.token;
  if ((await api(a, 'GET', '/tasks')).length > 0) throw new Error('The server already has tasks; start it with an empty data folder.');
  const ben = await api(a, 'POST', '/users', { username: 'ben', display_name: 'Ben', password: 'ben-password-123' });
  const mia = await api(a, 'POST', '/users', { username: 'mia', display_name: 'Mia', password: 'mia-password-123' });

  const important = await api(a, 'POST', '/labels', { name: T('Important', 'Wichtig'), color: '#C0392B' });
  const school = await api(a, 'POST', '/labels', { name: T('School', 'Schule'), color: '#2E86C1' });

  const topic = (name, color, icon, extra = {}) => api(a, 'POST', '/topics', { name, color, icon, shared: true, member_ids: [ben.id, mia.id], ...extra });
  const home = await topic(T('Household', 'Haushalt'), '#35628A', 'home');
  const shop = await topic(T('Groceries', 'Einkauf'), '#2E8B57', 'cart', { shopping: true });
  const garden = await topic(T('Garden', 'Garten'), '#8E6C3A', 'garden', { member_ids: [ben.id] });
  const trip = await topic(T('Summer holiday', 'Sommerurlaub'), '#D35400', 'travel');

  const task = (body) => api(a, 'POST', '/tasks', body);
  // Start page: overdue, today, tomorrow.
  await task({ title: T('Send the tax return', 'Steuererklärung abschicken'), due_date: day(-2), priority: 3, label_ids: [important.id] });
  await task({ title: T('Take out the bins', 'Müll rausbringen'), due_date: day(0), topic_id: home.id, recurrence: 'FREQ=WEEKLY', assignee_id: ben.id });
  await task({ title: T('Pick up Mia from football', 'Mia vom Fußball abholen'), due_date: day(0), due_time: '17:30', duration_min: 30 });
  const gift = await task({ title: T("Birthday present for Grandma", 'Geburtstagsgeschenk für Oma'), due_date: day(0), topic_id: home.id, priority: 2 });
  await task({ title: T('Choose a photo book', 'Fotobuch aussuchen'), parent_id: gift.id, status: 'done' });
  await task({ title: T('Order and wrap it', 'Bestellen und einpacken'), parent_id: gift.id });
  await task({ title: T('Sign the school trip form', 'Zettel für den Schulausflug unterschreiben'), due_date: day(0), label_ids: [school.id] });
  // Done today, so the ring in the header shows progress.
  await task({ title: T('Buy bread rolls', 'Brötchen holen'), due_date: day(0), status: 'done' });
  await task({ title: T('Water the plants', 'Blumen gießen'), due_date: day(0), topic_id: home.id, status: 'done' });
  await task({ title: T('Dentist', 'Zahnarzt'), due_date: day(1), due_time: '09:00', duration_min: 45, location: T('Dr. Weber, Main Street 12', 'Dr. Weber, Hauptstraße 12') });
  await task({ title: T('Bleed the radiators', 'Heizkörper entlüften'), due_date: day(1), topic_id: home.id });
  await task({ title: T('Practise vocabulary', 'Vokabeln üben'), due_date: day(1), assignee_id: mia.id, label_ids: [school.id], recurrence: 'FREQ=DAILY' });
  // Later this week, for the calendar.
  await task({ title: T('Parents’ evening', 'Elternabend'), due_date: day(2), due_time: '19:00', duration_min: 90, label_ids: [school.id] });
  await task({ title: T('Car inspection', 'Auto zum TÜV'), due_date: day(3), due_time: '08:00', priority: 2 });
  await task({ title: T('Clean the windows', 'Fenster putzen'), due_date: day(4), topic_id: home.id, assignee_id: ben.id });
  await task({ title: T('Book the ferry', 'Fähre buchen'), due_date: day(5), topic_id: trip.id, label_ids: [important.id] });
  await task({ title: T('Swimming lesson', 'Schwimmkurs'), due_date: day(6), due_time: '10:00', duration_min: 60, assignee_id: mia.id });
  // Household and holiday without dates.
  await task({ title: T('Tidy up the cellar', 'Keller aufräumen'), topic_id: home.id, status: 'in_progress', assignee_id: ben.id });
  await task({ title: T('Renew passports', 'Reisepässe verlängern'), topic_id: trip.id, priority: 2 });
  await task({ title: T('Pack the camping gear', 'Campingsachen packen'), topic_id: trip.id });
  // Garden as a board.
  for (const [title, status, extra] of [
    [T('Scarify the lawn', 'Rasen vertikutieren'), 'open', {}],
    [T('Cut the hedge', 'Hecke schneiden'), 'open', { assignee_id: ben.id, due_date: day(5) }],
    [T('Turn the compost', 'Kompost umsetzen'), 'open', {}],
    [T('Build a raised bed', 'Hochbeet bauen'), 'in_progress', { assignee_id: ben.id }],
    [T('Buy seeds', 'Saatgut kaufen'), 'in_progress', {}],
    [T('Plant tomatoes', 'Tomaten pflanzen'), 'done', {}],
    [T('Clean the gutter', 'Dachrinne reinigen'), 'done', {}],
  ]) {
    await task({ title, status, topic_id: garden.id, ...extra });
  }
  // Groceries as a shopping list.
  for (const [title, status] of [
    [T('Milk', 'Milch'), 'open'], [T('Wholemeal bread', 'Vollkornbrot'), 'open'], [T('Apples', 'Äpfel'), 'open'],
    [T('Coffee', 'Kaffee'), 'open'], [T('Butter', 'Butter'), 'open'], [T('Tomatoes', 'Tomaten'), 'open'],
    [T('Pasta', 'Nudeln'), 'done'], [T('Washing-up liquid', 'Spülmittel'), 'done'],
  ]) {
    await task({ title, status, topic_id: shop.id });
  }
  // Inbox.
  await task({ title: T('Call the plumber about the tap', 'Klempner wegen Wasserhahn anrufen') });
  await task({ title: T('Recipe from Lisa', 'Rezept von Lisa') , description: 'https://example.org/recipe' });
  return { anna, topics: { home, shop, garden, trip } };
}

// ---------- Firefox over WebDriver BiDi ----------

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
  const context = contexts[0].context;
  return {
    send,
    context,
    close: async () => {
      try {
        await send('session.end');
      } catch {}
      proc.kill();
      fs.rmSync(profile, { recursive: true, force: true });
    },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { anna, topics } = await seed();
  if (SEED_ONLY) return console.log(`Filled ${BASE} (${LANG}); log in as ${ADMIN.username}.`);
  const ff = await firefox();
  const { send, context } = ff;
  const evaluate = (expression) => send('script.evaluate', { expression, target: { context }, awaitPromise: true });
  const go = async (url) => {
    await send('browsingContext.navigate', { context, url: `${BASE}${url}`, wait: 'complete' });
    await sleep(2500); // first sync and fonts
  };
  const shoot = async (name, width, height, theme = 'light') => {
    await send('browsingContext.setViewport', { context, viewport: { width, height }, devicePixelRatio: 2 });
    await evaluate(`localStorage.setItem('mantado.theme', ${JSON.stringify(theme)}); 0`);
    return name;
  };
  const save = async (name) => {
    await sleep(800);
    const { data } = await send('browsingContext.captureScreenshot', { context });
    const file = path.join(OUT, `${LANG}-${name}.png`);
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    console.log('wrote', path.relative(process.cwd(), file));
  };

  try {
    await go('/');
    const session = { token: anna.token, deviceId: anna.device.id, user: anna.user };
    await evaluate(`localStorage.setItem('mantado.session', ${JSON.stringify(JSON.stringify(session))});
      localStorage.setItem('mantado.lang', '${LANG}'); 0`);

    await shoot('start', 1280, 800);
    await go('/');
    await save('start');

    await shoot('kanban', 1280, 800);
    await evaluate(`localStorage.setItem('mantado.topicView', 'kanban'); 0`);
    await go(`/topics/${topics.garden.id}`);
    await save('kanban');

    await shoot('calendar', 1280, 800);
    await go(`/calendar/week/${day(0)}`);
    await save('calendar');

    await shoot('phone-start', 390, 844, 'dark');
    await go('/');
    await save('phone-start');

    await shoot('phone-shopping', 390, 844);
    await go(`/topics/${topics.shop.id}`);
    await save('phone-shopping');
  } finally {
    await ff.close();
  }
}

await main();
