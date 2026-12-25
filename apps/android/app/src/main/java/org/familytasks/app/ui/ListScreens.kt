package org.familytasks.app.ui

// Start (Heute/Morgen with "Meine | Delegiert"), topics ("Projekte", D-099) and one topic. The Inbox is
// a quick filter of "Aufgaben" (TasksScreen.kt, D-100).

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ArrowDropDown
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.familytasks.app.core.StartScope
import org.familytasks.app.core.Task
import org.familytasks.app.core.TopicFilter
import org.familytasks.app.core.TopicSort
import org.familytasks.app.core.buildKanban
import org.familytasks.app.core.buildStartView
import org.familytasks.app.core.buildTopicList
import org.familytasks.app.core.isDelegatedByMe
import org.familytasks.app.core.isListable
import org.familytasks.app.core.subtaskStats
import org.familytasks.wearlink.tr

/** Room below the last row, so the add button does not cover it. */
private val LIST_PADDING = androidx.compose.foundation.layout.PaddingValues(bottom = 96.dp)

/** Remembered per device, like the web client (D-041). */
@Composable
fun StartScreen(vm: AppViewModel, data: AppData, me: String, chosen: StartScope, onScope: (StartScope) -> Unit, openTask: (String) -> Unit) {
    // A local account (D-113) delegates to nobody: always "Meine", without the switch.
    val local = vm.app.session.current?.isLocal == true
    val scope = if (local) StartScope.MINE else chosen
    val view = remember(data, scope) { buildStartView(data.activeTasks, data.today, me, scope) }
    val stats = remember(data.tasks) { subtaskStats(data.tasks) }
    val delegatedOpen = remember(data.activeTasks) { data.activeTasks.count { isListable(it) && !it.isDone && isDelegatedByMe(it, me) } }
    val extra = LocalExtraColors.current
    val context = androidx.compose.ui.platform.LocalContext.current
    val ui = remember { context.getSharedPreferences("ui", android.content.Context.MODE_PRIVATE) }
    LazyColumn(contentPadding = LIST_PADDING) {
        item { TopSpacer() }
        if (!local) item {
            Segmented(
                listOf(StartScope.MINE to tr("Meine"), StartScope.DELEGATED to if (delegatedOpen > 0) "${tr("Delegiert")} ($delegatedOpen)" else tr("Delegiert")),
                scope, onScope, Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )
        }
        // "Wusstest du?" (D-180): one tip at a time until this device has seen them all.
        item(key = "tips") { TipCard(ui) }
        if (view.overdue.isNotEmpty()) section(tr("Überfällig"), view.overdue, vm, data, me, stats, showDate = true, openTask, extra.danger)
        // A quiet day, nothing left and nothing from before: the manta dozes (D-117).
        val quiet = scope == StartScope.MINE && view.overdue.isEmpty() && view.today.isEmpty()
        section(
            tr("Heute"), view.today, vm, data, me, stats, showDate = false, openTask,
            empty = if (scope == StartScope.MINE) tr("Nichts für heute.") else tr("Nichts delegiert für heute."), quiet = quiet,
        )
        section(tr("Morgen"), view.tomorrow, vm, data, me, stats, showDate = false, openTask, empty = tr("Noch nichts für morgen."))
        item { androidx.compose.foundation.layout.Spacer(Modifier.padding(40.dp)) }
    }
}

private fun LazyListScope.section(
    title: String,
    tasks: List<Task>,
    vm: AppViewModel,
    data: AppData,
    me: String,
    stats: Map<String, org.familytasks.app.core.SubtaskStats>,
    showDate: Boolean,
    openTask: (String) -> Unit,
    color: androidx.compose.ui.graphics.Color? = null,
    empty: String? = null,
    quiet: Boolean = false,
) {
    item(key = "h-$title") {
        if (color != null) SectionHeader(title, tasks.size, color) else SectionHeader(title, tasks.count { !it.isDone })
    }
    if (tasks.isEmpty() && empty != null) item(key = "e-$title") {
        androidx.compose.foundation.layout.Column {
            EmptyHint(empty)
            if (quiet) DozingManta()
        }
    }
    itemsIndexed(tasks, key = { _, t -> "$title-${t.id}" }) { i, t -> TaskItem(t, vm, data, me, stats, showDate, openTask, index = i, count = tasks.size, modifier = Modifier.animateItem()) }
}

@Composable
internal fun TaskItem(
    t: Task, vm: AppViewModel, data: AppData, me: String, stats: Map<String, org.familytasks.app.core.SubtaskStats>, showDate: Boolean,
    openTask: (String) -> Unit, showTopic: Boolean = true, index: Int = 0, count: Int = 1, modifier: Modifier = Modifier,
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val selection by vm.selection.collectAsState()
    androidx.compose.foundation.layout.Column(modifier.cardSlot(index, count)) {
    if (index > 0) androidx.compose.material3.HorizontalDivider(Modifier.padding(start = 52.dp), color = MaterialTheme.colorScheme.outlineVariant)
    TaskRow(
        t, data, me, stats[t.id], showDate,
        // While tasks are selected, a tap picks instead of opening (D-163).
        onOpen = { if (selection.isNotEmpty()) vm.toggleSelected(t.id) else openTask(t.id) },
        onToggle = { vm.launch { vm.repo.toggleDone(t) } },
        onPostpone = { target -> vm.postpone(t, target) },
        showTopic = showTopic,
        onTake = {
            vm.launch { vm.repo.updateTask(t.id, mapOf("assignee_id" to org.familytasks.app.data.field(me))) }
            android.widget.Toast.makeText(context, tr("„{title}“ übernommen", "title" to t.title), android.widget.Toast.LENGTH_SHORT).show()
        },
        onToggleSubtask = { sub -> vm.launch { vm.repo.toggleDone(sub) } },
        onDelete = { vm.app.pendingDeletes.delete(listOf(t.id), tr("„{title}“ gelöscht", "title" to t.title)) },
        selected = t.id in selection,
        onLongPress = { vm.toggleSelected(t.id) },
    )
    }
}

@Composable
fun TopicsScreen(vm: AppViewModel, data: AppData, me: String, openTopic: (String) -> Unit) {
    val topics = data.activeTopics
    val archived = remember(data.topics) { data.topics.filter { it.deletedAt == null && it.archived }.sortedBy { it.sortKey } }
    var showArchive by rememberSaveable { mutableStateOf(false) }
    val openCounts = remember(data.tasks) { data.tasks.filter { isListable(it) && !it.isDone && it.topicId != null }.groupingBy { it.topicId!! }.eachCount() }
    LazyColumn(contentPadding = LIST_PADDING) {
        item { TopSpacer() }
        item { SectionHeader(tr("Projekte"), topics.size) }
        item { EmptyHint(tr("Jede Aufgabe gehört zu höchstens einem Projekt. Das Projekt bestimmt, wer sie sieht: ein privates nur du, ein geteiltes alle Mitglieder.")) }
        if (topics.isEmpty()) item { EmptyHint(tr("Noch keine Projekte. Lege eins mit + an.")) }
        itemsIndexed(topics, key = { _, t -> t.id }) { i, topic ->
            if (i > 0) androidx.compose.material3.HorizontalDivider(Modifier.cardSlot(1, 3).padding(start = 56.dp), color = MaterialTheme.colorScheme.outlineVariant)
            ListItem(
                leadingContent = { TopicMark(topic, 14) },
                headlineContent = { Text(topic.name) },
                supportingContent = {
                    val who = if (topic.shared) (listOf(topic.ownerId) + topic.memberIds).filter { it != me }.joinToString(", ") { data.userName(it) } else null
                    Text(listOfNotNull(tr("{n} offen", "n" to (openCounts[topic.id] ?: 0)), who?.let { tr("mit {names}", "names" to it) }).joinToString(" · "))
                },
                trailingContent = { if (topic.shared) Icon(Icons.Outlined.Group, "geteilt") },
                colors = androidx.compose.material3.ListItemDefaults.colors(containerColor = cardColor()),
                modifier = Modifier.cardSlot(i, topics.size).clickable { openTopic(topic.id) },
            )
        }
        // Projects put away (D-211), folded in at the very bottom.
        if (archived.isNotEmpty()) {
            item(key = "archive") {
                Row(Modifier.fillMaxWidth().clickable { showArchive = !showArchive }.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("${tr("Archiv")} (${archived.size})", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                    Icon(if (showArchive) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, null)
                }
            }
            if (showArchive) itemsIndexed(archived, key = { _, t -> t.id }) { i, topic ->
                if (i > 0) androidx.compose.material3.HorizontalDivider(Modifier.cardSlot(1, 3).padding(start = 56.dp), color = MaterialTheme.colorScheme.outlineVariant)
                ListItem(
                    leadingContent = { TopicMark(topic, 14) },
                    headlineContent = { Text(topic.name, color = MaterialTheme.colorScheme.onSurfaceVariant) },
                    colors = androidx.compose.material3.ListItemDefaults.colors(containerColor = cardColor()),
                    modifier = Modifier.cardSlot(i, archived.size).clickable { openTopic(topic.id) },
                )
            }
        }
    }
}

/** On top of an archived project (D-211): why it is quiet here, and the way back for its owner. */
@Composable
fun ArchiveNote(vm: AppViewModel, topic: org.familytasks.app.core.Topic, me: String) {
    if (!topic.archived) return
    androidx.compose.foundation.layout.Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)) {
        Text(
            tr("Dieses Projekt ist im Archiv. Seine Aufgaben erscheinen nur hier, und niemand wird erinnert."),
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (topic.ownerId == me) androidx.compose.material3.OutlinedButton(onClick = { vm.archive(topic, false) }, Modifier.padding(top = 4.dp)) { Text(tr("Zurückholen")) }
    }
}

/** A shared project's members as faces with their names (D-167). */
@Composable
fun TopicMembers(topic: org.familytasks.app.core.Topic, data: AppData) {
    if (!topic.shared) return
    val ids = listOf(topic.ownerId) + topic.memberIds
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        AvatarStack(ids.map { Triple(it, data.userName(it), data.usersById[it]?.avatar) })
        Text(
            ids.joinToString(", ") { data.userName(it) },
            Modifier.padding(start = 4.dp).weight(1f),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun TopicScreen(vm: AppViewModel, data: AppData, me: String, topicId: String, focusAdd: Boolean = false, onFocused: () -> Unit = {}, openTask: (String) -> Unit) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val prefs = remember { CalendarState.prefs(context) }
    var kanban by rememberSaveable { mutableStateOf(prefs.getString("topic_view", "list") == "kanban") }
    var sort by rememberSaveable { mutableStateOf(TopicSort.MANUAL) }
    var assignee by rememberSaveable { mutableStateOf<String?>(null) }
    var label by rememberSaveable { mutableStateOf<String?>(null) }
    var showDone by rememberSaveable { mutableStateOf(false) }
    val filter = TopicFilter(assignee, label)
    val stats = remember(data.tasks) { subtaskStats(data.tasks) }
    val topic = data.topicsById[topicId]
    if (topic?.shopping == true) return ShoppingList(vm, data, me, topic, focusAdd, onFocused, openTask)

    Column(Modifier.fillMaxSize()) {
        TopSpacer()
        topic?.let { TopicMembers(it, data); ArchiveNote(vm, it, me) }
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)) {
            Segmented(listOf(false to tr("Liste"), true to tr("Kanban")), kanban, {
                kanban = it
                prefs.edit().putString("topic_view", if (it) "kanban" else "list").apply()
            })
        }
        TopicFilterRow(data, me, topic?.let { listOf(it.ownerId) + it.memberIds }.orEmpty(), filter, { assignee = it }, { label = it })
        if (kanban) {
            val board = remember(data.tasks, topicId, filter, me) { buildKanban(data.tasks, topicId, filter, me) }
            Kanban(board, data, stats, openTask, onToggleSubtask = { sub -> vm.launch { vm.repo.toggleDone(sub) } }) { t, move -> vm.launch { vm.repo.moveCard(t, move) } }
        } else {
            val list = remember(data.tasks, topicId, sort, filter, me) { buildTopicList(data.tasks, topicId, sort, filter, me) }
            LazyColumn(contentPadding = LIST_PADDING) {
                item {
                    Segmented(
                        listOf(TopicSort.MANUAL to tr("Eigene"), TopicSort.DATE to tr("Datum"), TopicSort.PRIORITY to tr("Priorität")),
                        sort, { sort = it }, Modifier.padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 10.dp),
                    )
                }
                if (list.open.isEmpty()) item { EmptyHint(if (filter.active) tr("Keine offenen Aufgaben für diesen Filter.") else tr("Keine offenen Aufgaben.")) }
                itemsIndexed(list.open, key = { _, t -> t.id }) { i, t -> TaskItem(t, vm, data, me, stats, showDate = true, openTask, showTopic = false, index = i, count = list.open.size, modifier = Modifier.animateItem()) }
                if (list.done.isNotEmpty()) {
                    item {
                        Row(
                            Modifier.fillMaxWidth().clickable { showDone = !showDone }.padding(16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("${tr("Erledigt")} (${list.done.size})", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                            Icon(if (showDone) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, null)
                        }
                    }
                    if (showDone) itemsIndexed(list.done, key = { _, t -> t.id }) { i, t -> TaskItem(t, vm, data, me, stats, showDate = true, openTask, showTopic = false, index = i, count = list.done.size, modifier = Modifier.animateItem()) }
                }
            }
        }
    }
}

/** "Mir zugewiesen" plus menus for assignee and label (concept: filter by label and assignee). */
@Composable
private fun TopicFilterRow(
    data: AppData,
    me: String,
    memberIds: List<String>,
    filter: TopicFilter,
    onAssignee: (String?) -> Unit,
    onLabel: (String?) -> Unit,
) {
    var assigneeMenu by remember { mutableStateOf(false) }
    var labelMenu by remember { mutableStateOf(false) }
    Row(
        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        FilterChip(filter.assignee == TopicFilter.ME, { onAssignee(if (filter.assignee == TopicFilter.ME) null else TopicFilter.ME) }, label = { Text(tr("Mir zugewiesen")) })
        Box {
            val who = when (filter.assignee) {
                null, TopicFilter.ME -> null
                TopicFilter.NOBODY -> tr("Niemandem")
                else -> data.userName(filter.assignee)
            }
            FilterChip(who != null, { assigneeMenu = true }, label = { Text(who?.let { tr("Zuständig: {name}", "name" to it) } ?: tr("Zuständig")) },
                trailingIcon = { Icon(Icons.Outlined.ArrowDropDown, null) })
            DropdownMenu(assigneeMenu, { assigneeMenu = false }) {
                DropdownMenuItem(text = { Text(tr("Alle")) }, onClick = { assigneeMenu = false; onAssignee(null) })
                DropdownMenuItem(text = { Text(tr("Niemandem")) }, onClick = { assigneeMenu = false; onAssignee(TopicFilter.NOBODY) })
                memberIds.filter { it != me }.forEach { id ->
                    DropdownMenuItem(text = { Text(data.userName(id)) }, onClick = { assigneeMenu = false; onAssignee(id) })
                }
            }
        }
        if (data.labels.isNotEmpty()) Box {
            val current = filter.label?.let { data.labelsById[it]?.name }
            FilterChip(current != null, { labelMenu = true }, label = { Text(current?.let { "#$it" } ?: tr("Label")) },
                trailingIcon = { Icon(Icons.Outlined.ArrowDropDown, null) })
            DropdownMenu(labelMenu, { labelMenu = false }) {
                DropdownMenuItem(text = { Text(tr("Alle Labels")) }, onClick = { labelMenu = false; onLabel(null) })
                data.labels.sortedBy { it.name.lowercase() }.forEach { l ->
                    DropdownMenuItem(text = { Text(l.name) }, leadingIcon = { ColorDot(l.color, 12) }, onClick = { labelMenu = false; onLabel(l.id) })
                }
            }
        }
    }
}
