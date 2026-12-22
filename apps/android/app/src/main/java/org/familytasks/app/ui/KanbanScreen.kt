package org.familytasks.app.ui

// Kanban for one topic (concept: columns = status). On a phone the columns sit side by side and
// scroll horizontally; a long press picks a card up. Dropping it on another column changes the
// status, dropping it elsewhere in Offen or In Arbeit changes its position (D-071). The card menu
// does the same without dragging. One tap does the common steps (D-103): the check box means
// "erledigt" as in every list, "Starten" moves an open card to In Arbeit.

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import org.familytasks.app.core.KanbanBoard
import org.familytasks.app.core.KanbanMove
import org.familytasks.app.core.SubtaskStats
import org.familytasks.app.core.Task
import org.familytasks.app.core.TaskStatus
import org.familytasks.app.core.describeDay
import org.familytasks.app.core.kanbanMove
import org.familytasks.app.core.subtasksOf
import org.familytasks.wearlink.tr

val STATUSES = listOf(TaskStatus.OPEN, TaskStatus.IN_PROGRESS, TaskStatus.DONE)

fun statusLabel(status: String) = when (status) {
    TaskStatus.IN_PROGRESS -> tr("In Arbeit")
    TaskStatus.DONE -> tr("Erledigt")
    else -> tr("Offen")
}

private const val DONE_VISIBLE = 20

/** The card being dragged: where it was grabbed and where the finger is now (root coordinates). */
private class DragState {
    var task by mutableStateOf<Task?>(null)
    var pointer by mutableStateOf(Offset.Zero)
    var grab by mutableStateOf(Offset.Zero)
    var cardWidth by mutableStateOf(0)
    val columns = mutableStateMapOf<String, Rect>()
    /** Bounds of the cards currently on screen. */
    val cards = mutableStateMapOf<String, Rect>()

    val target: String?
        get() = task?.let { columns.entries.firstOrNull { (_, r) -> pointer.x in r.left..r.right }?.key }

    /** Insertion index in [column] (without the dragged card): before the first card whose middle is below the finger. */
    fun index(column: List<Task>): Int {
        val others = column.filter { it.id != task?.id }
        var lastKnown = -1
        others.forEachIndexed { i, t ->
            val r = cards[t.id] ?: return@forEachIndexed
            if (pointer.y < r.center.y) return i
            lastKnown = i
        }
        return if (lastKnown >= 0) lastKnown + 1 else if (others.isEmpty()) 0 else others.size
    }

    /** The move a drop right now would make, or null. */
    fun move(board: KanbanBoard): Pair<Task, KanbanMove>? {
        val t = task ?: return null
        val status = target ?: return null
        return kanbanMove(board, t, status, index(board.column(status)))?.let { t to it }
    }
}

private enum class Marker { NONE, ABOVE, BELOW }

@Composable
fun Kanban(
    board: KanbanBoard,
    data: AppData,
    stats: Map<String, SubtaskStats>,
    openTask: (String) -> Unit,
    onToggleSubtask: (Task) -> Unit = {},
    onMove: (Task, KanbanMove) -> Unit,
) {
    val drag = remember { DragState() }
    val row = rememberLazyListState()
    val haptics = LocalHapticFeedback.current
    var origin by remember { mutableStateOf(Offset.Zero) }
    var boardBounds by remember { mutableStateOf(Rect.Zero) }
    var showAllDone by remember { mutableStateOf(false) }
    val edge = with(LocalDensity.current) { 56.dp.toPx() }

    // While a card is held near the left or right edge, scroll the columns.
    LaunchedEffect(drag.task != null) {
        while (drag.task != null) {
            val x = drag.pointer.x
            when {
                x < boardBounds.left + edge -> row.scrollBy(-24f)
                x > boardBounds.right - edge -> row.scrollBy(24f)
            }
            delay(16)
        }
    }

    BoxWithConstraints(
        Modifier.fillMaxSize().onGloballyPositioned {
            origin = it.positionInRoot()
            boardBounds = it.boundsInRoot()
        },
    ) {
        // Wide screens show all three columns, phones about one and a bit.
        val columnWidth = if (maxWidth >= 720.dp) (maxWidth - 32.dp) / 3 else maxWidth * 0.82f
        LazyRow(state = row, contentPadding = PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(STATUSES, key = { it }) { status ->
                val cards = board.column(status)
                val visible = if (status == TaskStatus.DONE && !showAllDone) cards.take(DONE_VISIBLE) else cards
                val pending = if (drag.task != null && drag.target == status) drag.move(board) else null
                val highlighted = pending != null
                // Done is sorted by time: the marker only shows where the order is manual.
                val markerAt = if (pending != null && status != TaskStatus.DONE) drag.index(cards) else -1
                val others = cards.filter { it.id != drag.task?.id }
                Column(
                    Modifier.width(columnWidth).fillMaxHeight().padding(bottom = 8.dp)
                        .background(
                            if (highlighted) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainer,
                            RoundedCornerShape(14.dp),
                        )
                        .border(2.dp, if (highlighted) MaterialTheme.colorScheme.primary else androidx.compose.ui.graphics.Color.Transparent, RoundedCornerShape(14.dp))
                        .onGloballyPositioned { drag.columns[status] = it.boundsInRoot() },
                ) {
                    Row(Modifier.padding(start = 12.dp, end = 12.dp, top = 10.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        val extra = LocalExtraColors.current
                        Text(
                            statusLabel(status), style = MaterialTheme.typography.titleSmall,
                            color = when (status) { TaskStatus.IN_PROGRESS -> extra.warning; TaskStatus.DONE -> extra.success; else -> MaterialTheme.colorScheme.onSurface },
                        )
                        Spacer(Modifier.width(8.dp))
                        Text("${cards.size}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    LazyColumn(
                        Modifier.fillMaxWidth().weight(1f),
                        contentPadding = PaddingValues(start = 8.dp, end = 8.dp, bottom = 88.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        if (cards.isEmpty()) item {
                            Text(
                                if (drag.task != null) tr("Hier ablegen") else tr("Keine Karten"),
                                Modifier.fillMaxWidth().padding(vertical = 24.dp), style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                            )
                        }
                        items(visible, key = { it.id }) { t ->
                            val pos = others.indexOfFirst { it.id == t.id }
                            KanbanCard(
                                t, data, stats[t.id], openTask, onToggleSubtask,
                                onMove = { to, index -> kanbanMove(board, t, to, index)?.let { onMove(t, it) } },
                                index = cards.indexOf(t),
                                columnSize = cards.size,
                                marker = when {
                                    markerAt < 0 || pos < 0 -> Marker.NONE
                                    pos == markerAt -> Marker.ABOVE
                                    pos == others.lastIndex && markerAt == others.size -> Marker.BELOW
                                    else -> Marker.NONE
                                },
                                onBounds = { r -> if (r == null) drag.cards.remove(t.id) else drag.cards[t.id] = r },
                                dragging = drag.task?.id == t.id,
                                onDragStart = { cardTopLeft, width, at ->
                                    haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                    drag.task = t
                                    drag.grab = at
                                    drag.cardWidth = width
                                    drag.pointer = cardTopLeft + at
                                },
                                onDrag = { drag.pointer += it },
                                onDragEnd = {
                                    drag.move(board)?.let { (task, move) -> onMove(task, move) }
                                    drag.task = null
                                },
                                onDragCancel = { drag.task = null },
                            )
                        }
                        if (status == TaskStatus.DONE && cards.size > DONE_VISIBLE) item {
                            TextButton(onClick = { showAllDone = !showAllDone }) {
                                Text(if (showAllDone) tr("Weniger anzeigen") else tr("{n} ältere anzeigen", "n" to cards.size - DONE_VISIBLE))
                            }
                        }
                    }
                }
            }
        }

        // The card under the finger.
        drag.task?.let { t ->
            val width = with(LocalDensity.current) { drag.cardWidth.toDp() }
            Surface(
                Modifier
                    .offset { (drag.pointer - drag.grab - origin).let { IntOffset(it.x.roundToInt(), it.y.roundToInt()) } }
                    .width(width)
                    .shadow(8.dp, RoundedCornerShape(10.dp)),
                shape = RoundedCornerShape(10.dp),
                color = MaterialTheme.colorScheme.surfaceContainerLowest,
                border = androidx.compose.foundation.BorderStroke(2.dp, MaterialTheme.colorScheme.primary),
            ) {
                Text(t.title, Modifier.padding(12.dp), style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@Composable
private fun KanbanCard(
    task: Task,
    data: AppData,
    stats: SubtaskStats?,
    openTask: (String) -> Unit,
    onToggleSubtask: (Task) -> Unit,
    /** Status and insertion index (without this card). */
    onMove: (String, Int) -> Unit,
    index: Int,
    columnSize: Int,
    marker: Marker,
    onBounds: (Rect?) -> Unit,
    dragging: Boolean,
    onDragStart: (cardTopLeft: Offset, width: Int, at: Offset) -> Unit,
    onDrag: (Offset) -> Unit,
    onDragEnd: () -> Unit,
    onDragCancel: () -> Unit,
) {
    val extra = LocalExtraColors.current
    var menu by remember { mutableStateOf(false) }
    var unfolded by remember { mutableStateOf(false) }
    var topLeft by remember { mutableStateOf(Offset.Zero) }
    var width by remember { mutableStateOf(0) }
    val actions = buildList {
        if (!task.isDone) {
            if (index > 0) {
                add(tr("Ganz nach oben") to { onMove(task.status, 0) })
                add(tr("Eins nach oben") to { onMove(task.status, index - 1) })
            }
            if (index < columnSize - 1) {
                add(tr("Eins nach unten") to { onMove(task.status, index + 1) })
                add(tr("Ganz nach unten") to { onMove(task.status, columnSize) })
            }
        }
        // Into another column: at the end of its manual order.
        STATUSES.filter { it != task.status }.forEach { s -> add(tr("Nach „{status}“", "status" to statusLabel(s)) to { onMove(s, Int.MAX_VALUE) }) }
    }
    val bounds by rememberUpdatedState(onBounds)
    DisposableEffect(task.id) { onDispose { bounds(null) } }
    val markerColor = MaterialTheme.colorScheme.primary
    Surface(
        onClick = { openTask(task.id) },
        modifier = Modifier.fillMaxWidth()
            .drawWithContent {
                drawContent()
                if (marker != Marker.NONE) {
                    // In the gap between the cards, so the list does not jump while dragging.
                    val y = if (marker == Marker.ABOVE) -3.dp.toPx() else size.height + 3.dp.toPx()
                    drawLine(markerColor, Offset(0f, y), Offset(size.width, y), strokeWidth = 3.dp.toPx())
                }
            }
            .alpha(if (dragging) 0.35f else 1f)
            .onGloballyPositioned { topLeft = it.positionInRoot(); width = it.size.width; bounds(it.boundsInRoot()) }
            .semantics {
                customActions = actions.map { (label, run) -> CustomAccessibilityAction(label) { run(); true } }
            },
        shape = RoundedCornerShape(10.dp),
        color = MaterialTheme.colorScheme.surfaceContainerLowest,
        border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        // The gesture sits inside the clickable surface so it sees the press first; a plain tap
        // still reaches the surface and opens the task.
        val start by rememberUpdatedState(onDragStart)
        val move by rememberUpdatedState(onDrag)
        val end by rememberUpdatedState(onDragEnd)
        val cancel by rememberUpdatedState(onDragCancel)
        Column {
        Row(
            Modifier
                .pointerInput(task.id) {
                    detectDragGesturesAfterLongPress(
                        onDragStart = { start(topLeft, width, it) },
                        onDrag = { change, amount -> change.consume(); move(amount) },
                        onDragEnd = { end() },
                        onDragCancel = { cancel() },
                    )
                }
                .padding(top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.Top,
        ) {
            RoundCheck(
                task.isDone,
                { onMove(if (task.isDone) TaskStatus.OPEN else TaskStatus.DONE, Int.MAX_VALUE) },
                if (task.isDone) tr("„{title}“ wieder öffnen", "title" to task.title) else tr("„{title}“ erledigen", "title" to task.title),
                high = task.priority == 3,
            )
            // The first title line (21sp) is centred on the 48 dp circle and buttons.
            Column(Modifier.weight(1f).padding(top = 13.dp, bottom = 10.dp)) {
                Text(
                    task.title, style = MaterialTheme.typography.bodyLarge,
                    textDecoration = if (task.isDone) TextDecoration.LineThrough else null,
                    color = if (task.isDone) extra.subtle else MaterialTheme.colorScheme.onSurface,
                )
                FlowRow(Modifier.padding(top = 2.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    if (task.priority > 0) {
                        val color = when (task.priority) { 3 -> extra.danger; 2 -> extra.warning; else -> extra.info }
                        Icon(Icons.Outlined.Flag, tr("Priorität {n}", "n" to task.priority), Modifier.size(16.dp), tint = color)
                    }
                    val small = MaterialTheme.typography.bodySmall
                    task.dueDate?.let {
                        val overdue = it < data.today && !task.isDone
                        Text(describeDay(it, data.today) + (task.dueTime?.let { t -> ", $t" } ?: ""), style = small, color = if (overdue) extra.danger else MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    data.fileCounts[task.id]?.let { CountMark(Icons.Outlined.AttachFile, it, tr("{n} Anhänge", "n" to it)) }
                    data.commentsByTask[task.id]?.let { CountMark(Icons.Outlined.ChatBubbleOutline, it.size, if (it.size == 1) tr("1 Kommentar") else tr("{n} Kommentare", "n" to it.size)) }
                    task.labelIds.mapNotNull { data.labelsById[it] }.forEach { l -> LabelChip(l.name, l.color) }
                }
            }
            if (stats != null && stats.total > 0) Box(Modifier.padding(top = 4.dp)) { SubtaskChip(task, stats, unfolded) { unfolded = !unfolded } }
            task.assigneeId?.let { UserAvatar(it, data.userName(it), data.usersById[it]?.avatar, 24.dp, Modifier.padding(top = 12.dp)) }
            if (task.status == TaskStatus.OPEN) {
                IconButton(onClick = { onMove(TaskStatus.IN_PROGRESS, Int.MAX_VALUE) }) {
                    Icon(Icons.Outlined.PlayArrow, tr("„{title}“ starten (In Arbeit)", "title" to task.title), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Box {
                IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreVert, tr("„{title}“ verschieben", "title" to task.title)) }
                DropdownMenu(menu, { menu = false }) {
                    actions.forEach { (label, run) ->
                        DropdownMenuItem(text = { Text(label) }, onClick = { menu = false; run() })
                    }
                }
            }
        }
        if (unfolded) SubtaskList(subtasksOf(data.tasks, task.id), { openTask(task.id) }, onToggleSubtask, startPadding = 8)
        }
    }
}

/** A symbol with a number: attachments or comments of a card. */
@Composable
private fun CountMark(icon: androidx.compose.ui.graphics.vector.ImageVector, count: Int, says: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, says, Modifier.padding(end = 2.dp).size(14.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        Text("$count", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
