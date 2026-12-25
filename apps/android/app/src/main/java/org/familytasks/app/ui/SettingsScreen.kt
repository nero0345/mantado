package org.familytasks.app.ui

// Settings ("Mehr"): an overview of rows like the web client (D-182, D-184); each opens a sub page
// (SettingsPages.kt, AccountScreens.kt). Inline stay only the update card, sync state, a short
// "about" with the versions of app and server, and logout.

import android.content.Intent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.launch
import org.familytasks.app.app
import org.familytasks.app.data.ApiException
import org.familytasks.app.data.InstallState
import org.familytasks.app.data.SessionState
import org.familytasks.app.sync.SyncStatus
import org.familytasks.wearlink.tr

@Composable
fun SettingsScreen(vm: AppViewModel, session: SessionState, open: (String) -> Unit) {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    val act = rememberSettingsActions()
    val status by vm.syncStatus.collectAsState()
    val pending by vm.pending.collectAsState()
    val me = session.me
    val local = session.isLocal
    val admin = !local && me.role == "admin"
    LaunchedEffect(Unit) { app.refreshAccount() }
    val reliability = rememberReliability(session)
    var wipeServer by remember { mutableStateOf(false) }

    val update by app.updates.available.collectAsState()
    fun toast(text: String) = act.toast(text)
    var serverVersion by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { if (!local) serverVersion = runCatching { app.api.serverVersion() }.getOrNull() }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 48.dp)) {
        TopSpacer()
        update?.let { UpdateCard(it, Modifier.padding(top = 8.dp)) }
        // The groups of the web client (D-182, D-184); Android adds reliability, the watch app and,
        // without a server, the backup.
        SectionHeader(if (local) tr("Profil") else tr("Konto"))
        CardGroup {
            NavRow(if (local) tr("Profil") else tr("Profil und Passwort"), if (local) me.displayName else tr("Foto, Name, neue Aufgaben, Passwort")) { open("settings/profile") }
            if (!local) NavRow(tr("Zweiter Faktor"), tr("Beim Anmelden zusätzlich ein Code vom Handy")) { open("settings/security") }
            if (!local) NavRow(tr("Geräte"), tr("Anmeldungen ansehen und sperren")) { open("settings/devices") }
            if (!local) NavRow(tr("Zugangsschlüssel"), tr("Für Home Assistant und andere Programme")) { open("settings/keys") }
            if (!local) NavRow(tr("Speicher für Anhänge"), tr("Speicherbelegung auf dem Server")) { open("settings/storage") }
        }
        SectionHeader(tr("Darstellung"))
        CardGroup {
            NavRow(tr("Sprache, Farbe und Manta"), tr("Gilt nur für dieses Gerät.")) { open("settings/appearance") }
        }
        SectionHeader(tr("Aufgaben"))
        CardGroup {
            NavRow(tr("Benachrichtigungen"), if (local) tr("Dieses Gerät: an oder aus, Ruhezeit") else tr("Dieses Gerät: an oder aus, Ruhezeit, Testnachricht")) { open("settings/notifications") }
            NavRow(tr("Erinnerungen"), tr("Standard-Erinnerungen und Morgen-Zusammenfassung")) { open("settings/reminders") }
            NavRow(tr("Labels"), if (local) tr("Eigene Labels für Aufgaben") else tr("Für alle Nutzer gemeinsam")) { open("settings/labels") }
        }
        if (admin) {
            SectionHeader(tr("Admin"))
            CardGroup {
                NavRow(tr("Nutzer verwalten"), tr("Konten anlegen, einladen, Rollen")) { open("settings/users") }
                NavRow(tr("Backup"), tr("Wann der Server zuletzt gesichert wurde")) { open("settings/backup") }
                NavRow(tr("Alles löschen"), tr("Aufgaben, Projekte und Listen aller Nutzer")) { wipeServer = true }
            }
        }
        // The app itself (D-184): what Android needs to be punctual, updates and the watch app.
        SectionHeader(tr("App"))
        CardGroup {
            val (summary, warn) = reliabilitySummary(reliability, local)
            NavRow(tr("Zuverlässigkeit"), summary, warn = warn) { open("settings/reliability") }
            val locked by app.lock.enabled.collectAsState()
            NavRow(tr("App-Sperre"), if (locked) tr("An, beim Öffnen entsperren") else tr("Aus")) { open("settings/lock") }
            if (!local) NavRow(
                tr("Aktualisierung"),
                update?.let { tr("Neue Version {version} verfügbar", "version" to it.versionName) } ?: tr("Installiert ist {version}", "version" to app.updates.installedName),
                warn = update != null,
            ) { open("settings/updates") }
            if (!local) NavRow(tr("Uhr-App"), tr("Für die erste Installation auf der Uhr herunterladen")) { open("settings/watch") }
        }
        if (local) {
            SectionHeader(tr("Ohne Server"))
            CardGroup {
                Hint(tr("Mantado läuft nur auf diesem Handy und der Uhr. Es wird nichts abgeglichen, Anhänge bleiben auf dem Handy."))
                NavRow(tr("Mit Server verbinden"), tr("Deine Aufgaben, Projekte und Anhänge werden dabei in das Konto auf dem Server übertragen.")) { open("settings/connect") }
                NavRow(tr("Sicherung und Daten"), tr("Sicherung erstellen, lokale Daten löschen")) { open("settings/data") }
            }
        } else {
            SectionHeader(tr("Abgleich"))
            CardGroup {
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
        }
        SectionHeader(tr("Hilfe"))
        CardGroup {
            NavRow(tr("Hilfe"), tr("Kurz erklärt, wie Mantado funktioniert, und was hilft, wenn etwas nicht klappt.")) { open("settings/help") }
            NavRow(tr("Einführung ansehen"), tr("Die ersten Schritte noch einmal durchblättern")) { open("intro") }
        }
        SectionHeader(tr("Über Mantado"))
        CardGroup {
            Hint(tr("Mantado ist eine Aufgaben-App für dich allein oder gemeinsam mit anderen. Sie läuft auf deinem eigenen Server und ist freie Software unter der AGPL."))
            Hint(tr("Android-App {version}", "version" to app.updates.installedName))
            serverVersion?.let { Hint(tr("Server {version}", "version" to it)) }
        }
        if (!local) {
            CardGroup(Modifier.padding(top = 16.dp)) {
                Hint(tr("Angemeldet als {name} ({username}) bei {server}", "name" to me.displayName, "username" to me.username, "server" to session.serverUrl))
                OutlinedButton(onClick = { scope.launch { app.logout() } }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Abmelden")) }
                Hint(tr("Beim Abmelden werden alle Daten auf diesem Gerät gelöscht. Nicht übertragene Änderungen gehen verloren."))
            }
        }
    }

    if (wipeServer) WipeServerDialog(onDismiss = { wipeServer = false }) { password, done ->
        scope.launch {
            runCatching { app.api.wipe(password) }
                .onSuccess {
                    wipeServer = false
                    toast(tr("Gelöscht: {tasks} Aufgaben, {topics} Projekte und Listen.", "tasks" to it.tasks.toString(), "topics" to it.topics.toString()))
                    vm.syncNow()
                }
                .onFailure { if (it is ApiException && it.status == 403) toast(tr("Das Passwort stimmt nicht.")) else act.failed(it) }
            done()
        }
    }
}

@Composable
internal fun Hint(text: String) {
    Text(text, Modifier.padding(horizontal = 16.dp, vertical = 6.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun NavRow(title: String, subtitle: String, warn: Boolean = false, onClick: () -> Unit) {
    androidx.compose.material3.ListItem(
        headlineContent = { Text(title) },
        supportingContent = { Text(subtitle, color = if (warn) MaterialTheme.colorScheme.error else androidx.compose.ui.graphics.Color.Unspecified) },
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
