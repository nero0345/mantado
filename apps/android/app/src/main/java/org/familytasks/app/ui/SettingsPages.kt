package org.familytasks.app.ui

// Sub pages of the settings (D-184), opened from the overview in SettingsScreen like the web
// client's /settings/<section>: appearance, notifications of this device, reminder defaults with
// the morning summary, reliability on Android, updates, attachment storage, the watch app, and
// without a server the backup.

import android.Manifest
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.FilterChip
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
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.familytasks.app.app
import org.familytasks.app.core.AttachmentUsage
import org.familytasks.app.core.SUMMARY_UNKNOWN
import org.familytasks.app.core.WEEKDAY_SHORT
import org.familytasks.app.data.ApiException
import org.familytasks.app.data.InstallState
import org.familytasks.app.data.LocalNetwork
import org.familytasks.app.data.SessionState
import org.familytasks.app.data.formatBytes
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

/** Saving a setting of this device or of me, with a toast when it fails. */
internal class SettingsActions(private val context: Context, private val scope: CoroutineScope) {
    private val app = context.app
    fun toast(text: String) = Toast.makeText(context, text, Toast.LENGTH_SHORT).show()
    fun failed(e: Throwable) = toast(if (e is ApiException) e.message ?: tr("Fehler") else tr("Das hat nicht geklappt. Bist du online?"))
    fun patchDevice(vararg pairs: Pair<String, JsonElement>) = scope.launch {
        runCatching { app.updateDevice(JsonObject(pairs.toMap())) }.onSuccess { app.reminders.replan() }.onFailure(::failed)
    }
    fun patchMe(vararg pairs: Pair<String, JsonElement>) = scope.launch {
        runCatching { app.updateMe(JsonObject(pairs.toMap())) }.onSuccess { app.reminders.replan(); toast(tr("Gespeichert")) }.onFailure(::failed)
    }
}

@Composable
internal fun rememberSettingsActions(): SettingsActions {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    return remember(context, scope) { SettingsActions(context, scope) }
}

/** The scrolling frame of a sub page. */
@Composable
private fun SubPage(content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 48.dp)) {
        TopSpacer()
        content()
    }
}

/** What Android still needs for punctual reminders and sync; shown on the overview row (D-184). */
internal data class Reliability(val localNeeded: Boolean, val exact: Boolean, val unrestricted: Boolean)

@Composable
internal fun rememberReliability(session: SessionState): Reliability {
    val context = LocalContext.current
    val app = context.app
    val power = context.getSystemService(PowerManager::class.java)
    fun read() = Reliability(
        localNeeded = LocalNetwork.needed(context, session.serverUrl),
        exact = app.reminders.canScheduleExact(),
        unrestricted = power.isIgnoringBatteryOptimizations(context.packageName),
    )
    var state by remember { mutableStateOf(read()) }
    LifecycleResumeEffect(Unit) {
        state = read()
        onPauseOrDispose { }
    }
    return state
}

/** Subtitle of the overview row: the first thing missing, or that all is set. */
internal fun reliabilitySummary(r: Reliability, local: Boolean): Pair<String, Boolean> = when {
    r.localNeeded -> tr("Zugriff aufs Heimnetz fehlt") to true
    !r.exact && Build.VERSION.SDK_INT >= 31 -> tr("Exakte Wecker sind nicht erlaubt") to true
    !local && !r.unrestricted -> tr("Akku-Optimierung ist an") to true
    else -> tr("Exakte Wecker und Akku-Optimierung") to false
}

@Composable
fun AppearanceScreen() {
    val context = LocalContext.current
    val app = context.app
    SubPage {
        CardGroup(Modifier.padding(top = 8.dp)) {
            // Both words, so the choice can be found whatever language is showing (D-115).
            // Language first, like in the web client (D-183).
            ChoiceRow("Sprache · Language", LangChoice.entries.map { it to it.label }, app.appearance.language) {
                if (it != app.appearance.language) {
                    app.setLanguage(it)
                    (context as? android.app.Activity)?.recreate()
                }
            }
            Text(tr("Farbschema"), Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 8.dp), style = MaterialTheme.typography.titleSmall)
            ThemePicker(Modifier.padding(horizontal = 16.dp))
            Text(tr("Manta"), Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 8.dp), style = MaterialTheme.typography.titleSmall)
            MantaPicker(Modifier.padding(horizontal = 16.dp))
            Hint(tr("Der Manta zeigt sich ab und zu von selbst. Wo sonst noch, findest du selbst heraus."))
            Hint(tr("Gilt nur für dieses Gerät."))
        }
    }
}

@Composable
fun NotificationsScreen(session: SessionState) {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    val act = rememberSettingsActions()
    val device = session.device
    val local = session.isLocal
    var permitted by remember { mutableStateOf(app.notifications.enabled()) }
    LifecycleResumeEffect(Unit) {
        permitted = app.notifications.enabled()
        onPauseOrDispose { }
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { permitted = app.notifications.enabled() }
    var pick by remember { mutableIntStateOf(0) } // 1 = start, 2 = end

    SubPage {
        SectionHeader(tr("Dieses Gerät"), help = Help.QUIET_HOURS)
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
                Switch(device.notificationsEnabled, { act.patchDevice("notifications_enabled" to JsonPrimitive(it)) })
            }
            if (device.notificationsEnabled) {
                ValueRow(tr("Ruhezeit von"), device.quietStart ?: tr("Keine"), onClick = { pick = 1 })
                if (device.quietStart != null) {
                    ValueRow(tr("bis"), device.quietEnd ?: "–", onClick = { pick = 2 }) {
                        TextButton(onClick = { act.patchDevice("quiet_start" to JsonNull, "quiet_end" to JsonNull) }) { Text(tr("Keine Ruhezeit")) }
                    }
                }
                Text(tr("An diesen Tagen"), Modifier.padding(start = 16.dp, top = 8.dp), style = MaterialTheme.typography.labelSmall)
                FlowRow(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    WEEKDAY_SHORT.forEachIndexed { i, label ->
                        val day = i + 1
                        val on = day in device.notifyDays
                        FilterChip(on, enabled = !(on && device.notifyDays.size == 1), onClick = {
                            val days = if (on) device.notifyDays - day else device.notifyDays + day
                            act.patchDevice("notify_days" to JsonArray(days.sorted().map(::JsonPrimitive)))
                        }, label = { Text(tr(label)) })
                    }
                }
                Hint(tr("In der Ruhezeit und an abgewählten Tagen bleibt dieses Gerät still."))
                if (!local) OutlinedButton(onClick = {
                    scope.launch {
                        runCatching { app.api.testPush(device.id); app.sync.syncNow() }.onSuccess { act.toast(tr("Testnachricht angefordert")) }.onFailure(act::failed)
                    }
                }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Testnachricht senden")) }
                if (!local) Hint(tr("Meldungen über Änderungen anderer holt Mantado ab: sofort, wenn die App offen ist, sonst etwa alle 15 Minuten."))
            }
        }
    }

    when (pick) {
        1 -> TimePickDialog(device.quietStart ?: "22:00", { pick = 0 }) { t ->
            pick = 0
            if (t != null) act.patchDevice("quiet_start" to JsonPrimitive(t), "quiet_end" to JsonPrimitive(device.quietEnd ?: "07:00"))
        }
        2 -> TimePickDialog(device.quietEnd ?: "07:00", { pick = 0 }) { t ->
            pick = 0
            if (t != null) act.patchDevice("quiet_end" to JsonPrimitive(t))
        }
    }
}

@Composable
fun RemindersScreen(session: SessionState) {
    val act = rememberSettingsActions()
    val me = session.me
    val local = session.isLocal
    var pick by remember { mutableIntStateOf(0) } // 1 = all-day time, 2 = morning summary

    SubPage {
        SectionHeader(tr("Standard-Erinnerungen"))
        CardGroup {
            Hint(tr("Meine Standard-Erinnerungen. Gelten für Aufgaben, die du selbst erledigst; in jeder Aufgabe kannst du sie überschreiben."))
            ChoiceRow(tr("Aufgaben mit Uhrzeit"), LEADS.map { it to leadLabel(it) }, me.defaultReminderMin) {
                act.patchMe("default_reminder_min" to (it?.let(::JsonPrimitive) ?: JsonNull))
            }
            val allDayOff = me.alldayReminderTime == null
            ChoiceRow(tr("Ganztägige Aufgaben"), listOf<Int?>(null).map { it to tr("Keine Erinnerung") } + ALLDAY_DAYS.map { (d, l) -> d to l },
                if (allDayOff) null else me.alldayReminderDaysBefore) { days ->
                if (days == null) act.patchMe("allday_reminder_time" to JsonNull)
                else act.patchMe("allday_reminder_days_before" to JsonPrimitive(days), "allday_reminder_time" to JsonPrimitive(me.alldayReminderTime ?: "12:00"))
            }
            if (!allDayOff) ValueRow(tr("um"), tr("{time} Uhr", "time" to me.alldayReminderTime), onClick = { pick = 1 })
        }
        // The morning summary (D-164); a server from before it does not know the setting.
        if (local || me.dailySummaryTime != SUMMARY_UNKNOWN) {
            val summary = me.dailySummaryTime?.takeIf { it != SUMMARY_UNKNOWN }
            SectionHeader(tr("Morgen-Zusammenfassung"))
            CardGroup {
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(tr("Jeden Tag eine Übersicht, was heute ansteht"), Modifier.weight(1f))
                    Switch(summary != null, { act.patchMe("daily_summary_time" to if (it) JsonPrimitive("07:30") else JsonNull) })
                }
                if (summary != null) ValueRow(tr("um"), tr("{time} Uhr", "time" to summary), onClick = { pick = 2 })
                Hint(tr("Nur an Tagen, an denen etwas fällig oder überfällig ist. In der Ruhezeit eines Geräts kommt sie dort nicht."))
            }
        }
    }

    when (pick) {
        1 -> TimePickDialog(me.alldayReminderTime ?: "12:00", { pick = 0 }) { t ->
            pick = 0
            if (t != null) act.patchMe("allday_reminder_time" to JsonPrimitive(t))
        }
        2 -> TimePickDialog(me.dailySummaryTime?.takeIf { it != SUMMARY_UNKNOWN } ?: "07:30", { pick = 0 }) { t ->
            pick = 0
            if (t != null) act.patchMe("daily_summary_time" to JsonPrimitive(t))
        }
    }
}

@Composable
fun ReliabilityScreen(session: SessionState, vm: AppViewModel) {
    val context = LocalContext.current
    val local = session.isLocal
    val r = rememberReliability(session)
    val localPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        if (!LocalNetwork.needed(context, session.serverUrl)) vm.syncNow()
    }
    SubPage {
        SectionHeader(tr("Pünktliche Erinnerungen"), help = Help.BATTERY)
        CardGroup {
            if (r.localNeeded) {
                Hint(tr("Der Server liegt im Heimnetz. Ohne die Berechtigung für Geräte im lokalen Netzwerk kann Mantado ihn nicht erreichen."))
                Button(onClick = { localPermission.launch(LocalNetwork.PERMISSION) }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Zugriff aufs Heimnetz erlauben")) }
            }
            if (!r.exact && Build.VERSION.SDK_INT >= 31) {
                Hint(tr("Erinnerungen können sich um einige Minuten verspäten, weil exakte Wecker nicht erlaubt sind."))
                OutlinedButton(onClick = {
                    context.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}")))
                }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Exakte Wecker erlauben")) }
            } else {
                Hint(tr("Erinnerungen werden als exakte Wecker gestellt."))
            }
            // Without a server there is no background sync the battery saver could delay.
            if (!local && !r.unrestricted) {
                Hint(tr("Der Energiesparmodus kann den Abgleich im Hintergrund verzögern. Für pünktliche Meldungen Mantado davon ausnehmen."))
                @Suppress("BatteryLife")
                OutlinedButton(onClick = {
                    context.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}")))
                }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Akku-Optimierung ausschalten")) }
            } else if (!local) {
                Hint(tr("Mantado ist von der Akku-Optimierung ausgenommen."))
            }
        }
    }
}

/** Attachment storage on the server, for everyone together; the limits are set there (D-079). */
@Composable
fun StorageScreen() {
    val app = LocalContext.current.app
    var usage by remember { mutableStateOf<AttachmentUsage?>(null) }
    var failed by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { runCatching { app.api.attachmentUsage() }.onSuccess { usage = it }.onFailure { failed = true } }
    SubPage {
        CardGroup(Modifier.padding(top = 8.dp)) {
            val u = usage
            when {
                u != null -> {
                    val limit = u.limitBytes
                    Text(
                        if (limit == null) tr("{used} belegt (kein Gesamtlimit)", "used" to formatBytes(u.usedBytes))
                        else tr("{used} von {limit} belegt", "used" to formatBytes(u.usedBytes), "limit" to formatBytes(limit)),
                        Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                    if (limit != null) {
                        androidx.compose.material3.LinearProgressIndicator(
                            progress = { (u.usedBytes.toFloat() / limit).coerceIn(0f, 1f) },
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
                            color = if (u.usedBytes >= limit * 0.9) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                        )
                    }
                    Hint((if (u.count == 1) tr("1 Anhang") else tr("{n} Anhänge", "n" to u.count)) + " · " + tr("höchstens {size} pro Datei", "size" to formatBytes(u.maxFileBytes)))
                    Hint(tr("Die Anhänge aller Nutzer auf diesem Server zusammen."))
                }
                failed -> Hint(tr("Die Belegung gibt es nur mit Verbindung zum Server."))
                else -> Hint(tr("Wird geladen …"))
            }
        }
    }
}

/** The first installation on a watch (D-144); later the phone hands updates over itself. */
@Composable
fun WatchAppScreen() {
    val app = LocalContext.current.app
    val scope = rememberCoroutineScope()
    val act = rememberSettingsActions()
    var saving by remember { mutableStateOf(false) }
    SubPage {
        CardGroup(Modifier.padding(top = 8.dp)) {
            Hint(tr("Beim ersten Mal kommt die Uhr-App mit adb oder einer Installer-App auf die Uhr. Danach bringt die Handy-App neue Versionen selbst hinüber."))
            OutlinedButton(
                enabled = !saving,
                onClick = {
                    saving = true
                    scope.launch {
                        val (result, release) = app.watchUpdates.saveToDownloads()
                        saving = false
                        when (result) {
                            org.familytasks.app.wear.WatchUpdates.Saved.OK ->
                                act.toast(tr("Uhr-App {version} liegt jetzt unter „Downloads“.", "version" to (release?.versionName ?: "")))
                            org.familytasks.app.wear.WatchUpdates.Saved.NONE -> act.toast(tr("Der Server bietet keine Uhr-App an."))
                            org.familytasks.app.wear.WatchUpdates.Saved.FAILED -> act.toast(tr("Das hat nicht geklappt. Bist du online?"))
                        }
                    }
                },
                modifier = Modifier.padding(horizontal = 16.dp),
            ) { Text(if (saving) tr("Wird heruntergeladen …") else tr("Uhr-App herunterladen")) }
        }
    }
}

/** Without a server: backup and deleting the local data. */
@Composable
fun LocalDataScreen() {
    val app = LocalContext.current.app
    val scope = rememberCoroutineScope()
    var confirmWipe by remember { mutableStateOf(false) }
    SubPage {
        BackupSection()
        SectionHeader(tr("Daten"))
        CardGroup {
            OutlinedButton(onClick = { confirmWipe = true }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Lokale Daten löschen")) }
            Hint(tr("Löscht alle Aufgaben und Anhänge auf diesem Handy. Danach kannst du neu beginnen oder dich anmelden."))
        }
    }
    if (confirmWipe) androidx.compose.material3.AlertDialog(
        onDismissRequest = { confirmWipe = false },
        title = { Text(tr("Lokale Daten löschen?")) },
        text = { Text(tr("Alle Aufgaben, Projekte und Anhänge auf diesem Handy werden gelöscht. Das lässt sich nicht rückgängig machen. Wer sie behalten will, erstellt vorher eine Sicherung.")) },
        confirmButton = { TextButton(onClick = { confirmWipe = false; scope.launch { app.logout() } }) { Text(tr("Löschen"), color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton(onClick = { confirmWipe = false }) { Text(tr("Abbrechen")) } },
    )
}

/** A newer version on the server, downloaded and installed inside the app (D-156). */
@Composable
internal fun UpdateCard(release: org.familytasks.app.core.AppRelease, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val app = context.app
    val act = rememberSettingsActions()
    fun download(release: org.familytasks.app.core.AppRelease) {
        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(app.updates.downloadUrl(release)))) }
            .onFailure { act.toast(tr("Kein Browser gefunden.")) }
    }
    // Updates install inside the app (D-156); the first time Android needs "Install unknown apps".
    val install by app.updates.install.collectAsState()
    var awaitingPermission by remember { mutableStateOf<org.familytasks.app.core.AppRelease?>(null) }
    fun installUpdate(release: org.familytasks.app.core.AppRelease) {
        if (!app.updates.canInstall()) {
            awaitingPermission = release
            act.toast(tr("Erlaube Mantado, Apps zu installieren, und komm dann zurück."))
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

        CardGroup(modifier) {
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

/** "Aktualisierung" (D-184): the installed version, a manual check and a waiting update. */
@Composable
fun UpdatesScreen() {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    val act = rememberSettingsActions()
    val update by app.updates.available.collectAsState()
    var checking by remember { mutableStateOf(false) }
    SubPage {
        update?.let { UpdateCard(it, Modifier.padding(top = 8.dp)) }
        SectionHeader(tr("Diese App"))
        CardGroup {
            Hint(tr("Installiert ist {version}", "version" to app.updates.installedName))
            Hint(tr("Mantado sieht von selbst nach, ob der Server eine neuere Version hat, und meldet sich dann hier und mit einem Punkt an „Mehr“."))
            OutlinedButton(
                enabled = !checking,
                onClick = {
                    checking = true
                    scope.launch {
                        val result = app.updates.check(force = true)
                        checking = false
                        when (result) {
                            org.familytasks.app.data.AppUpdates.Result.CURRENT -> act.toast(tr("Du hast die neueste Version."))
                            org.familytasks.app.data.AppUpdates.Result.NONE -> act.toast(tr("Der Server bietet keine App zum Herunterladen an."))
                            org.familytasks.app.data.AppUpdates.Result.FAILED -> act.toast(tr("Das hat nicht geklappt. Bist du online?"))
                            org.familytasks.app.data.AppUpdates.Result.NEWER -> Unit
                        }
                    }
                },
                modifier = Modifier.padding(horizontal = 16.dp),
            ) { Text(tr("Nach Updates suchen")) }
        }
    }
}
