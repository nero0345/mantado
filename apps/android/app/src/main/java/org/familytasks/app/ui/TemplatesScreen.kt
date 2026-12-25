package org.familytasks.app.ui

// Templates (D-217), as in the web client: save a task or a project as one, start one for a date,
// share, tidy up or delete one's own.

import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import org.familytasks.app.core.Task
import org.familytasks.app.core.Template
import org.familytasks.app.core.TemplateInput
import org.familytasks.app.core.TopicIcons
import org.familytasks.app.core.addDays
import org.familytasks.app.core.describeDay
import org.familytasks.app.core.planTemplate
import org.familytasks.app.core.templateHasDates
import org.familytasks.app.core.templateItems
import org.familytasks.wearlink.tr

/** What "Als Vorlage speichern" was tapped for: a task or the open tasks of a project. */
class TemplateSource(val name: String, val tasks: List<Task>, val topicId: String?)

private fun taskCount(n: Int) = if (n == 1) tr("1 Aufgabe") else tr("{n} Aufgaben", "n" to n)

@Composable
private fun SharedToggle(vm: AppViewModel, shared: Boolean, onChange: (Boolean) -> Unit) {
    // A local account (D-113) has nobody to share with.
    if (vm.app.session.current?.isLocal == true) return
    Row(Modifier.fillMaxWidth().clickable { onChange(!shared) }, verticalAlignment = Alignment.CenterVertically) {
        Checkbox(shared, onChange)
        Text(tr("Alle auf diesem Server dürfen sie benutzen"))
    }
}

@Composable
fun SaveTemplateDialog(vm: AppViewModel, data: AppData, source: TemplateSource, onShow: () -> Unit, onDismiss: () -> Unit) {
    var name by remember { mutableStateOf(source.name.take(100)) }
    var shared by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(tr("Als Vorlage speichern")) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Text(
                    tr("Aufgaben, Unteraufgaben und Notizen kommen in die Vorlage, Termine als Abstand zum letzten Datum. Serien, Erinnerungen, Kommentare und Anhänge nicht."),
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                OutlinedTextField(name, { name = it.take(100) }, Modifier.fillMaxWidth().padding(vertical = 8.dp), label = { Text(tr("Name")) }, singleLine = true)
                SharedToggle(vm, shared) { shared = it }
            }
        },
        confirmButton = {
            TextButton(enabled = !busy && name.isNotBlank(), onClick = {
                busy = true
                vm.launch {
                    runCatching { vm.app.templates.save(TemplateInput(name.trim(), shared, source.topicId, templateItems(source.tasks, data.tasks))) }
                        .onSuccess {
                            onDismiss()
                            vm.notices.emit(AppViewModel.Notice(tr("Vorlage gespeichert"), tr("Anzeigen")) { onShow() })
                        }
                        .onFailure { Toast.makeText(vm.app, errorText(it), Toast.LENGTH_LONG).show() }
                    busy = false
                }
            }) { Text(tr("Speichern")) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(tr("Abbrechen")) } },
    )
}

@Composable
fun TemplatesScreen(vm: AppViewModel, data: AppData, me: String, openTopic: (String) -> Unit) {
    val templates by vm.templates.collectAsState()
    var failed by remember { mutableStateOf(false) }
    var starting by remember { mutableStateOf<Template?>(null) }
    var editing by remember { mutableStateOf<Template?>(null) }
    var deleting by remember { mutableStateOf<Template?>(null) }
    LaunchedEffect(Unit) { failed = runCatching { vm.app.templates.refresh() }.isFailure }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 48.dp)) {
        TopSpacer()
        EmptyHint(tr("Was immer wieder gleich abläuft, etwa „Urlaub packen“, einmal anlegen und dann für ein neues Datum starten. Neue Vorlagen entstehen aus einer Aufgabe oder einem Projekt über „Als Vorlage speichern“."))
        if (failed) EmptyHint(tr("Server nicht erreichbar. Du siehst den letzten Stand; starten geht trotzdem."))
        if (templates?.isEmpty() == true) EmptyHint(tr("Noch keine Vorlagen."))
        templates.orEmpty().forEachIndexed { i, t ->
            Column(Modifier.cardSlot(i, templates.orEmpty().size)) {
                if (i > 0) androidx.compose.material3.HorizontalDivider(Modifier.padding(start = 16.dp), color = MaterialTheme.colorScheme.outlineVariant)
                Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(t.name, style = MaterialTheme.typography.bodyLarge)
                        val by = if (!t.shared) null else if (t.ownerId == me) tr("geteilt") else tr("geteilt von {name}", "name" to data.userName(t.ownerId))
                        Text(listOfNotNull(taskCount(t.items.size), by).joinToString(" · "), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (t.ownerId == me) {
                        IconButton(onClick = { editing = t }) { Icon(Icons.Outlined.Edit, tr("„{name}“ bearbeiten", "name" to t.name), Modifier.size(20.dp)) }
                        IconButton(onClick = { deleting = t }) { Icon(Icons.Outlined.Delete, tr("„{name}“ löschen", "name" to t.name), Modifier.size(20.dp)) }
                    }
                    val description = tr("„{name}“ starten", "name" to t.name)
                    Button(onClick = { starting = t }, Modifier.semantics { contentDescription = description }) { Text(tr("Starten")) }
                }
            }
        }
    }

    starting?.let { StartTemplateDialog(vm, data, it, openTopic) { starting = null } }
    editing?.let { EditTemplateDialog(vm, it) { editing = null } }
    deleting?.let { t ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text(tr("Vorlage „{name}“ löschen?", "name" to t.name)) },
            confirmButton = {
                TextButton(onClick = {
                    deleting = null
                    vm.launch { runCatching { vm.app.templates.delete(t.id) }.onFailure { Toast.makeText(vm.app, errorText(it), Toast.LENGTH_LONG).show() } }
                }) { Text(tr("Löschen"), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { deleting = null }) { Text(tr("Abbrechen")) } },
        )
    }
}

private const val INBOX = "inbox"
private const val NEW = "new"

@Composable
private fun StartTemplateDialog(vm: AppViewModel, data: AppData, template: Template, openTopic: (String) -> Unit, onDismiss: () -> Unit) {
    val today = data.today
    val dated = templateHasDates(template.items) || template.items.size == 1
    // So that what has to be done first is due today, not in the past.
    var date by remember {
        val days = template.items.flatMap { i -> listOf(i.day) + i.subtasks.map { it.day } }.filterNotNull()
        mutableStateOf<String?>(addDays(today, -minOf(0, days.minOrNull() ?: 0)))
    }
    val known = data.activeTopics.any { it.id == template.topicId }
    var target by remember { mutableStateOf(if (known) template.topicId!! else if (template.items.size == 1) INBOX else NEW) }
    var name by remember { mutableStateOf(template.name) }
    var busy by remember { mutableStateOf(false) }
    var picking by remember { mutableStateOf(false) }
    val chosen = date.takeIf { dated }
    val plan = remember(template, chosen, today) { planTemplate(template.items, chosen, today) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(tr("Vorlage starten")) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Text(template.name, style = MaterialTheme.typography.titleMedium)
                if (dated) ValueRow(tr("Für welchen Tag?"), date?.let { describeDay(it, today) } ?: tr("Kein Datum"), icon = Icons.Outlined.CalendarToday, onClick = { picking = true })
                ChoiceRow(tr("Wohin?"), listOf(INBOX to tr("Inbox"), NEW to tr("Neues Projekt")) + data.activeTopics.map { it.id to it.name }, target) { target = it }
                if (target == NEW) OutlinedTextField(name, { name = it.take(100) }, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), label = { Text(tr("Name des Projekts")) }, singleLine = true)
                Text(tr("Das wird angelegt"), Modifier.padding(start = 16.dp, top = 12.dp), style = MaterialTheme.typography.labelMedium)
                plan.forEach { p ->
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 3.dp)) {
                        Text(p.item.title + if (p.subtasks.isEmpty()) "" else " +${p.subtasks.size}", Modifier.weight(1f))
                        p.dueDate?.let { Text(describeDay(it, today), Modifier.padding(start = 8.dp), color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(enabled = !busy && (target != NEW || name.isNotBlank()), onClick = {
                busy = true
                vm.launch {
                    val topicId = when (target) {
                        INBOX -> null
                        NEW -> vm.repo.createTopic(name, emptyList(), TOPIC_COLORS[data.topics.size % TOPIC_COLORS.size], icon = TopicIcons.guess(name)).id
                        else -> target
                    }
                    val n = vm.repo.startTemplate(template, chosen, topicId, today)
                    Toast.makeText(vm.app, if (n == 1) tr("1 Aufgabe angelegt") else tr("{n} Aufgaben angelegt", "n" to n), Toast.LENGTH_SHORT).show()
                    onDismiss()
                    topicId?.let(openTopic)
                }
            }) { Text(tr("Starten")) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(tr("Abbrechen")) } },
    )
    if (picking) DatePickDialog(date, { picking = false }, allowClear = true) { picking = false; date = it }
}

@Composable
private fun EditTemplateDialog(vm: AppViewModel, template: Template, onDismiss: () -> Unit) {
    var name by remember { mutableStateOf(template.name) }
    var shared by remember { mutableStateOf(template.shared) }
    var items by remember { mutableStateOf(template.items) }
    var busy by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(tr("Vorlage bearbeiten")) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                OutlinedTextField(name, { name = it.take(100) }, Modifier.fillMaxWidth().padding(bottom = 8.dp), label = { Text(tr("Name")) }, singleLine = true)
                SharedToggle(vm, shared) { shared = it }
                items.forEachIndexed { i, item ->
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(item.title + if (item.subtasks.isEmpty()) "" else " +${item.subtasks.size}", Modifier.weight(1f).padding(vertical = 6.dp))
                        if (items.size > 1) IconButton(onClick = { items = items.filterIndexed { j, _ -> j != i } }) {
                            Icon(Icons.Outlined.Close, tr("„{title}“ entfernen", "title" to item.title), Modifier.size(18.dp))
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(enabled = !busy && name.isNotBlank(), onClick = {
                busy = true
                vm.launch {
                    runCatching { vm.app.templates.save(TemplateInput(name.trim(), shared, template.topicId, items), template.id) }
                        .onSuccess { onDismiss() }
                        .onFailure { Toast.makeText(vm.app, errorText(it), Toast.LENGTH_LONG).show() }
                    busy = false
                }
            }) { Text(tr("Speichern")) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(tr("Abbrechen")) } },
    )
}
