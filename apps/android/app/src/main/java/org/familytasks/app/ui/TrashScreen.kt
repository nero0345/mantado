package org.familytasks.app.ui

// "Zuletzt gelöscht" (D-216): what the server can still bring back. Needs a connection.

import android.widget.Toast
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.ShoppingCart
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import java.time.Instant
import org.familytasks.app.core.TrashEntry
import org.familytasks.app.data.ApiException
import org.familytasks.wearlink.tr

private const val DAY_MS = 86_400_000L

private fun details(e: TrashEntry): String {
    val rest = runCatching { Instant.parse(e.expiresAt).toEpochMilli() - System.currentTimeMillis() }.getOrDefault(0L)
    val days = ((rest + DAY_MS - 1) / DAY_MS).coerceAtLeast(0)
    val with = when {
        e.count == 0 -> null
        e.entity == "topic" -> if (e.count == 1) tr("mit 1 Aufgabe") else tr("mit {n} Aufgaben", "n" to e.count)
        else -> if (e.count == 1) tr("mit 1 Unteraufgabe") else tr("mit {n} Unteraufgaben", "n" to e.count)
    }
    return listOfNotNull(
        e.context, with, tr("gelöscht {when}", "when" to formatTimestamp(e.deletedAt)),
        if (days == 1L) tr("noch 1 Tag") else tr("noch {n} Tage", "n" to days),
    ).joinToString(" · ")
}

@Composable
fun TrashScreen(vm: AppViewModel) {
    var entries by remember { mutableStateOf<List<TrashEntry>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val undoable by vm.app.pendingDeletes.hidden.collectAsState()

    suspend fun load() {
        runCatching { vm.app.api.trash() }
            .onSuccess { entries = it; error = null }
            .onFailure { error = if (it is ApiException) errorText(it) else tr("Server nicht erreichbar. „Zuletzt gelöscht“ braucht eine Verbindung.") }
    }
    // What was deleted here a moment ago should be in the list, as soon as "Rückgängig" has run out.
    LaunchedEffect(undoable) {
        vm.app.sync.syncNow()
        load()
    }
    val restore: (TrashEntry) -> Unit = { e ->
        busy = true
        vm.launch {
            val message = runCatching { vm.app.api.restoreFromTrash(e) }.fold(
                { vm.app.sync.syncNow(); tr("„{title}“ ist wieder da", "title" to e.title) },
                { if (it is ApiException && it.status == 404) tr("Das lässt sich nicht mehr zurückholen.") else errorText(it) },
            )
            Toast.makeText(vm.app, message, Toast.LENGTH_SHORT).show()
            load()
            busy = false
        }
    }

    val list = entries.orEmpty()
    LazyColumn(contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 48.dp)) {
        item { TopSpacer() }
        item { EmptyHint(tr("Gelöschte Aufgaben und eigene Projekte lassen sich von hier zurückholen, bis der Server sie endgültig entfernt.")) }
        when {
            error != null -> item { EmptyHint(error!!) }
            entries == null -> item { EmptyHint(tr("Lädt …")) }
            list.isEmpty() -> item { EmptyHint(tr("Hier liegt nichts.")) }
            else -> itemsIndexed(list, key = { _, e -> "${e.entity}:${e.id}" }) { i, e ->
                Column(Modifier.cardSlot(i, list.size)) {
                    if (i > 0) androidx.compose.material3.HorizontalDivider(Modifier.padding(start = 52.dp), color = MaterialTheme.colorScheme.outlineVariant)
                    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(if (e.entity == "task") Icons.Outlined.TaskAlt else if (e.shopping) Icons.Outlined.ShoppingCart else Icons.Outlined.Folder, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        Column(Modifier.weight(1f).padding(horizontal = 16.dp)) {
                            Text(e.title, style = MaterialTheme.typography.bodyLarge)
                            Text(details(e), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        val description = tr("„{title}“ zurückholen", "title" to e.title)
                        OutlinedButton(onClick = { restore(e) }, Modifier.semantics { contentDescription = description }, enabled = !busy) { Text(tr("Zurückholen")) }
                    }
                }
            }
        }
    }
}
