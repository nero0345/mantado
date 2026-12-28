# Changelog

All notable changes to Mantado. A release tag `v1.2.3` is the version of every part: server, web client, Linux app, phone and watch app. The section with the same number becomes the text of the release on GitHub. Why things are the way they are is recorded in [docs/ENTSCHEIDUNGEN.md](docs/ENTSCHEIDUNGEN.md) (German); the numbers in brackets point there.

## 0.12.1

- While you type a new task, Mantado shows open tasks that mean the same, also with other endings, word order or as one word (“Auto waschen”, “Waschen Auto”, “Autowäsche”), with a typo, or with an everyday word of the same meaning (“Wagen”, “Auto”). Confirming stops once and asks before a second one is added (web, Linux app and Android) (D-220).

## 0.12.0

- **Security:** granting admin rights, re-enabling an admin, creating an admin invitation and resetting a password now need the admin's own password. Two people using the same invitation link at the same moment no longer both get an account. The history no longer names a project the reader cannot see (D-201).
- **Security:** signing in as someone else in a second browser tab no longer mixes two accounts. On Android, signing out during a sync no longer brings the old data back, and another app can no longer crash Mantado with a made-up task (D-201).
- Links in comments and descriptions can be tapped, and a task's location opens in the maps app (D-202).
- Duplicate a task with its subtasks and your reminders (D-203).
- Mention people in comments with @. They get a notice even if they have nothing else to do with the task, as long as they can see it (D-204).
- Android: app lock with fingerprint, face or the screen lock, under More › App lock (D-205).
- Web: once installed through Chrome or Edge, Mantado appears in the share menu for texts, links, images and PDFs (D-206).
- Recurring tasks can take turns: pick the people in their order, and whoever is next gets the task and a notice (D-208).
- Skip a date of a recurring task without ticking it off or counting it as postponed (D-209).
- Shopping lists suggest what was on them before while you type, and tell you when an item is already there (D-210).
- Archive finished projects: they leave all lists and stop reminding, but stay under Projects › Archive (D-211).
- The search also finds comments (D-212).
- Android: a home screen widget with a shopping list to tick off (D-213).
- Recently deleted: tasks and your own projects can be brought back for 30 days, with subtasks, comments and attachments, under Tasks › Recently deleted (D-216).
- Templates: save a task or a project, and start it again for another date. Dates keep their distance to each other (D-217).
- Reminders that repeat every 10 to 60 minutes until the task is done or postponed (D-218).
- Week in review: what got done, what was left over and what keeps being postponed. No comparison between people (D-219).
- The server sends its answers compressed. The web app keeps tasks in memory, and the Android app only reads again what changed, so long lists react faster (D-214, D-215).
- Admins can set a new password for someone who forgot theirs, under Manage users (web and Android). The help already said so, but the button was missing (D-207).
- Android: text typed into title, location or note is saved even if you leave the task right away, and a sync no longer overwrites it. A broken connection or the sign-in page of a guest Wi-Fi no longer crashes the app or stops syncing. Files that cannot be read are reported instead of crashing the app (D-207).
- Web: recovery codes and new access keys show even if the connection drops right after. Date and time fields save only finished values. Signing out warns about files not uploaded yet. The reload after an update waits for unsaved text (D-207).
- Signing out also removes the profile photos from the device (D-207).
- Web and Android: shared texts of more than 4000 characters are shortened instead of being refused by the server.

## 0.11.3

- Web: the help page loads separately from the rest of the app, as the other pages do (D-200).
- Updated dependencies of server and web client.

## 0.11.2

- Server: a new or reset device with more than 500 records finishes its first sync again. After old deletions had been cleaned up, or after a restore, it received the first page over and over (D-199).
- Server: reminders that a push service does not accept for the moment are tried again for about 18 minutes. `deleted_at: null` in the API no longer deletes. The server stops at once while apps are connected. Parallel uploads of the same file no longer fail. Changing the password and deleting everything limit the attempts (D-199).
- Android: the connection for live updates is closed when the app goes to the background (D-199).
- Web and Android: deleting several tasks works even if one of them is already gone. Web: reminders are planned after a start without network, too (D-199).

## 0.11.1

- Watch: if the speech input stays black after a tap on the microphone, Mantado closes it after five seconds and starts it once more; if that fails too, the keyboard opens. An update that arrived earlier no longer interrupts a dictation (D-198).
- Watch: installing an update works on Wear OS 3 too; the app used a function that only exists from Android 13 on.
- Web and Linux app, a round of polish: in dark mode, all-day tasks of a project are readable in the calendar and the active menu item stands out. The calendar fits the width of a phone, and the assignee's face sits beside the title. Icons in lists line up at the right edge, Kanban cards are aligned, and quick add floats above the bottom edge (D-189).
- Linux app: drop-down fields take the colours of the scheme instead of the desktop theme's (D-190).
- Android: in dark mode the active tab, chosen chips and the plus button stand out. Switches look like those in the web client, labels are coloured chips, attachments and comments have symbols instead of emojis, Kanban cards are aligned, and the sign-in page has the blue header with the logo (D-190).
- Watch: the list has the blue-grey of the tile instead of purple, and round circles like the phone, red for high priority (D-190).
- Calendar text is black on light project colours and white on dark ones, so it is readable on all of them (D-189).
- Web and Linux app: drag a task to another day in the week views of the calendar. “Undo” brings it back (D-195).
- Second factor: under Settings › Second factor (web, Linux app and Android) an account can require a code from an authenticator app at sign-in, with ten recovery codes. Older Android versions cannot sign in to such an account; devices already signed in stay signed in (D-193).
- Access keys for Home Assistant and other programs, limited to tasks, projects and labels, read-only if you like, and revocable at any time (web, Linux app and Android). A new guide shows the setup in Home Assistant (D-192).
- Admins see when the last backup ran (web, Linux app and Android) and get a notification when it is more than three days old (`BACKUP_WARN_DAYS`). **This needs the new `backup.sh` and `restore.sh`: fetch them again on the server** (D-191).
- When a later version needs a newer `backup.sh` than the one on your server, Settings › Backup says so (D-197).
- Web: the app is split into several files, so the first visit loads a little less and after an update the libraries stay cached (D-196).
- Updated dependencies of server, web client, Android and Linux app.

## 0.10.13

- Under Account › Devices (web, Linux app and Android) every other device now has a switch for its notifications, for example to turn off the browser's once the app delivers them. The Android app takes over its own settings from the server at each sync. Turning notifications on from another device only works if that device has allowed them itself (D-188).

## 0.10.12

- Android: a tap on the morning summary opens "Today" with "Mine" instead of the app where you left it, so the overdue tasks are in view (D-187).

## 0.10.11

- Quick add understands more: next month and next year (their first day), the week after next, end of the month or year, in 2 years. Times of day set a time: "morgens"/"früh" 8:00, "vormittags" 10:00, "mittags" 12:00, "nachmittags" 15:00, "abends" 18:00, "nachts" 22:00, also as "morgen früh", "heute Abend", "Freitagabend" or "tomorrow morning". Next to a clock time they pick the half of the day, "um 8 abends" is 20:00. "heute abend" used to set only the date (D-186).

## 0.10.10

- Linux app: a click on the tray icon opens the window again. The icon now registers through ksni instead of libappindicator, which offered panels such as Cinnamon no way to report a click; only the menu worked (D-185).

## 0.10.9

- Android: the settings are an overview of rows like in the web client: Account, Appearance, Tasks, Admin, App, Help and About Mantado. Notifications, reminders with the morning summary, appearance and attachment storage each open their own page. The new group App holds reliability, updates and the watch app; its rows name in red what is missing or waiting (D-184).
- Web and Linux app: the settings get the same groups App (download of the Android apps), Help and About Mantado (D-184).
- About Mantado now has only a short description and the versions: the Linux app shows its own version as well as the server's, the Android app its own and the server's (D-184).
- Web, Linux and Android: the attachment storage is described as "storage used on the server" instead of the household's (D-184).
- Docs: the FAQ and the server guides no longer speak of a household; `TZ` is the time zone of the server (D-147, D-184).

## 0.10.8

- Web and Linux app: under Settings › Appearance the language now comes first, above colours and manta (D-183).
- Web: notifications can be switched on in Vivaldi on the desktop. Its push address points to `jmt17.google.com`, Google's second push host, which the server refused (D-183).
- Server: when a browser's push address is refused, the message names its host, so it is clear what `WEBPUSH_EXTRA_HOSTS` would need. The rest of the address is left out, it identifies the subscription (D-183).

## 0.10.7

- Android: ticking off in the “Today” widget works on every launcher. On some phones (seen on a OnePlus) the box showed a tick, but the task stayed open and the tick was gone after scrolling. The row now has a circle like the app, and a tap on it takes the same way as a tap on the title (D-181).
- Web and Linux app: the settings are no longer one long page. An overview with rows like in the Android app leads to sub pages: Account (profile and password, devices, attachment storage), Appearance (colours, language, manta), Tasks (notifications, reminders, labels), Admin for admins (manage users, invitations, delete everything) and About Mantado. Each sub page has a back arrow, and the help signs are where they were (D-182).
- Web and Linux app: quiet hours have a tick. Without it the fields are hidden; with it they start at 22:00 to 07:00, and “from” and “to” can both be changed right away. Before, “to” stayed locked until “from” was saved, and in the Linux app it never unlocked, because WebKitGTK reports a time only when the field is left (D-182).
- Linux app: “Send test message” only reports success once the message was handed to the desktop, and says so if it did not arrive or the system refused to show it. A fetch of the notification inbox that never returns no longer blocks all later notifications until a restart, and an app started with the computer before the network was up now loads its device settings at the next sync instead of staying silent (D-182).

## 0.10.6

- Android: the introduction has three new pages for what is hard to find alone: what quick add and dictation recognise (date, time, #project, !priority), swiping and long press, and the shortcut on the app icon, sharing from other apps and the spoken “comma” on the watch. Each has a small animation like the other pages (D-179).
- Web and Android: a "Did you know?" card on the start page shows one tip at a time, with "More about it" leading to the help entry. Each device shows a tip once, the × hides them all, and the phone leaves out what its introduction already showed. A new tip appears when an update brings an important feature. All tips are in the help under "Tips" (D-180).
- Help: dictation now says that day, time and priority can be spoken along with the task.
- “Delete everything” for admins, in the web and Android settings: removes all tasks, projects and shopping lists of everyone, with comments and attachments, after asking for the admin's password. Accounts, devices, labels and settings stay, so nobody has to set anything up again (D-178).

## 0.10.5

- Android: a reminder the phone missed comes late instead of never. That happened when a task was created in the browser shortly before its reminder and the phone only learned about it at its next sync, or when the system dropped the alarm. Reminders up to half an hour old are caught up, each only once. Reminder defaults changed in the browser now apply as soon as the app is opened, not only after opening its settings (D-177).

## 0.10.4

- Web: the progress ring on the start page shows how many tasks are still open inside it, as the Android widget does. On narrow screens, where the text next to it is hidden, the ring had no number at all.
- Watch: “Version and updates” at the bottom of the list shows the installed version, the phone link and a “Check for update” button. The phone then asks the server right away and sends a newer watch app at once, also if it sent the same version a short while ago. Needs the phone app of this version (D-176).

## 0.10.3

- Watch: the complication “Mantado: open today” only shows a tick when nothing is left; before, many watch faces showed the tick next to overdue tasks. Ring on tile and complication now also fill when an overdue task is ticked off. This needs the phone app of this version (D-175).
- Watch: projects without a symbol show a dot in their colour in the list. “Mantado: dictate” is a round blue button where the watch face allows colour, otherwise just the microphone (D-175).
- Quick add understands the priority also as keyboards and dictation write it: “#Home! high”, “priority high”, “with high priority” (D-175).
- Android: the settings are sorted from your account outwards, with sign-out and “About Mantado” at the end (D-174).

## 0.10.2

- The manta in the app icons, the watch icon, the notification symbol and the logo has smooth edges; before, its outline looked slightly wavy when shown large. The logo and the lettering “Mantado” are now also available as SVG in `docs/brand` (D-173).

## 0.10.1

- In dark mode, a dark manta under empty lists has a clearly visible light edge again; before it nearly vanished into the background (D-172).

## 0.10.0

- Quick add understands date, time, project and priority in the text: “Dentist tomorrow 10am #Home !high”. What was recognised shows as chips below the field, and × keeps a word as text. The Android app does the same, also for dictation, the voice shortcut and the watch (D-162).
- Several tasks at once: Ctrl-, ⌘- or Shift-click in the web app, press and hold on touch screens and in the Android app. A bar offers Done, Date, Project and Delete, each with Undo (D-163).
- Morning summary: under Settings › Notifications a daily message at a chosen time with what is due today and how many tasks are overdue. Quiet hours apply; on empty days nothing comes (D-164).
- History: tasks other people work on too show who changed what, for example “Ben moved the date to Fri 11/12”, below the comments. The server needs this version (D-165).
- Web: Ctrl K (⌘K) opens a search for pages, projects and tasks and can create a task; n, /, j, k, x, g and ? are keyboard shortcuts (D-161).
- Android: the app starts with the manta on blue instead of an empty screen (D-160).
- Projects can have a symbol (house, cart, plane, …) in their colour. It shows wherever the colour dot was. New projects get one suggested from their name. The server needs this version to store it (D-166).
- Profile photos: under Settings › Profile each person can add a photo. It shows with comments, on assigned tasks and in the header of shared projects, which now lists the members as faces (D-167).
- The web start page shows today's progress as a ring, like the Android widget. Both now count an overdue task ticked off today as done (D-168).
- The task details show the project's colour along the top and its symbol and name (D-169).
- READMEs: framed screenshots of browser and phone at the top; `docs/brand/social-preview.png` for shared links (D-170).
- The Android app and the watch draw the project symbols with the same drawings as the web app. The watch shows the symbol next to the project; this needs the phone app of this version (D-171).
- In dark mode, dark project and label colours are shown lighter so they stay visible (D-171).
- Web: tasks glide out of lists and the others move up, instead of jumping. Nothing moves when the system asks for reduced motion (D-171).
- Web: long titles wrap instead of being cut, the start page uses one column when the detail panel leaves too little room, and the title in the details grows with its text.

## 0.9.9

- A shopping list can do without departments, say for a DIY store: “Sort by department” in the project settings. Turned off, items stay in the order they were added (D-159).
- A server on the image `latest` now shows the release number under Settings › About Mantado when it runs a release, instead of the commit (D-158).

## 0.9.8

- Swiping a done task to the left deletes it, on Android and on touch screens in the web app. Swiping right still opens it again. Only who may delete the task can do this (D-150).
- Deleting a task, swiping it away and “Remove done items” on a shopping list no longer ask first. Instead a message with “Undo” shows for six seconds; only then is it really deleted (D-154).
- The Android app offer after creating an account in the phone's browser has a second button, “Sign in to the app”. It opens the app with server address and username filled in (D-153).
- Opening an invitation link while already signed in now says so and offers to sign out, instead of silently showing the start page (D-152).
- The Docker image is now also built for arm64, so it runs on a Raspberry Pi 4 or 5 (D-151).
- Build tools: `glob` raised to 14.0.8, which clears the Dependabot warnings about `glob` and `minimatch` (D-151).
- Ticking off a task now shows a short pop: the circle fills, bounces and shows the check, the phone taps lightly, and then the task leaves the list. In the Android app tasks glide out of lists instead of jumping, and shopping lists use the same round checks as everything else (D-155).
- In the web app on phones, messages such as “Undo” no longer cover the bottom navigation or the input field of a shopping list (D-155).
- Android: the app no longer says “You are already signed in to the app” on every start after a sign-in link was used, and a task from an old notification no longer opens again after rotating the phone (D-153).
- Android: “Install” on a new version now downloads and installs it inside the app, with a progress bar, instead of handing the download to the browser. The first time Android asks to allow Mantado to install apps; afterwards a notification confirms the update (D-156).
- Shopping lists are sorted by department in store order, from fruit and vegetables to household. A wrong department can be changed in the item's details and is remembered for the list. Counts come from the title (“2 milk”), adding an item that is already on the list raises its count, and + and − next to an item change it. The server needs this version before the apps can change departments (D-157).
- The web app shows the version the server runs under Settings › About Mantado.

## 0.9.7

- Mantado no longer presents itself as a family app. The new tagline “Share. Remind. Tick off.” (German “Teilen. Erinnern. Abhaken.”) is in the Linux package, the web app, the READMEs and the promo clip. In the settings the section is now called “Account”, and labels apply to “all users” (D-147).
- After creating an account from an invitation in the browser of an Android phone, the web app offers the Android app once, with download button and server address. Other devices see nothing new (D-148).
- Deleting a shopping list now deletes its items too, for every member, instead of moving them to the Inbox as tasks. The confirmation says so (D-149).
- Download buttons that are links now show their text in the right colour.

## 0.9.6

The first release. Mantado has been in daily use since November 2026; this is everything up to that point.

### Tasks and projects

- Tasks with due date and time, notes, labels, assignee and one level of subtasks (D-001, D-030).
- Projects with members, colours, filters and a Kanban board whose columns are the task status (D-071, D-099).
- "Today" start page with "Mine" and "Delegated", a task list with search and filters, quick capture everywhere (D-041, D-100, D-102).
- Recurring tasks: daily, weekly on chosen days, monthly by date or weekday, yearly, or counted from completion (D-089 to D-092).
- Calendar for 1 day, 7 days, a week or 3 weeks, without an hour grid (D-093, D-101).
- Postpone by tapping or swiping, never into the past (D-053, D-098).
- Comments on tasks and a shared shopping list (D-123, D-124).
- Attachments up to 25 MB; photos are scaled down before upload (D-073 to D-079).

### Reminders and notifications

- Personal reminders per task, with default reminders for tasks you do yourself (D-043, D-044, D-056).
- Web Push in the browser without a third-party service; Android fetches its messages itself (D-046, D-059).
- Quiet hours and notification days per device, snooze, "Done" right from the notification (D-049, D-051, D-111, D-112).
- Notifications about changes go to the person who has to do the task (D-050, D-055).

### Apps

- Web client as an installable PWA that also works offline (D-013, D-054).
- Linux app (Tauri) with tray icon, autostart and native notifications (D-086 to D-088).
- Android app with sync, exact reminders, sharing into Mantado, shortcuts, a quick settings tile, voice capture and two home screen widgets (D-063, D-120 to D-122, D-128, D-135).
- Android without a server: a local account on the phone, with backup and a later move to a server (D-113).
- Wear OS app via the phone: today list, ticking off, dictation, a tile with progress ring and microphone, and complications; a spoken "comma" splits dictation into several tasks (D-080 to D-085, D-136, D-145, D-146).
- The watch app updates itself: the phone fetches a newer version from the server and hands it to the watch; the phone and web app offer it for download for the first installation (D-144).
- English as a second language in every app and in the server's messages (D-115).
- Ten colour schemes per device, a short introduction on first start and a help page in every app (D-114, D-118, D-137, D-139).

### Server and operation

- One Docker image with API and web client; SQLite with migrations on start (D-006, D-014, D-095).
- Sync with per-field conflict resolution, so offline changes on several devices merge (D-015 to D-022).
- Invitations by link, device tokens that can be revoked, an account rescue from the shell (D-009, D-036, D-133).
- Backup and restore scripts; the server offers the newest Android app for download and the Linux app comes from an apt repository (D-125, D-127, D-134).
- A security audit with all findings fixed (D-129 to D-131).
