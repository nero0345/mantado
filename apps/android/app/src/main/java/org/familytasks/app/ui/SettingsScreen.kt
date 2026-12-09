package org.familytasks.app.ui

// Settings ("Mehr"): links to profile, labels, devices and user management; this device
// (notifications, quiet hours, days, test), my reminder defaults, reliability on Android
// (exact alarms, battery optimisation), sync state, logout.

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.familytasks.app.app
import org.familytasks.app.core.AttachmentUsage
import org.familytasks.app.core.WEEKDAY_SHORT
import org.familytasks.app.data.ApiException
import org.familytasks.app.data.InstallState
import org.familytasks.app.data.LocalNetwork
import org.familytasks.app.data.SessionState
import org.familytasks.app.data.formatBytes
import org.familytasks.app.sync.SyncStatus
import org.familytasks.wearlink.tr

private val LEADS = listOf<Int?>(null, 0, 5, 10, 15, 30, 60, 120, 1440)
private val ALLDAY_DAYS get() = listOf(0 to tr("Am Tag selbst"), 1 to tr("Am Vortag"), 2 to tr("2 Tage vorher"), 3 to tr("3 Tage vorher"), 7 to tr("1 Woche vorher"))

private fun leadLabel(min: Int?) = when (min) {
    null -> tr("Keine Erinnerung")
    0 -> tr("Zum Termin")
    1440 -> tr("1 Tag vorher")
    60 -> tr("1 Stunde vorher")
    120 -> tr("2 Stunden vorher")
    else -> tr("{n} Minuten vorher", "n" to min)
}

@SuppressLint("BatteryLife")
@Composable
fun SettingsScreen(vm: AppViewModel, session: SessionState, open: (String) -> Unit) {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    val status by vm.syncStatus.collectAsState()
    val pending by vm.pending.collectAsState()
    var permitted by remember { mutableStateOf(app.notifications.enabled()) }
    var exact by remember { mutableStateOf(app.reminders.canScheduleExact()) }
    val power = context.getSystemService(PowerManager::class.java)
    var unrestricted by remember { mutableStateOf(power.isIgnoringBatteryOptimizations(context.packageName)) }
    var localNeeded by remember { mutableStateOf(LocalNetwork.needed(context, session.serverUrl)) }
    var pickQuiet by remember { mutableIntStateOf(0) } // 1 = start, 2 = end, 3 = all-day time
    val device = session.device
    val me = session.me

    LifecycleResumeEffect(Unit) {
        permitted = app.notifications.enabled()
        exact = app.reminders.canScheduleExact()
        unrestricted = power.isIgnoringBatteryOptimizations(context.packageName)
        localNeeded = LocalNetwork.needed(context, session.serverUrl)
        onPauseOrDispose { }
    }
    LaunchedEffect(Unit) { app.refreshAccount() }
    var usage by remember { mutableStateOf<AttachmentUsage?>(null) }
    val local = session.isLocal
    LaunchedEffect(Unit) { if (!local) usage = runCatching { app.api.attachmentUsage() }.getOrNull() }
    var confirmWipe by remember { mutableStateOf(false) }
    var wipeServer by remember { mutableStateOf(false) }

    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { permitted = app.notifications.enabled() }
    val localPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        localNeeded = LocalNetwork.needed(context, session.serverUrl)
        if (!localNeeded) vm.syncNow()
    }
    fun toast(text: String) = Toast.makeText(context, text, Toast.LENGTH_SHORT).show()
    fun failed(e: Throwable) = toast(if (e is ApiException) e.message ?: tr("Fehler") else tr("Das hat nicht geklappt. Bist du online?"))
    fun patchDevice(vararg pairs: Pair<String, JsonElement>) = scope.launch {
        runCatching { app.updateDevice(JsonObject(pairs.toMap())) }.onSuccess { app.reminders.replan() }.onFailure(::failed)
    }
    fun patchMe(vararg pairs: Pair<String, JsonElement>) = scope.launch {
        runCatching { app.updateMe(JsonObject(pairs.toMap())) }.onSuccess { app.reminders.replan(); toast(tr("Gespeichert")) }.onFailure(::failed)
    }

    val update by app.updates.available.collectAsState()
    var checking by remember { mutableStateOf(false) }
    var savingWatchApp by remember { mutableStateOf(false) }
    fun download(release: org.familytasks.app.core.AppRelease) {
        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(app.updates.downloadUrl(release)))) }
            .onFailure { toast(tr("Kein Browser gefunden.")) }
    }
    // Updates install inside the app (D-156); the first time Android needs "Install unknown apps".
    val install by app.updates.install.collectAsState()
    var awaitingPermission by remember { mutableStateOf<org.familytasks.app.core.AppRelease?>(null) }
    fun installUpdate(release: org.familytasks.app.core.AppRelease) {
        if (!app.updates.canInstall()) {
            awaitingPermission = release
            toast(tr("Erlaube Mantado, Apps zu installieren, und komm dann zurück."))
            runCatching { context.startActivity(app.updates.permissionIntent()) }
            return
        }
        app.scope.launch { app.updates.installUpdate(release) }
    }
    LifecycleResumeEffect(awaitingPermission) {
        awaitingPermission?.let { release ->
            if (app.updates.canInstall()) {
                awaitingPermission = null
                app.scope.launch { app.updates.installUpdate(release) }
            }
        }
        onPauseOrDispose { }
    }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 48.dp)) {
        TopSpacer()
        update?.let { release ->
            CardGroup(Modifier.padding(top = 8.dp)) {
                Text(tr("Neue Version {version} verfügbar", "version" to release.versionName), Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp), style = MaterialTheme.typography.titleMedium)
                when (val state = install) {
                    is InstallState.Downloading -> {
                        val percent = state.fraction?.let { (it * 100).toInt() }
                        Hint(if (percent != null) tr("Wird geladen … {percent} %", "percent" to percent) else tr("Wird geladen …"))
                        val progress = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 16.dp)
                        if (state.fraction != null) LinearProgressIndicator(progress = { state.fraction }, modifier = progress)
                        else LinearProgressIndicator(progress)
                    }
                    InstallState.Installing -> {
                        Hint(tr("Wird installiert … Mantado schließt sich dabei und meldet sich danach mit einer Benachrichtigung."))
                        LinearProgressIndicator(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 16.dp))
                    }
                    InstallState.NeedsPermission -> {
                        Hint(tr("Android muss Mantado einmal erlauben, Apps zu installieren."))
                        Button(onClick = { installUpdate(release) }, Modifier.padding(start = 16.dp, bottom = 12.dp)) { Text(tr("Erlauben")) }
                    }
                    is InstallState.Failed -> {
                        Hint(
                            when (state.reason) {
                                InstallState.Reason.DOWNLOAD -> tr("Das Herunterladen hat nicht geklappt. Bist du online?")
                                InstallState.Reason.CHECK -> tr("Die Datei vom Server passt nicht zu dieser App und wurde verworfen.")
                                InstallState.Reason.INSTALL -> tr("Android hat die Installation abgelehnt.")
                            },
                        )
                        Row(Modifier.padding(start = 16.dp, bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { installUpdate(release) }) { Text(tr("Nochmal versuchen")) }
                            TextButton(onClick = { download(release) }) { Text(tr("Im Browser laden")) }
                        }
                    }
                    InstallState.Idle -> {
                        Hint(tr("Installiert ist {version}. Mantado lädt die neue Version und installiert sie, deine Daten bleiben erhalten.", "version" to app.updates.installedName))
                        Button(onClick = { installUpdate(release) }, Modifier.padding(start = 16.dp, bottom = 12.dp)) { Text(tr("Installieren")) }
                    }
                }
            }
        }
        // Order (D-174): me, how it looks and speaks to me, what is shared, the watch, then sync,
        // sign-out and the app itself.
        SectionHeader(if (local) tr("Profil") else tr("Konto"))
        CardGroup {
            NavRow(if (local) tr("Profil") else tr("Profil und Passwort"), me.displayName) { open("settings/profile") }
            if (!local) NavRow(tr("Geräte"), tr("Anmeldungen ansehen und sperren")) { open("settings/devices") }
        }
        SectionHeader(tr("Darstellung"))
        CardGroup {
            Text(tr("Farbschema"), Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 8.dp), style = MaterialTheme.typography.titleSmall)
            ThemePicker(Modifier.padding(horizontal = 16.dp))
            // Both words, so the choice can be found whatever language is showing (D-115).
            ChoiceRow("Sprache · Language", LangChoice.entries.map { it to it.label }, app.appearance.language) {
                if (it != app.appearance.language) {
                    app.setLanguage(it)
                    (context as? android.app.Activity)?.recreate()
                }
            }
            Text(tr("Manta"), Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 8.dp), style = MaterialTheme.typography.titleSmall)
            MantaPicker(Modifier.padding(horizontal = 16.dp))
            Hint(tr("Der Manta zeigt sich ab und zu von selbst. Wo sonst noch, findest du selbst heraus."))
            Hint(tr("Gilt nur für dieses Gerät."))
        }
        SectionHeader(tr("Benachrichtigungen"), help = Help.QUIET_HOURS)
        CardGroup {
            if (!permitted) {
                Hint(tr("Mantado darf noch keine Benachrichtigungen zeigen."))
                Button(onClick = {
                    if (Build.VERSION.SDK_INT >= 33) permission.launch(Manifest.permission.POST_NOTIFICATIONS)
                    else context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
                }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Erlauben")) }
            }
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(tr("Auf diesem Gerät ({name})", "name" to device.name))
                    Text(if (local) tr("Erinnerungen an deine Aufgaben") else tr("Erinnerungen und Änderungen an deinen Aufgaben"), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Switch(device.notificationsEnabled, { patchDevice("notifications_enabled" to JsonPrimitive(it)) })
            }
            if (device.notificationsEnabled) {
                ValueRow(tr("Ruhezeit von"), device.quietStart ?: tr("Keine"), onClick = { pickQuiet = 1 })
                if (device.quietStart != null) {
                    ValueRow(tr("bis"), device.quietEnd ?: "–", onClick = { pickQuiet = 2 }) {
                        TextButton(onClick = { patchDevice("quiet_start" to JsonNull, "quiet_end" to JsonNull) }) { Text(tr("Keine Ruhezeit")) }
                    }
                }
                Text(tr("An diesen Tagen"), Modifier.padding(start = 16.dp, top = 8.dp), style = MaterialTheme.typography.labelSmall)
                FlowRow(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    WEEKDAY_SHORT.forEachIndexed { i, label ->
                        val day = i + 1
                        val on = day in device.notifyDays
                        FilterChip(on, enabled = !(on && device.notifyDays.size == 1), onClick = {
                            val days = if (on) device.notifyDays - day else device.notifyDays + day
                            patchDevice("notify_days" to JsonArray(days.sorted().map(::JsonPrimitive)))
                        }, label = { Text(tr(label)) })
                    }
                }
                Hint(tr("In der Ruhezeit und an abgewählten Tagen bleibt dieses Gerät still."))
                if (!local) OutlinedButton(onClick = {
                    scope.launch {
                        runCatching { app.api.testPush(device.id); app.sync.syncNow() }.onSuccess { toast(tr("Testnachricht angefordert")) }.onFailure(::failed)
                    }
                }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Testnachricht senden")) }
                if (!local) Hint(tr("Meldungen über Änderungen anderer holt Mantado ab: sofort, wenn die App offen ist, sonst etwa alle 15 Minuten."))
            }

        }
        SectionHeader(tr("Erinnerungen"))
        CardGroup {
            Hint(tr("Meine Standard-Erinnerungen. Gelten für Aufgaben, die du selbst erledigst; in jeder Aufgabe kannst du sie überschreiben."))
            ChoiceRow(tr("Aufgaben mit Uhrzeit"), LEADS.map { it to leadLabel(it) }, me.defaultReminderMin) {
                patchMe("default_reminder_min" to (it?.let(::JsonPrimitive) ?: JsonNull))
            }
            val allDayOff = me.alldayReminderTime == null
            ChoiceRow(tr("Ganztägige Aufgaben"), listOf<Int?>(null).map { it to tr("Keine Erinnerung") } + ALLDAY_DAYS.map { (d, l) -> d to l },
                if (allDayOff) null else me.alldayReminderDaysBefore) { days ->
                if (days == null) patchMe("allday_reminder_time" to JsonNull)
                else patchMe("allday_reminder_days_before" to JsonPrimitive(days), "allday_reminder_time" to JsonPrimitive(me.alldayReminderTime ?: "12:00"))
            }
            if (!allDayOff) ValueRow(tr("um"), tr("{time} Uhr", "time" to me.alldayReminderTime), onClick = { pickQuiet = 3 })

        }
        // The morning summary (D-164); a server from before it does not know the setting.
        if (local || me.dailySummaryTime != org.familytasks.app.core.SUMMARY_UNKNOWN) {
            val summary = me.dailySummaryTime?.takeIf { it != org.familytasks.app.core.SUMMARY_UNKNOWN }
            SectionHeader(tr("Morgen-Zusammenfassung"))
            CardGroup {
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(tr("Jeden Tag eine Übersicht, was heute ansteht"), Modifier.weight(1f))
                    Switch(summary != null, { patchMe("daily_summary_time" to if (it) JsonPrimitive("07:30") else JsonNull) })
                }
                if (summary != null) ValueRow(tr("um"), tr("{time} Uhr", "time" to summary), onClick = { pickQuiet = 4 })
                Hint(tr("Nur an Tagen, an denen etwas fällig oder überfällig ist. In der Ruhezeit eines Geräts kommt sie dort nicht."))
            }
        }
        SectionHeader(tr("Zuverlässigkeit"), help = Help.BATTERY)
        CardGroup {
            if (localNeeded) {
                Hint(tr("Der Server liegt im Heimnetz. Ohne die Berechtigung für Geräte im lokalen Netzwerk kann Mantado ihn nicht erreichen."))
                Button(onClick = { localPermission.launch(LocalNetwork.PERMISSION) }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Zugriff aufs Heimnetz erlauben")) }
            }
            if (!exact && Build.VERSION.SDK_INT >= 31) {
                Hint(tr("Erinnerungen können sich um einige Minuten verspäten, weil exakte Wecker nicht erlaubt sind."))
                OutlinedButton(onClick = {
                    context.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}")))
                }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Exakte Wecker erlauben")) }
            } else {
                Hint(tr("Erinnerungen werden als exakte Wecker gestellt."))
            }
            // Without a server there is no background sync the battery saver could delay.
            if (!local && !unrestricted) {
                Hint(tr("Der Energiesparmodus kann den Abgleich im Hintergrund verzögern. Für pünktliche Meldungen Mantado davon ausnehmen."))
                OutlinedButton(onClick = {
                    context.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}")))
                }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Akku-Optimierung ausschalten")) }
            } else if (!local) {
                Hint(tr("Mantado ist von der Akku-Optimierung ausgenommen."))
            }

        }
        SectionHeader(if (local) tr("Aufgaben") else tr("Gemeinsam"))
        CardGroup {
            NavRow(tr("Labels"), if (local) tr("Eigene Labels für Aufgaben") else tr("Für alle Nutzer gemeinsam")) { open("settings/labels") }
            if (!local && me.role == "admin") NavRow(tr("Nutzer verwalten"), tr("Konten anlegen, einladen, Rollen")) { open("settings/users") }
            if (!local && me.role == "admin") NavRow(tr("Alles löschen"), tr("Aufgaben, Projekte und Listen aller")) { wipeServer = true }
            usage?.let { StorageRow(it) }
        }
        // The first installation on a watch (D-144); later the phone hands updates over itself.
        if (!local) {
            SectionHeader(tr("Uhr"))
            CardGroup {
                Hint(tr("Beim ersten Mal kommt die Uhr-App mit adb oder einer Installer-App auf die Uhr. Danach bringt die Handy-App neue Versionen selbst hinüber."))
                OutlinedButton(
                    enabled = !savingWatchApp,
                    onClick = {
                        savingWatchApp = true
                        scope.launch {
                            val (result, release) = app.watchUpdates.saveToDownloads()
                            savingWatchApp = false
                            when (result) {
                                org.familytasks.app.wear.WatchUpdates.Saved.OK ->
                                    toast(tr("Uhr-App {version} liegt jetzt unter „Downloads“.", "version" to (release?.versionName ?: "")))
                                org.familytasks.app.wear.WatchUpdates.Saved.NONE -> toast(tr("Der Server bietet keine Uhr-App an."))
                                org.familytasks.app.wear.WatchUpdates.Saved.FAILED -> toast(tr("Das hat nicht geklappt. Bist du online?"))
                            }
                        }
                    },
                    modifier = Modifier.padding(horizontal = 16.dp),
                ) { Text(if (savingWatchApp) tr("Wird heruntergeladen …") else tr("Uhr-App herunterladen")) }
            }
        }
        if (local) {
            SectionHeader(tr("Ohne Server"))
            CardGroup {
                Hint(tr("Mantado läuft nur auf diesem Handy und der Uhr. Es wird nichts abgeglichen, Anhänge bleiben auf dem Handy."))
                Button(onClick = { open("settings/connect") }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Mit Server verbinden")) }
                Hint(tr("Deine Aufgaben, Projekte und Anhänge werden dabei in das Konto auf dem Server übertragen."))
            }
            BackupSection()
            SectionHeader(tr("Daten"))
            CardGroup {
                OutlinedButton(onClick = { confirmWipe = true }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Lokale Daten löschen")) }
                Hint(tr("Löscht alle Aufgaben und Anhänge auf diesem Handy. Danach kannst du neu beginnen oder dich anmelden."))
            }
        }
        if (!local) SectionHeader(tr("Abgleich"))
        if (!local) CardGroup {
            val time = status.lastSyncAt?.atZone(ZoneId.systemDefault())?.format(DateTimeFormatter.ofPattern("HH:mm"))
            val state = when (status.state) {
                SyncStatus.State.SYNCING -> tr("Gleicht gerade ab …")
                SyncStatus.State.OFFLINE -> tr("Offline. Änderungen werden später übertragen.")
                SyncStatus.State.ERROR -> tr("Fehler: {error}", "error" to status.error)
                SyncStatus.State.IDLE -> time?.let { tr("Zuletzt abgeglichen um {time} Uhr", "time" to it) } ?: tr("Noch nicht abgeglichen")
            }
            Hint(state + if (pending > 0) " · " + tr("{n} Änderung(en) warten", "n" to pending) else "")
            OutlinedButton(onClick = { vm.syncNow() }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Jetzt abgleichen")) }

        }
        if (!local) SectionHeader(tr("Abmelden"))
        if (!local) CardGroup {
            Hint(tr("Angemeldet als {name} ({username}) bei {server}", "name" to me.displayName, "username" to me.username, "server" to session.serverUrl))
            OutlinedButton(onClick = { scope.launch { app.logout() } }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Abmelden")) }
            Hint(tr("Beim Abmelden werden alle Daten auf diesem Gerät gelöscht. Nicht übertragene Änderungen gehen verloren."))
        }
        SectionHeader(tr("Über Mantado"))
        CardGroup {
            NavRow(tr("Hilfe"), tr("Kurz erklärt, wie Mantado funktioniert, und was hilft, wenn etwas nicht klappt.")) { open("settings/help") }
            Hint(tr("App-Version {version}", "version" to app.updates.installedName))
            if (!local) OutlinedButton(
                enabled = !checking,
                onClick = {
                    checking = true
                    scope.launch {
                        val result = app.updates.check(force = true)
                        checking = false
                        when (result) {
                            org.familytasks.app.data.AppUpdates.Result.CURRENT -> toast(tr("Du hast die neueste Version."))
                            org.familytasks.app.data.AppUpdates.Result.NONE -> toast(tr("Der Server bietet keine App zum Herunterladen an."))
                            org.familytasks.app.data.AppUpdates.Result.FAILED -> toast(tr("Das hat nicht geklappt. Bist du online?"))
                            org.familytasks.app.data.AppUpdates.Result.NEWER -> Unit
                        }
                    }
                },
                modifier = Modifier.padding(horizontal = 16.dp),
            ) { Text(tr("Nach Updates suchen")) }
            OutlinedButton(onClick = { open("intro") }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Einführung ansehen")) }
        }
    }

    if (confirmWipe) androidx.compose.material3.AlertDialog(
        onDismissRequest = { confirmWipe = false },
        title = { Text(tr("Lokale Daten löschen?")) },
        text = { Text(tr("Alle Aufgaben, Projekte und Anhänge auf diesem Handy werden gelöscht. Das lässt sich nicht rückgängig machen. Wer sie behalten will, erstellt vorher eine Sicherung.")) },
        confirmButton = { TextButton(onClick = { confirmWipe = false; scope.launch { app.logout() } }) { Text(tr("Löschen"), color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton(onClick = { confirmWipe = false }) { Text(tr("Abbrechen")) } },
    )

    if (wipeServer) WipeServerDialog(onDismiss = { wipeServer = false }) { password, done ->
        scope.launch {
            runCatching { app.api.wipe(password) }
                .onSuccess {
                    wipeServer = false
                    toast(tr("Gelöscht: {tasks} Aufgaben, {topics} Projekte und Listen.", "tasks" to it.tasks.toString(), "topics" to it.topics.toString()))
                    vm.syncNow()
                }
                .onFailure { if (it is ApiException && it.status == 403) toast(tr("Das Passwort stimmt nicht.")) else failed(it) }
            done()
        }
    }

    when (pickQuiet) {
        1 -> TimePickDialog(device.quietStart ?: "22:00", { pickQuiet = 0 }) { t ->
            pickQuiet = 0
            if (t != null) patchDevice("quiet_start" to JsonPrimitive(t), "quiet_end" to JsonPrimitive(device.quietEnd ?: "07:00"))
        }
        2 -> TimePickDialog(device.quietEnd ?: "07:00", { pickQuiet = 0 }) { t ->
            pickQuiet = 0
            if (t != null) patchDevice("quiet_end" to JsonPrimitive(t))
        }
        3 -> TimePickDialog(me.alldayReminderTime ?: "12:00", { pickQuiet = 0 }) { t ->
            pickQuiet = 0
            if (t != null) patchMe("allday_reminder_time" to JsonPrimitive(t))
        }
        4 -> TimePickDialog(me.dailySummaryTime?.takeIf { it != org.familytasks.app.core.SUMMARY_UNKNOWN } ?: "07:30", { pickQuiet = 0 }) { t ->
            pickQuiet = 0
            if (t != null) patchMe("daily_summary_time" to JsonPrimitive(t))
        }
    }
}

/** Attachment storage of the household; the limits are set on the server (D-079). */
@Composable
private fun StorageRow(u: AttachmentUsage) {
    val limit = u.limitBytes
    androidx.compose.material3.ListItem(
        headlineContent = { Text(tr("Speicher für Anhänge")) },
        supportingContent = {
            Column {
                Text(if (limit == null) tr("{used} belegt (kein Gesamtlimit)", "used" to formatBytes(u.usedBytes)) else tr("{used} von {limit} belegt", "used" to formatBytes(u.usedBytes), "limit" to formatBytes(limit)))
                if (limit != null) {
                    androidx.compose.material3.LinearProgressIndicator(
                        progress = { (u.usedBytes.toFloat() / limit).coerceIn(0f, 1f) },
                        modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
                        color = if (u.usedBytes >= limit * 0.9) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                    )
                }
                Text((if (u.count == 1) tr("1 Anhang") else tr("{n} Anhänge", "n" to u.count)) + " · " + tr("höchstens {size} pro Datei", "size" to formatBytes(u.maxFileBytes)))
            }
        },
    )
}

@Composable
private fun Hint(text: String) {
    Text(text, Modifier.padding(horizontal = 16.dp, vertical = 6.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun NavRow(title: String, subtitle: String, onClick: () -> Unit) {
    androidx.compose.material3.ListItem(
        headlineContent = { Text(title) },
        supportingContent = { Text(subtitle) },
        trailingContent = { androidx.compose.material3.Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null) },
        modifier = Modifier.clickable(onClick = onClick),
    )
}

/** "Alles löschen" (D-178): explains what goes, asks for the admin's password. */
@Composable
private fun WipeServerDialog(onDismiss: () -> Unit, onWipe: (String, () -> Unit) -> Unit) {
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(tr("Alles löschen?")) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(tr("Löscht alle Aufgaben, Projekte und Einkaufslisten auf dem Server, auch die der anderen, mit Kommentaren und Anhängen. Konten, Geräte, Labels und Einstellungen bleiben. Die Geräte räumen beim nächsten Abgleich auf."))
                Text(tr("Das lässt sich nicht rückgängig machen."), color = MaterialTheme.colorScheme.error)
                androidx.compose.material3.OutlinedTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = { Text(tr("Zur Bestätigung dein Passwort")) },
                    singleLine = true,
                    visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation(),
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Password),
                )
            }
        },
        confirmButton = {
            TextButton(enabled = password.isNotEmpty() && !busy, onClick = { busy = true; onWipe(password) { busy = false } }) {
                Text(tr("Endgültig löschen"), color = if (password.isNotEmpty() && !busy) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(tr("Abbrechen")) } },
    )
}
