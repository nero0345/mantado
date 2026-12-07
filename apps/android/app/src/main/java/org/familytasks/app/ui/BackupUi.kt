package org.familytasks.app.ui

// Backup of a local account (D-113): saving to a file the user picks (system file dialog) and
// starting again from such a file on the login screen.

import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.coroutines.launch
import org.familytasks.app.app
import org.familytasks.app.data.BackupException
import org.familytasks.wearlink.tr

@Composable
fun BackupSection() {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/zip")) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        busy = true
        scope.launch {
            val ok = runCatching {
                context.contentResolver.openOutputStream(uri)?.use { app.exportBackup(it) } ?: error("No stream")
            }.onFailure { android.util.Log.w("Mantado", "backup failed", it) }.isSuccess
            busy = false
            Toast.makeText(context, if (ok) tr("Sicherung gespeichert") else tr("Die Sicherung konnte nicht gespeichert werden."), Toast.LENGTH_LONG).show()
        }
    }
    SectionHeader(tr("Sicherung"))
    CardGroup {
        Text(
            tr("Speichert alle Aufgaben, Projekte, Einstellungen und Anhänge in einer Datei, z. B. in der Cloud oder auf einem Stick. Auf einem neuen Handy liest du sie bei der Anmeldung unter „Ohne Server nutzen“ wieder ein."),
            Modifier.padding(horizontal = 16.dp, vertical = 6.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        OutlinedButton(onClick = { save.launch("${tr("Mantado-Sicherung")}-${LocalDate.now()}.zip") }, Modifier.padding(horizontal = 16.dp), enabled = !busy) {
            Text(if (busy) tr("Wird gespeichert …") else tr("Sicherung erstellen"))
        }
    }
}

/** Login screen: a local account from a backup file. */
@Composable
fun RestoreButton() {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val open = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        busy = true
        error = null
        scope.launch {
            runCatching {
                context.contentResolver.openInputStream(uri)?.use { app.restoreBackup(it) } ?: error("No stream")
            }.onFailure {
                android.util.Log.w("Mantado", "restore failed", it)
                error = (it as? BackupException)?.message ?: tr("Die Sicherung konnte nicht gelesen werden.")
            }
            busy = false
        }
    }
    OutlinedButton(onClick = { open.launch(arrayOf("application/zip", "application/octet-stream")) }, Modifier.fillMaxWidth(), enabled = !busy) {
        Text(if (busy) tr("Wird eingelesen …") else tr("Sicherung einlesen"))
    }
    error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
}
