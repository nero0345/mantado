// Watch data for screenshots: Anna's today list from make-screenshots.mjs as the watch keeps it
// (WatchStore, SharedPreferences "watch"). The watch emulator needs no phone that way.
//
//   node docs/screenshots/watch-snapshot.mjs en > /tmp/watch.xml
//   adb -s emulator-5556 push /tmp/watch.xml /data/local/tmp/watch.xml
//   adb -s emulator-5556 shell run-as org.mantado.app sh -c 'mkdir -p shared_prefs && cp /data/local/tmp/watch.xml shared_prefs/watch.xml'
//
// Then start the debug build of the watch app. The watch speaks the language of the watch, so
// for "de" switch it with: adb -s emulator-5556 shell cmd locale set-app-locales org.mantado.app --locales de-DE
const de = process.argv[2] === 'de';
const T = (en, german) => (de ? german : en);
const tz = 'Europe/Berlin';
const day = (offset) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(Date.now() + offset * 86_400_000));
const now = Date.now();

const snapshot = {
  protocol: 1,
  createdAt: now,
  today: day(0),
  loggedIn: true,
  userName: 'Anna',
  tasks: [
    { id: 't1', title: T('Send the tax return', 'Steuererklärung abschicken'), dueDate: day(-2), priority: 3 },
    { id: 't2', title: T('Birthday present for Grandma', 'Geburtstagsgeschenk für Oma'), dueDate: day(0), priority: 2, topic: T('Household', 'Haushalt'), topicColor: '#35628A', topicIcon: 'home', subtasksDone: 1, subtasksTotal: 2 },
    { id: 't3', title: T('Sign the school trip form', 'Zettel für den Schulausflug unterschreiben'), dueDate: day(0) },
    { id: 't4', title: T('Pick up Mia from football', 'Mia vom Fußball abholen'), dueDate: day(0), dueTime: '17:30' },
    { id: 't5', title: T('Water the plants', 'Blumen gießen'), dueDate: day(0), done: true },
  ],
};

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
process.stdout.write(`<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <string name="snapshot">${xml(JSON.stringify(snapshot))}</string>
    <string name="pending">[]</string>
    <long name="received_at" value="${now}" />
</map>
`);
