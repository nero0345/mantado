package org.familytasks.app.ui

// "Aufgaben" (D-100): every task I can see with a search field, quick filters (Inbox, Alle,
// Überfällig, Mir zugewiesen, In Arbeit, Erledigt) and a sheet with finer filters. Opens on the
// Inbox; typing there searches in "Alle". Same rules as the web client (core/Search.kt).

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.FilterList
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.InputChip
import androidx.compose.material3.InputChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.familytasks.app.core.DueFilter
import org.familytasks.app.core.TaskPreset
import org.familytasks.app.core.TaskSearch
import org.familytasks.app.core.addDays
import org.familytasks.app.core.countInbox
import org.familytasks.app.core.describeDay
import org.familytasks.app.core.searchTasks
import org.familytasks.app.core.subtaskStats
import org.familytasks.wearlink.tr

/** Done tasks pile up; older ones are behind a button. */
private const val DONE_VISIBLE = 30

private val PRESETS get() = listOf(
    TaskPreset.INBOX to tr("Inbox"),
    TaskPreset.ALL to tr("Alle"),
    TaskPreset.OVERDUE to tr("Überfällig"),
    TaskPreset.MINE to tr("Mir zugewiesen"),
    TaskPreset.IN_PROGRESS to tr("In Arbeit"),
    TaskPreset.DONE to tr("Erledigt"),
)

private fun presetHint(preset: TaskPreset): String = when (preset) {
    TaskPreset.INBOX -> tr("Offene Aufgaben ohne Projekt und ohne Datum: lose Enden zum Einsortieren.")
    TaskPreset.ALL -> tr("Alles, was du sehen darfst, nach Datum. Erledigtes steht darunter.")
    TaskPreset.OVERDUE -> tr("Offene Aufgaben, deren Datum vorbei ist.")
    TaskPreset.MINE -> tr("Offene Aufgaben, für die du zuständig bist.")
    TaskPreset.IN_PROGRESS -> tr("Aufgaben, die gerade in Arbeit sind.")
    TaskPreset.DONE -> tr("Erledigte Aufgaben, die zuletzt erledigten oben.")
}

private val DUE_LABELS get() = listOf(
    DueFilter.ANY to tr("Egal"),
    DueFilter.NONE to tr("Ohne Datum"),
    DueFilter.TODAY to tr("Heute"),
    DueFilter.NEXT7 to tr("Nächste 7 Tage"),
    DueFilter.RANGE to tr("Zeitraum"),
)

@Composable
fun TasksScreen(vm: AppViewModel, data: AppData, me: String, state: MutableState<TaskSearch>, openTask: (String) -> Unit) {
    var search by state
    var filtering by remember { mutableStateOf(false) }
    var showAllDone by remember { mutableStateOf(false) }
    val visible = data.topicsById.keys
    val result = remember(data.activeTasks, data.comments, search, visible, me, data.today) { searchTasks(data.activeTasks, search, visible, me, data.today, data.comments) }
    val inboxCount = remember(data.activeTasks, visible, me) { countInbox(data.activeTasks, visible, me) }
    val stats = remember(data.tasks) { subtaskStats(data.tasks) }
    val done = if (showAllDone) result.done else result.done.take(DONE_VISIBLE)

    LazyColumn(contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 96.dp)) {
        item { TopSpacer() }
        item(key = "search") {
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    search.text,
                    { text ->
                        // In the Inbox you would hardly ever find anything: typing searches everything (D-100).
                        search = search.copy(text = text, preset = if (search.text.isEmpty() && text.isNotEmpty() && search.preset == TaskPreset.INBOX) TaskPreset.ALL else search.preset)
                    },
                    Modifier.weight(1f),
                    placeholder = { Text(tr("Suchen …")) },
                    leadingIcon = { Icon(Icons.Outlined.Search, null) },
                    trailingIcon = { if (search.text.isNotEmpty()) IconButton(onClick = { search = search.copy(text = "") }) { Icon(Icons.Outlined.Close, tr("Suche leeren")) } },
                    singleLine = true,
                )
                IconButton(onClick = { filtering = true }) {
                    val n = search.activeFilters
                    if (n > 0) BadgedBox(badge = { Badge { Text("$n") } }) { Icon(Icons.Outlined.FilterList, tr("Filter, {n} gesetzt", "n" to n)) }
                    else Icon(Icons.Outlined.FilterList, tr("Filter"))
                }
            }
        }
        item(key = "presets") {
            Row(
                Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                PRESETS.forEach { (preset, label) ->
                    FilterChip(
                        search.preset == preset, { search = search.copy(preset = preset) },
                        label = { Text(if (preset == TaskPreset.INBOX && inboxCount > 0) "$label $inboxCount" else label) },
                    )
                }
            }
        }
        if (search.activeFilters > 0) item(key = "active") { ActiveFilters(search, data, me) { search = it } }
        item(key = "hint") { EmptyHint(presetHint(search.preset)) }

        if (search.preset != TaskPreset.DONE) {
            if (result.open.isEmpty()) item(key = "empty") {
                Column {
                    EmptyHint(
                        when {
                            search.text.isNotBlank() || search.activeFilters > 0 -> tr("Nichts gefunden.")
                            search.preset == TaskPreset.INBOX -> tr("Die Inbox ist leer. Neue Gedanken ohne Datum landen hier.")
                            else -> tr("Keine offenen Aufgaben.")
                        },
                    )
                    if (search.preset != TaskPreset.ALL && (search.text.isNotBlank() || search.activeFilters > 0)) {
                        TextButton(onClick = { search = search.copy(preset = TaskPreset.ALL) }, Modifier.padding(horizontal = 8.dp)) { Text(tr("In allen Aufgaben suchen")) }
                    }
                }
            }
            itemsIndexed(result.open, key = { _, t -> t.id }) { i, t -> TaskItem(t, vm, data, me, stats, showDate = true, openTask, index = i, count = result.open.size, modifier = Modifier.animateItem()) }
        }
        if (result.done.isNotEmpty()) {
            item(key = "done-head") { SectionHeader(tr("Erledigt"), result.done.size) }
            itemsIndexed(done, key = { _, t -> "d-${t.id}" }) { i, t -> TaskItem(t, vm, data, me, stats, showDate = true, openTask, index = i, count = done.size, modifier = Modifier.animateItem()) }
            if (result.done.size > DONE_VISIBLE) item(key = "more") {
                TextButton(onClick = { showAllDone = !showAllDone }, Modifier.padding(horizontal = 8.dp)) {
                    Text(if (showAllDone) tr("Weniger anzeigen") else tr("Weitere {n} anzeigen", "n" to result.done.size - DONE_VISIBLE))
                }
            }
        } else if (search.preset == TaskPreset.DONE) {
            item(key = "done-empty") { EmptyHint(if (search.text.isNotBlank() || search.activeFilters > 0) tr("Nichts gefunden.") else tr("Noch nichts erledigt.")) }
        }
    }

    if (filtering) FilterSheet(search, data, me, onChange = { search = it }) { filtering = false }
}

private fun projectText(s: TaskSearch, data: AppData): String =
    if (s.topic == TaskSearch.NO_TOPIC) tr("Ohne Projekt") else data.topicsById[s.topic]?.name ?: "?"

private fun assigneeText(s: TaskSearch, data: AppData): String = when (s.assignee) {
    TaskSearch.ME -> tr("Mir")
    TaskSearch.NOBODY -> tr("Niemandem")
    else -> data.userName(s.assignee)
}

private fun dueText(s: TaskSearch, today: String): String {
    if (s.due != DueFilter.RANGE) return DUE_LABELS.first { it.first == s.due }.second
    val from = s.from?.let { describeDay(it, today) } ?: "…"
    val to = s.to?.let { describeDay(it, today) } ?: "…"
    return tr("{from} bis {to}", "from" to from, "to" to to)
}

/** The finer filters that are set, each with an x to remove it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ActiveFilters(s: TaskSearch, data: AppData, me: String, onChange: (TaskSearch) -> Unit) {
    val chips = buildList {
        if (s.topic != null) add(tr("Projekt: {name}", "name" to projectText(s, data)) to s.copy(topic = null))
        if (s.label != null) add("#${data.labelsById[s.label]?.name ?: "?"}" to s.copy(label = null))
        if (s.assignee != null) add(tr("Zuständig: {name}", "name" to assigneeText(s, data)) to s.copy(assignee = null))
        if (s.due != DueFilter.ANY) add(tr("Fällig: {when}", "when" to dueText(s, data.today)) to s.copy(due = DueFilter.ANY, from = null, to = null))
    }
    Row(
        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        chips.forEach { (label, without) ->
            InputChip(
                selected = true, onClick = { onChange(without) }, label = { Text(label) },
                trailingIcon = { Icon(Icons.Outlined.Close, tr("Filter entfernen"), Modifier.size(InputChipDefaults.IconSize)) },
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FilterSheet(s: TaskSearch, data: AppData, me: String, onChange: (TaskSearch) -> Unit, onDismiss: () -> Unit) {
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var picking by remember { mutableStateOf<String?>(null) }
    val topics = data.activeTopics
    val others = data.users.filter { it.id != me }.sortedBy { it.displayName.lowercase() }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheet) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 16.dp)) {
            Text(tr("Filter"), Modifier.padding(horizontal = 16.dp), style = MaterialTheme.typography.titleLarge)
            ChoiceRow(
                tr("Projekt"),
                listOf<Pair<String?, String>>(null to tr("Alle Projekte"), TaskSearch.NO_TOPIC to tr("Ohne Projekt")) + topics.map { it.id to it.name },
                s.topic,
            ) { onChange(s.copy(topic = it)) }
            if (data.labelsById.isNotEmpty()) {
                ChoiceRow(
                    tr("Label"),
                    listOf<Pair<String?, String>>(null to tr("Alle Labels")) + data.labelsById.values.sortedBy { it.name.lowercase() }.map { it.id to it.name },
                    s.label,
                ) { onChange(s.copy(label = it)) }
            }
            ChoiceRow(
                tr("Zuständig"),
                listOf<Pair<String?, String>>(null to tr("Alle"), TaskSearch.ME to tr("Mir"), TaskSearch.NOBODY to tr("Niemandem")) + others.map { it.id to it.displayName },
                s.assignee,
            ) { onChange(s.copy(assignee = it)) }
            ChoiceRow(tr("Fällig"), DUE_LABELS, s.due) { due ->
                onChange(
                    if (due == DueFilter.RANGE) s.copy(due = due, from = s.from ?: data.today, to = s.to ?: addDays(data.today, 6))
                    else s.copy(due = due, from = null, to = null),
                )
            }
            if (s.due == DueFilter.RANGE) {
                Row {
                    Column(Modifier.weight(1f)) { ValueRow(tr("Von"), s.from?.let { describeDay(it, data.today) } ?: "offen", onClick = { picking = "from" }) }
                    Column(Modifier.weight(1f)) { ValueRow(tr("Bis"), s.to?.let { describeDay(it, data.today) } ?: "offen", onClick = { picking = "to" }) }
                }
            }
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.End) {
                OutlinedButton(onClick = { onChange(s.copy(topic = null, label = null, assignee = null, due = DueFilter.ANY, from = null, to = null)) }) {
                    Text(tr("Zurücksetzen"))
                }
                Spacer(Modifier.width(8.dp))
                Button(onClick = onDismiss) { Text(tr("Fertig")) }
            }
        }
    }
    picking?.let { which ->
        DatePickDialog(if (which == "from") s.from else s.to, onDismiss = { picking = null }, allowClear = true) { date ->
            picking = null
            onChange(if (which == "from") s.copy(from = date) else s.copy(to = date))
        }
    }
}
