package org.familytasks.app.ui

// Task detail: all fields, subtasks, my reminder, attachments, postpone, delete.
// An assignee without access to the topic may only change status, date and time (concept: Rechte).

import android.widget.Toast
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.background
import androidx.compose.runtime.collectAsState
import org.familytasks.app.core.Topic
import org.familytasks.app.core.Shopping
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.familytasks.app.core.DraftText
import org.familytasks.app.core.Me
import org.familytasks.app.core.REPEAT_OPTIONS
import org.familytasks.app.core.ReminderItem
import org.familytasks.app.core.Task
import org.familytasks.app.core.TaskStatus
import org.familytasks.app.core.PostponeTarget
import org.familytasks.app.core.describeDay
import org.familytasks.app.core.skipDate
import org.familytasks.app.core.describeDue
import org.familytasks.app.core.epochToZoned
import org.familytasks.app.core.isDelegatedByMe
import org.familytasks.app.core.isRelevantForMe
import org.familytasks.app.core.reminderPrefsOf
import org.familytasks.app.core.remindersForTask
import org.familytasks.app.core.subtasksOf
import org.familytasks.app.data.Fields
import org.familytasks.app.data.field
import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.tr

private val DURATIONS = listOf<Int?>(null, 15, 30, 45, 60, 90, 120, 180)

@Composable
fun TaskDetailScreen(vm: AppViewModel, data: AppData, me: Me, task: Task, onDuplicated: (String) -> Unit, onSaveTemplate: () -> Unit, onDeleted: () -> Unit) {
    val full = task.access == "full"
    val update: (Fields) -> Unit = { fields -> vm.launch { vm.repo.updateTask(task.id, fields) } }
    // Typed text is also saved while the screen goes away, so not in the scope of the screen.
    val updateText: (Fields) -> Unit = { fields -> vm.app.scope.launch { vm.repo.updateTask(task.id, fields) } }
    var pickDate by remember { mutableStateOf(false) }
    var pickTime by remember { mutableStateOf(false) }

    // The project's colour along the top and its symbol and name above the title (D-166).
    val topic = task.topicId?.let { data.topicsById[it] }
    Column(Modifier.fillMaxWidth().imePadding().verticalScroll(rememberScrollState()).padding(bottom = 48.dp)) {
        TopSpacer()
        if (topic != null && task.parentId == null) {
            Box(Modifier.fillMaxWidth().height(4.dp).background(topicColor(topic) ?: MaterialTheme.colorScheme.outlineVariant))
            Row(
                Modifier.padding(start = 16.dp, top = 12.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceVariant).padding(horizontal = 10.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TopicMark(topic, 8)
                Text(topic.name, Modifier.padding(start = 6.dp), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
            }
        }
        DebouncedField(task.title, tr("Titel"), enabled = full, singleLine = false) { if (it.isNotBlank()) updateText(mapOf("title" to field(it.trim()))) }

        Segmented(
            listOf(TaskStatus.OPEN to tr("Offen"), TaskStatus.IN_PROGRESS to tr("In Arbeit"), TaskStatus.DONE to tr("Erledigt")),
            task.status,
            { vm.launch { vm.repo.setStatus(task, it) } },
            Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
        )

        ValueRow(tr("Datum"), task.dueDate?.let { describeDay(it, data.today) } ?: tr("Kein Datum"), icon = Icons.Outlined.CalendarToday, onClick = { pickDate = true }) {
            if (!task.isDone && task.dueDate != null && task.parentId == null) {
                PostponeButton(task, data.today, { target -> vm.postpone(task, target) }, asText = true)
            }
        }
        if (task.dueDate != null) {
            ValueRow(tr("Uhrzeit"), task.dueTime ?: tr("Ganztägig"), icon = Icons.Outlined.Schedule, onClick = { pickTime = true })
        }
        if (task.dueTime != null) {
            ChoiceRow(tr("Dauer"), DURATIONS.map { it to (it?.let(::durationText) ?: tr("Keine Angabe")) }, task.durationMin, full) {
                update(mapOf("duration_min" to field(it)))
            }
        }
        if (task.parentId == null && (full || task.recurrence != null)) {
            RecurrenceEditor(task, data, me.id, full, update)
            if (!task.isDone && skipDate(task, data.today) != null) {
                TextButton(onClick = { vm.postpone(task, PostponeTarget.Skip) }, Modifier.padding(horizontal = 8.dp)) { Text(tr("Termin überspringen")) }
            }
        }
        if (task.postponeCount > 0) {
            Text(tr("bisher {n}-mal verschoben", "n" to task.postponeCount), Modifier.padding(horizontal = 16.dp), style = MaterialTheme.typography.bodyMedium,
                color = if (task.postponeCount >= 3) LocalExtraColors.current.warning else MaterialTheme.colorScheme.onSurfaceVariant)
        }

        if (task.parentId == null) {
            ChoiceRow(tr("Priorität"), listOf(0 to tr("Keine"), 1 to tr("Niedrig"), 2 to tr("Mittel"), 3 to tr("Hoch")), task.priority, full) { update(mapOf("priority" to field(it))) }
            val topics = listOf<String?>(null) + data.topics.filter { it.deletedAt == null && (!it.archived || it.id == task.topicId) }.sortedBy { it.sortKey }.map { it.id }
            ChoiceRow(tr("Projekt"), topics.map { it to (it?.let { id -> data.topicsById[id]?.name } ?: tr("Inbox")) }, task.topicId, full) {
                update(mapOf("topic_id" to field(it)))
            }
            val people = listOf<String?>(null) + data.users.filter { !it.disabled || it.id == task.assigneeId }.sortedBy { it.displayName }.map { it.id }
            val shoppingTopic = task.topicId?.let { data.topicsById[it] }?.takeIf { it.shopping && it.shoppingSorted }
            if (shoppingTopic != null) SectionChoice(vm, shoppingTopic, task.title, full)
            ChoiceRow(tr("Zuständig"), people.map { it to (it?.let { id -> if (id == me.id) tr("Ich") else data.userName(id) } ?: tr("Niemand")) }, task.assigneeId, full, help = Help.DELEGATE) {
                update(mapOf("assignee_id" to field(it)))
            }
            if (data.labels.isNotEmpty()) {
                Text(tr("Labels"), Modifier.padding(start = 16.dp, top = 8.dp), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                FlowRow(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    data.labels.sortedBy { it.name.lowercase() }.forEach { label ->
                        val on = label.id in task.labelIds
                        FilterChip(on, enabled = full, onClick = {
                            update(mapOf("label_ids" to field(if (on) task.labelIds - label.id else task.labelIds + label.id)))
                        }, label = { Text(label.name) })
                    }
                }
            }
        }
        DebouncedField(task.location ?: "", tr("Ort"), enabled = full) { updateText(mapOf("location" to field(it.trim().ifEmpty { null }))) }
        task.location?.let { PlaceLink(it) }
        DebouncedField(task.description ?: "", tr("Notiz"), enabled = full, singleLine = false) { updateText(mapOf("description" to field(it.trim().ifEmpty { null }))) }
        task.description?.let { NoteLinks(it) }

        if (task.parentId == null) {
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            Subtasks(vm, data, task, full)
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            ReminderEditor(vm, data, me, task)
        }

        HorizontalDivider(Modifier.padding(vertical = 8.dp))
        AttachmentsSection(vm, data, me.id, task, full)

        HorizontalDivider(Modifier.padding(vertical = 8.dp))
        CommentsSection(vm, data, me.id, task)

        if (vm.app.session.current?.isLocal == false && hasHistory(task, data, me.id)) {
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            HistorySection(vm, task)
        }

        HorizontalDivider(Modifier.padding(vertical = 8.dp))
        val createdBy = if (task.creatorId == me.id) tr("Von dir angelegt") else tr("Angelegt von {name}", "name" to data.userName(task.creatorId))
        Text(createdBy, Modifier.padding(horizontal = 16.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        var duplicating by remember(task.id) { mutableStateOf(false) }
        if (full && task.parentId == null) TextButton(enabled = !duplicating, onClick = {
            duplicating = true
            vm.launch {
                val copy = vm.repo.duplicateTask(task)
                Toast.makeText(vm.app, tr("Kopie angelegt. Du siehst jetzt die Kopie."), Toast.LENGTH_SHORT).show()
                onDuplicated(copy.id)
            }
        }, modifier = Modifier.padding(horizontal = 8.dp)) { Text(tr("Aufgabe duplizieren")) }
        if (task.parentId == null) TextButton(onClick = onSaveTemplate, Modifier.padding(horizontal = 8.dp)) { Text(tr("Als Vorlage speichern")) }
        // No question: the snackbar offers "Rückgängig" (D-154).
        if (full) TextButton(onClick = {
            vm.app.pendingDeletes.delete(listOf(task.id), tr("„{title}“ gelöscht", "title" to task.title))
            onDeleted()
        }, Modifier.padding(horizontal = 8.dp)) { Text(tr("Aufgabe löschen"), color = MaterialTheme.colorScheme.error) }
    }

    if (pickDate) DatePickDialog(task.dueDate, { pickDate = false }, allowClear = true) { date ->
        pickDate = false
        update(if (date == null) mapOf("due_date" to field(null as String?), "due_time" to field(null as String?)) else mapOf("due_date" to field(date)))
    }
    if (pickTime) TimePickDialog(task.dueTime, { pickTime = false }, allowClear = true) { time ->
        pickTime = false
        update(mapOf("due_time" to field(time)))
    }
}

/** Text field that saves 700 ms after the last keystroke, and at once when the screen or the app is left. */
@Composable
private fun DebouncedField(value: String, label: String, enabled: Boolean = true, singleLine: Boolean = true, onSave: (String) -> Unit) {
    val draft = rememberSaveable(saver = DraftText.Saver) { DraftText(value) }
    val save by rememberUpdatedState(onSave)
    LaunchedEffect(value) { draft.onStored(value) }
    LaunchedEffect(draft.text) {
        delay(700)
        draft.take()?.let(save)
    }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { draft.take()?.let(save) }
    DisposableEffect(Unit) { onDispose { draft.take()?.let(save) } }
    OutlinedTextField(draft.text, { draft.text = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), label = { Text(label) },
        enabled = enabled, singleLine = singleLine, minLines = if (singleLine) 1 else 1, maxLines = if (singleLine) 1 else 6)
}

@Composable
private fun Subtasks(vm: AppViewModel, data: AppData, task: Task, full: Boolean) {
    val subtasks = remember(data.tasks, task.id) { subtasksOf(data.tasks, task.id) }
    var newTitle by remember { mutableStateOf("") }
    Text(tr("Unteraufgaben"), Modifier.padding(start = 16.dp, top = 4.dp), style = MaterialTheme.typography.titleMedium)
    subtasks.forEach { sub ->
        Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            RoundCheck(sub.isDone, { vm.launch { vm.repo.toggleDone(sub) } }, if (sub.isDone) tr("„{title}“ wieder öffnen", "title" to sub.title) else tr("„{title}“ erledigen", "title" to sub.title), size = 20.dp)
            Text(sub.title, Modifier.weight(1f), textDecoration = if (sub.isDone) TextDecoration.LineThrough else null)
            if (full) IconButton(onClick = { vm.launch { vm.repo.deleteTask(sub.id) } }) { Icon(Icons.Outlined.Close, tr("„{name}“ löschen", "name" to sub.title)) }
        }
    }
    if (full) {
        val add = {
            if (newTitle.isNotBlank()) {
                val title = newTitle
                newTitle = ""
                vm.launch { vm.repo.createTask(title, parentId = task.id) }
            }
        }
        OutlinedTextField(
            newTitle, { newTitle = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp), label = { Text(tr("Unteraufgabe hinzufügen")) }, singleLine = true,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { add() }),
        )
    }
}

private enum class ReminderMode { DEFAULT, NONE, CUSTOM }

private val OFFSETS = listOf(0, 5, 15, 30, 60, 1440)

private fun offsetText(min: Int) = when {
    min == 0 -> tr("Zum Termin")
    min < 60 -> tr("{n} Min.", "n" to min)
    min < 1440 -> tr("{n} Std.", "n" to min / 60)
    else -> tr("{n} Tag", "n" to min / 1440)
}

/** "45 Minuten", "1,5 Std." */
private fun durationText(min: Int): String =
    if (min < 60) tr("{n} Minuten", "n" to min)
    else tr("{n} Std.", "n" to if (min % 60 == 0) "${min / 60}" else String.format(I18n.locale, "%.1f", min / 60.0))

private val ALLDAY_TEXT get() = mapOf(0 to tr("am Tag selbst"), 1 to tr("am Vortag"), 2 to tr("2 Tage vorher"), 3 to tr("3 Tage vorher"), 7 to tr("1 Woche vorher"))

/** My own reminders for this task (private, synced to my other devices). */
@Composable
private fun ReminderEditor(vm: AppViewModel, data: AppData, me: Me, task: Task) {
    val items = data.reminders[task.id]?.items
    val repeat = data.reminders[task.id]?.repeatMin
    val mode = when { items == null -> ReminderMode.DEFAULT; items.isEmpty() -> ReminderMode.NONE; else -> ReminderMode.CUSTOM }
    var customOpen by remember(task.id) { mutableStateOf(false) }
    val shown = if (customOpen) ReminderMode.CUSTOM else mode
    var pickDate by remember { mutableStateOf<String?>(null) }
    var picking by remember { mutableStateOf(false) }
    val write: (List<ReminderItem>?) -> Unit = { vm.launch { vm.repo.setReminders(task.id, it) } }
    val prefs = reminderPrefsOf(me)

    Text(tr("Meine Erinnerung"), Modifier.padding(start = 16.dp, top = 4.dp), style = MaterialTheme.typography.titleMedium)
    Segmented(
        listOf(ReminderMode.DEFAULT to tr("Standard"), ReminderMode.NONE to tr("Keine"), ReminderMode.CUSTOM to tr("Eigene")),
        shown,
        {
            customOpen = it == ReminderMode.CUSTOM
            if (it == ReminderMode.DEFAULT) write(null)
            if (it == ReminderMode.NONE) write(emptyList())
        },
        Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
    )
    val hint = when {
        shown != ReminderMode.DEFAULT -> null
        !(isRelevantForMe(task, me.id) && !isDelegatedByMe(task, me.id)) -> tr("Standard: keine, du erledigst die Aufgabe nicht selbst.")
        task.dueDate == null -> tr("Standard: keine, die Aufgabe hat kein Datum.")
        task.dueTime != null -> prefs.defaultReminderMin?.let { tr("Standard: {lead}.", "lead" to if (it == 0) tr("zum Termin") else tr("{offset} vorher", "offset" to offsetText(it))) } ?: tr("Standard: keine (in den Einstellungen abgeschaltet).")
        else -> prefs.alldayReminderTime?.let { tr("Standard: {days} um {time} Uhr.", "days" to (ALLDAY_TEXT[prefs.alldayReminderDaysBefore] ?: tr("{n} Tage vorher", "n" to prefs.alldayReminderDaysBefore)), "time" to it) }
            ?: tr("Standard: keine für ganztägige Aufgaben.")
    }
    hint?.let { Text(it, Modifier.padding(horizontal = 16.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }

    if (shown == ReminderMode.CUSTOM) {
        val current = items.orEmpty()
        val offsets = current.filterIsInstance<ReminderItem.Offset>().map { it.offsetMin }
        if (task.dueTime != null) {
            FlowRow(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OFFSETS.forEach { min ->
                    val on = min in offsets
                    FilterChip(on, onClick = {
                        write(if (on) current.filterNot { it is ReminderItem.Offset && it.offsetMin == min } else current + ReminderItem.Offset(min))
                    }, label = { Text(offsetText(min)) })
                }
            }
        } else {
            Text(tr("Ohne Uhrzeit gibt es keinen Vorlauf, aber feste Zeitpunkte."), Modifier.padding(horizontal = 16.dp), style = MaterialTheme.typography.bodyMedium)
        }
        current.filterIsInstance<ReminderItem.At>().forEach { at ->
            Row(Modifier.fillMaxWidth().padding(start = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("${describeDay(at.at.take(10), data.today)}, ${tr("{time} Uhr", "time" to at.at.drop(11))}", Modifier.weight(1f))
                IconButton(onClick = { write(current - at) }) { Icon(Icons.Outlined.Close, tr("Zeitpunkt entfernen")) }
            }
        }
        TextButton(onClick = { picking = true }, Modifier.padding(horizontal = 8.dp)) { Text(tr("Festen Zeitpunkt hinzufügen")) }
    }

    if (shown != ReminderMode.NONE) {
        ChoiceRow(
            tr("Wiederholen, bis erledigt"),
            listOf<Pair<Int?, String>>(null to tr("Nein")) + (REPEAT_OPTIONS + listOfNotNull(repeat)).distinct().map { it to tr("alle {n} Minuten", "n" to it) },
            repeat,
        ) { minutes -> vm.launch { vm.repo.setReminderRepeat(task.id, minutes) } }
    }

    val next = remember(task, items, me) {
        val now = System.currentTimeMillis()
        remindersForTask(task, items, me.id, prefs, me.timezone).firstOrNull { it.fireAt > now }?.let {
            val z = epochToZoned(it.fireAt, me.timezone)
            describeDue(z.date, z.time, now, me.timezone)
        }
    }
    next?.let { Text(tr("Nächste Erinnerung: {time} Uhr", "time" to it), Modifier.padding(horizontal = 16.dp, vertical = 4.dp), style = MaterialTheme.typography.bodyMedium) }

    if (picking) DatePickDialog(task.dueDate, { picking = false }) { date ->
        picking = false
        pickDate = date
    }
    pickDate?.let { date ->
        TimePickDialog(task.dueTime ?: "09:00", { pickDate = null }) { time ->
            pickDate = null
            val at = "${date}T$time"
            val current = items.orEmpty()
            if (time != null && current.none { it is ReminderItem.At && it.at == at }) write(current + ReminderItem.At(at))
        }
    }
}

/** Department of a shopping item: the guess from the word list or one picked for this list (D-157). */
@Composable
private fun SectionChoice(vm: AppViewModel, topic: Topic, title: String, enabled: Boolean) {
    val lang by vm.app.lang.collectAsState()
    val picked = topic.shoppingSections[Shopping.key(title)]?.takeIf { Shopping.isSection(it) }
    val options = listOf<Pair<String?, String>>(null to tr("Automatisch: {name}", "name" to Shopping.sectionName(Shopping.guess(title), lang))) +
        Shopping.sections.map { it.id to Shopping.sectionName(it.id, lang) }
    ChoiceRow(tr("Abteilung"), options, picked, enabled) { section ->
        vm.launch { vm.repo.setShoppingSection(topic, title, section) }
    }
    Text(
        tr("Gilt in dieser Liste für alle Einträge mit diesem Namen, für alle Mitglieder."),
        Modifier.padding(horizontal = 16.dp),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}
