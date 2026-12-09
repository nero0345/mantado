package org.familytasks.app.ui

// The bar for several selected tasks (D-163): done, date, project, delete, each with "Rückgängig".

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.familytasks.app.core.Task
import org.familytasks.app.core.TaskStatus
import org.familytasks.app.core.addDays
import org.familytasks.app.core.nextWeekStart
import org.familytasks.app.data.Fields
import org.familytasks.app.data.field
import org.familytasks.wearlink.tr

/** Only who has full access may move or delete; the assignee may tick off and change the date. */
fun mayMove(task: Task) = task.access == "full"

@Composable
fun BulkBar(
    tasks: List<Task>,
    data: AppData,
    onClose: () -> Unit,
    /** Applies the fields to the tasks; the message gets the number actually changed. */
    onUpdate: (List<Task>, (Task) -> Fields, (Int) -> String) -> Unit,
    onDelete: (List<Task>) -> Unit,
) {
    var menu by remember { mutableStateOf<String?>(null) }
    val allDone = tasks.all { it.isDone }
    val movable = tasks.filter(::mayMove)
    val theme = LocalColorTheme.current
    Surface(color = theme["text"], contentColor = theme["bg"], tonalElevation = 3.dp) {
        Row(Modifier.fillMaxWidth().navigationBarsPadding().padding(start = 16.dp, end = 4.dp, top = 4.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(tr("{n} ausgewählt", "n" to tasks.size), style = MaterialTheme.typography.titleSmall)
            Spacer(Modifier.weight(1f))
            IconButton(onClick = {
                val status = if (allDone) TaskStatus.OPEN else TaskStatus.DONE
                val at = org.familytasks.app.core.isoTimestamp(System.currentTimeMillis())
                onUpdate(tasks, { mapOf("status" to field(status), "done_at" to field(if (status == TaskStatus.DONE) at else null)) }) { n ->
                    if (status == TaskStatus.DONE) tr("{n} erledigt", "n" to n) else tr("{n} wieder offen", "n" to n)
                }
            }) { Icon(Icons.Outlined.Check, if (allDone) tr("Wieder öffnen") else tr("Erledigt")) }
            Box {
                IconButton(onClick = { menu = "date" }) { Icon(Icons.Outlined.CalendarToday, tr("Datum")) }
                DropdownMenu(menu == "date", { menu = null }) {
                    listOf<Pair<String?, String>>(
                        data.today to tr("Heute"), addDays(data.today, 1) to tr("Morgen"),
                        nextWeekStart(data.today) to tr("Nächste Woche"), null to tr("Ohne Datum"),
                    ).forEach { (date, label) ->
                        DropdownMenuItem(text = { Text(label) }, onClick = {
                            menu = null
                            onUpdate(tasks, { t ->
                                if (date == null) mapOf("due_date" to field(null as String?), "due_time" to field(null as String?))
                                else mapOf("due_date" to field(date), "due_time" to field(t.dueTime))
                            }) { n -> tr("Datum bei {n} geändert", "n" to n) }
                        })
                    }
                }
            }
            if (movable.isNotEmpty()) Box {
                IconButton(onClick = { menu = "topic" }) { Icon(Icons.Outlined.Folder, tr("Projekt")) }
                DropdownMenu(menu == "topic", { menu = null }) {
                    val choices = data.topics.filter { it.deletedAt == null }.sortedBy { it.sortKey }.map { it.id to it.name } + (null to tr("Ohne Projekt (Inbox)"))
                    choices.forEach { (id, name) ->
                        DropdownMenuItem(
                            text = { Text(name) },
                            leadingIcon = { if (id == null) Icon(Icons.Outlined.Inbox, null) else data.topicsById[id]?.let { TopicMark(it, 12) } },
                            onClick = {
                                menu = null
                                onUpdate(movable, { mapOf("topic_id" to field(id)) }) { n ->
                                    tr("{n} verschoben nach „{name}“", "n" to n, "name" to (if (id == null) tr("Inbox") else name))
                                }
                            },
                        )
                    }
                }
            }
            if (movable.isNotEmpty()) IconButton(onClick = { onDelete(movable) }) { Icon(Icons.Outlined.Delete, tr("Löschen")) }
            Spacer(Modifier.width(4.dp))
            IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, tr("Auswahl aufheben")) }
        }
    }
}
