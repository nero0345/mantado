package org.familytasks.app.ui

// "Verlauf" in the task detail (D-165): who changed what, for tasks other people work on too.
// Kept on the server only; fetched when unfolded, again when the task changes.

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.History
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.familytasks.app.core.Task
import org.familytasks.app.data.HistoryEntry
import org.familytasks.wearlink.tr

/** Only where others work on the task too: a shared project, or given by or to someone else. */
fun hasHistory(task: Task, data: AppData, me: String): Boolean {
    val topic = task.topicId?.let { data.topicsById[it] }
    return (task.topicId != null && (topic == null || topic.shared)) || task.creatorId != me || (task.assigneeId != null && task.assigneeId != me)
}

@Composable
fun HistorySection(vm: AppViewModel, task: Task) {
    var open by rememberSaveable(task.id) { mutableStateOf(false) }
    var entries by remember(task.id) { mutableStateOf<List<HistoryEntry>?>(null) }
    var failed by remember(task.id) { mutableStateOf(false) }
    LaunchedEffect(open, task.id, task.seq) {
        if (!open) return@LaunchedEffect
        runCatching { vm.app.api.taskHistory(task.id).entries }
            .onSuccess { entries = it; failed = false }
            .onFailure { failed = true }
    }
    Row(
        Modifier.fillMaxWidth().clickable { open = !open }.padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Outlined.History, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(tr("Verlauf"), Modifier.padding(start = 8.dp).weight(1f), style = MaterialTheme.typography.titleMedium)
        Icon(if (open) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, null)
    }
    if (!open) return
    Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 8.dp)) {
        val list = entries
        when {
            failed -> Text(tr("Den Verlauf gibt es nur mit Verbindung zum Server."), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            list == null -> {}
            list.isEmpty() -> Text(tr("Noch keine Änderungen."), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            else -> list.forEach { e ->
                Column(Modifier.padding(vertical = 4.dp)) {
                    Text(e.text, style = MaterialTheme.typography.bodyMedium)
                    Text(formatTimestamp(e.at), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}
