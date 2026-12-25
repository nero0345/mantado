package org.familytasks.app.ui

// Access keys for other programs (D-192) and the time of the last backup (D-191), as in the web client.

import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import org.familytasks.app.app
import org.familytasks.app.data.AccessKey
import org.familytasks.app.data.ApiException
import org.familytasks.app.data.BackupStatus
import org.familytasks.app.data.SessionState
import org.familytasks.app.data.formatBytes
import org.familytasks.wearlink.tr

private val AccessKeySaver = Saver<AccessKey?, String>({ it?.let { key -> Json.encodeToString(AccessKey.serializer(), key) } }, { Json.decodeFromString(AccessKey.serializer(), it) })

@Composable
fun AccessKeysScreen(session: SessionState) {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    var keys by remember { mutableStateOf<List<AccessKey>?>(null) }
    var failed by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var readOnly by remember { mutableStateOf(false) }
    // Shown only once: it has to survive turning the phone.
    var created by rememberSaveable(stateSaver = AccessKeySaver) { mutableStateOf<AccessKey?>(null) }
    var revoking by remember { mutableStateOf<AccessKey?>(null) }
    var busy by remember { mutableStateOf(false) }

    fun toast(text: String) = Toast.makeText(context, text, Toast.LENGTH_SHORT).show()
    suspend fun load() {
        runCatching { app.api.accessKeys() }.onSuccess { keys = it; failed = false }.onFailure { failed = true }
    }
    LaunchedEffect(Unit) { load() }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 48.dp)) {
        TopSpacer()
        CardGroup {
            Hint(tr("Mit einem Zugangsschlüssel kann ein anderes Programm in deinem Namen arbeiten, zum Beispiel Home Assistant: Aufgaben, Projekte und Labels lesen, anlegen, ändern und löschen. An dein Konto, deine Geräte und die Verwaltung kommt es damit nicht."))
            created?.let { key ->
                val token = key.token.orEmpty()
                Text(tr("Schlüssel für „{name}“", "name" to key.name), Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp), style = MaterialTheme.typography.titleMedium)
                SelectionContainer { Text(token, Modifier.padding(horizontal = 16.dp, vertical = 8.dp), fontFamily = FontFamily.Monospace) }
                Hint(tr("Nur jetzt sichtbar. Adresse der Schnittstelle: {url}", "url" to "${session.serverUrl}/api/v1"))
                OutlinedButton(onClick = { context.copySecret(token); toast(tr("Schlüssel kopiert")) }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Kopieren")) }
            }
            when {
                failed -> Hint(tr("Nur mit Verbindung zum Server sichtbar."))
                keys == null -> Hint(tr("Lädt …"))
            }
            keys?.forEach { k ->
                ListItem(
                    headlineContent = { Text(k.name) },
                    supportingContent = {
                        Text(
                            listOfNotNull(
                                tr("nur lesen").takeIf { k.readOnly },
                                k.lastUsedAt?.let { tr("zuletzt benutzt {when}", "when" to formatTimestamp(it)) } ?: tr("noch nicht benutzt"),
                            ).joinToString(" · "),
                        )
                    },
                    trailingContent = { OutlinedButton(onClick = { revoking = k }) { Text(tr("Widerrufen"), color = LocalExtraColors.current.danger) } },
                )
            }
        }
        if (keys != null) {
            SectionHeader(tr("Neuer Schlüssel"))
            CardGroup {
                OutlinedTextField(name, { name = it.take(80) }, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), label = { Text(tr("Wofür?")) }, singleLine = true)
                Row(Modifier.fillMaxWidth().clickable { readOnly = !readOnly }.padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(readOnly, { readOnly = it })
                    Text(tr("Nur lesen, reicht für eine Anzeige"))
                }
                OutlinedTextField(
                    password, { password = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                    label = { Text(tr("Zur Bestätigung dein Passwort")) }, singleLine = true, visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                )
                Button(
                    onClick = {
                        busy = true
                        scope.launch {
                            runCatching { app.api.createAccessKey(name.trim(), password, readOnly) }
                                .onSuccess { created = it; name = ""; password = ""; readOnly = false; load() }
                                .onFailure { toast(if (it is ApiException && it.status == 403) tr("Das Passwort stimmt nicht.") else errorText(it)) }
                            busy = false
                        }
                    },
                    Modifier.padding(16.dp), enabled = !busy && name.isNotBlank() && password.isNotEmpty(),
                ) { Text(tr("Schlüssel anlegen")) }
                Hint(tr("Wenn du dein Passwort änderst, werden alle Schlüssel ungültig, wie die Anmeldungen anderer Geräte."))
            }
        }
    }
    revoking?.let { k ->
        AlertDialog(
            onDismissRequest = { revoking = null },
            text = { Text(tr("Schlüssel „{name}“ widerrufen? Das Programm hat danach keinen Zugang mehr.", "name" to k.name)) },
            confirmButton = {
                TextButton(onClick = {
                    revoking = null
                    scope.launch {
                        runCatching { app.api.revokeDevice(k.id) }.onSuccess { if (created?.id == k.id) created = null }.onFailure { toast(errorText(it)) }
                        load()
                    }
                }) { Text(tr("Widerrufen")) }
            },
            dismissButton = { TextButton(onClick = { revoking = null }) { Text(tr("Abbrechen")) } },
        )
    }
}

/** When the server was last backed up (admins). */
@Composable
fun BackupStatusScreen() {
    val app = LocalContext.current.app
    var status by remember { mutableStateOf<BackupStatus?>(null) }
    var failed by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { runCatching { app.api.backupStatus() }.onSuccess { status = it }.onFailure { failed = true } }
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 48.dp)) {
        TopSpacer()
        CardGroup {
            val s = status
            val at = s?.lastAt
            when {
                failed -> Hint(tr("Nur mit Verbindung zum Server sichtbar."))
                s == null -> Hint(tr("Lädt …"))
                at == null -> {
                    Text(tr("Kein Backup bekannt."), Modifier.padding(horizontal = 16.dp, vertical = 6.dp))
                    Hint(tr("Mantado sieht nur Backups, die das mitgelieferte Skript backup.sh macht, und erst ab der Version des Skripts, die zu diesem Server gehört. Wie du es einrichtest, steht in der Anleitung „Server betreiben“."))
                }
                else -> {
                    Text(
                        listOfNotNull(tr("Letztes Backup: {when}", "when" to formatTimestamp(at)), s.sizeBytes?.let { formatBytes(it) }).joinToString(" · "),
                        Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                    )
                    if (s.overdue) Text(tr("Das ist länger her als erwartet. Sieh auf dem Server nach, ob backup.sh noch läuft."), Modifier.padding(horizontal = 16.dp, vertical = 6.dp), color = MaterialTheme.colorScheme.error)
                    if (s.scriptOutdated) Text(tr("Auf dem Server läuft eine ältere Version von backup.sh. Hole backup.sh und restore.sh neu, die Befehle stehen in der Anleitung „Server betreiben“. Nach dem nächsten Backup verschwindet dieser Hinweis."), Modifier.padding(horizontal = 16.dp, vertical = 6.dp))
                    Hint(
                        if (s.warnAfterDays > 0) tr("Ist das letzte Backup älter als {n} Tage, bekommen alle Admins eine Benachrichtigung (BACKUP_WARN_DAYS).", "n" to s.warnAfterDays)
                        else tr("Die Warnung vor ausbleibenden Backups ist ausgeschaltet (BACKUP_WARN_DAYS)."),
                    )
                }
            }
        }
    }
}
