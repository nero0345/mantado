package org.familytasks.app.ui

// "Gibt es schon" (D-220): while a new task is typed, shows open tasks that mean the same. The first
// "Anlegen" stops there, because who types fast never sees the hint; a second one adds the task anyway.

import android.os.SystemClock
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.familytasks.app.core.Task
import org.familytasks.app.core.Topic
import org.familytasks.app.core.describeDue
import org.familytasks.app.core.openTitles
import org.familytasks.app.core.sameOpenTasks
import org.familytasks.wearlink.tr

/** A double tap is not a second decision. */
private const val TOO_SOON_MS = 400L
private const val SHOWN = 3

/** Remembers which title the user was already asked about. */
class SameTaskGuard(private val now: () -> Long = SystemClock::uptimeMillis) {
    private var askedFor by mutableStateOf<String?>(null)
    private var askedAt = 0L

    fun asked(title: String, same: List<Task>): Boolean = same.isNotEmpty() && askedFor == title

    /** Call before creating: true means stop, the hint is on the screen now. */
    fun stop(title: String, same: List<Task>): Boolean {
        if (same.isEmpty()) return false
        if (askedFor == title) return now() - askedAt < TOO_SOON_MS
        askedFor = title
        askedAt = now()
        return true
    }

    /** Call after creating, so that the same title is asked about again. */
    fun reset() { askedFor = null }
}

/** Finds the open tasks that mean the same as a title; the titles are taken apart once per change of the lists. */
@Composable
fun rememberSameTasks(tasks: List<Task>, topics: List<Topic>): (String) -> List<Task> {
    val find = remember(tasks, topics) {
        val open by lazy { openTitles(tasks, topics) }
        fun(title: String): List<Task> = if (title.isBlank()) emptyList() else sameOpenTasks(title, open)
    }
    return find
}

/** [userName] is null for tasks of my own. */
@Composable
fun SameTaskHint(same: List<Task>, asked: Boolean, topicName: (String) -> String?, userName: (String) -> String?, zone: String, onOpen: (Task) -> Unit) {
    if (same.isEmpty()) return
    Column(Modifier.fillMaxWidth().padding(top = 6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            if (asked) tr("Schon offen. Trotzdem anlegen? Dann noch einmal bestätigen.") else tr("Schon offen:"),
            Modifier.semantics { liveRegion = if (asked) LiveRegionMode.Assertive else LiveRegionMode.Polite },
            style = MaterialTheme.typography.bodyMedium, fontWeight = if (asked) FontWeight.SemiBold else null,
            color = if (asked) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
        )
        same.take(SHOWN).forEach { task ->
            val details = listOfNotNull(
                task.topicId?.let(topicName),
                describeDue(task.dueDate, task.dueTime, System.currentTimeMillis(), zone).ifEmpty { null },
                task.assigneeId?.let(userName),
            ).joinToString(" · ")
            Surface(
                onClick = { onOpen(task) }, Modifier.fillMaxWidth(), shape = RoundedCornerShape(10.dp), color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, if (asked) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant),
            ) {
                Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                    Text(task.title, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
                    if (details.isNotEmpty()) Text(details, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        if (same.size > SHOWN) Text(tr("+{n} weitere", "n" to same.size - SHOWN), style = MaterialTheme.typography.bodySmall)
    }
}
