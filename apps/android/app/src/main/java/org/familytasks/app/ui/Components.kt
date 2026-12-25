package org.familytasks.app.ui

// Building blocks shared by the screens: task row, postpone menu, pickers, segmented control.

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animate
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Redo
import androidx.compose.material.icons.outlined.ArrowDropDown
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.EditCalendar
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.PersonAddAlt
import androidx.compose.material.icons.outlined.Repeat
import androidx.compose.material.icons.outlined.Replay
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.launch
import org.familytasks.app.core.PostponeTarget
import org.familytasks.app.core.skipDate
import org.familytasks.app.core.SubtaskStats
import org.familytasks.app.core.Task
import org.familytasks.app.core.describeDay
import org.familytasks.app.core.describeRecurrence
import org.familytasks.app.core.postponeDate
import org.familytasks.app.core.postponeLabels
import org.familytasks.app.core.subtasksOf
import org.familytasks.wearlink.tr

@Composable
fun SectionHeader(text: String, count: Int? = null, color: androidx.compose.ui.graphics.Color = MaterialTheme.colorScheme.onSurface, help: String? = null) {
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 20.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, style = MaterialTheme.typography.titleMedium, color = color)
        if (count != null) {
            Spacer(Modifier.width(8.dp))
            Text("$count", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (help != null) {
            Spacer(Modifier.weight(1f))
            HelpHint(help)
        }
    }
}

@Composable
fun EmptyHint(text: String) {
    Text(text, Modifier.padding(horizontal = 16.dp, vertical = 8.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

/**
 * One task in a list: checkbox, title (wrapped, never cut, D-096), meta line, "1/3" to unfold the
 * subtasks and "Übernehmen" for unassigned tasks in shared projects (D-098). Swiping right ticks off,
 * swiping left opens the postpone menu (D-105); on a done task it deletes, with "Rückgängig" (D-150, D-154).
 */
@Composable
fun TaskRow(
    task: Task,
    data: AppData,
    me: String,
    stats: SubtaskStats?,
    showDate: Boolean,
    onOpen: () -> Unit,
    onToggle: () -> Unit,
    onPostpone: (PostponeTarget) -> Unit,
    showTopic: Boolean = true,
    onTake: (() -> Unit)? = null,
    onToggleSubtask: (Task) -> Unit = {},
    onDelete: (() -> Unit)? = null,
    selected: Boolean = false,
    onLongPress: (() -> Unit)? = null,
) {
    val extra = LocalExtraColors.current
    var unfolded by remember { mutableStateOf(false) }
    var postponing by remember { mutableStateOf(false) }
    // Swipe like in the web (D-098, D-105): right ticks off (or reopens), left opens the postpone menu.
    // The row follows the finger up to SWIPE_MAX; past SWIPE_TRIGGER the background takes the action's
    // colour and letting go triggers it.
    var dx by remember { mutableFloatStateOf(0f) }
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    val density = LocalDensity.current
    val trigger = with(density) { SWIPE_TRIGGER.dp.toPx() }
    val max = with(density) { SWIPE_MAX.dp.toPx() }
    val left = leftSwipe(task)
    val canPostpone = left == LeftSwipe.POSTPONE
    val canDelete = left == LeftSwipe.DELETE && onDelete != null
    val canSwipeLeft = canPostpone || canDelete
    // Stripe in the project colour on the left edge of the card (design B, D-106).
    val stripe = topicColor(task.topicId?.let { data.topicsById[it] }) ?: MaterialTheme.colorScheme.outlineVariant
    val settle = { scope.launch { animate(dx, 0f) { v, _ -> dx = v } } }
    Column {
    Box(Modifier.fillMaxWidth()) {
    if (dx != 0f) SwipeBackground(right = dx > 0, armed = abs(dx) >= trigger, done = task.isDone, Modifier.matchParentSize())
    Row(
        Modifier.fillMaxWidth()
            .offset { IntOffset(dx.roundToInt(), 0) }
            .then(if (dx != 0f) Modifier.background(cardColor()) else Modifier)
            .drawBehind { drawRect(stripe, size = Size(STRIPE_WIDTH.dp.toPx(), size.height)) }
            .pointerInput(task.id, canPostpone, canDelete) {
                detectHorizontalDragGestures(
                    onDragEnd = {
                        val v = dx
                        settle()
                        if (v >= trigger) onToggle()
                        else if (v <= -trigger && canPostpone) postponing = true
                        else if (v <= -trigger && canDelete) onDelete?.invoke()
                    },
                    onDragCancel = { settle() },
                ) { change, amount ->
                    change.consume()
                    val before = abs(dx) >= trigger
                    dx = (dx + amount).coerceIn(if (canSwipeLeft) -max else 0f, max)
                    if (!before && abs(dx) >= trigger) haptic.performHapticFeedback(HapticFeedbackType.SegmentTick)
                }
            }
            .then(if (selected) Modifier.background(MaterialTheme.colorScheme.primary.copy(alpha = 0.14f)) else Modifier)
            // A long press picks the row for the selection bar (D-163).
            .combinedClickable(
                onClick = onOpen,
                onLongClick = onLongPress?.let { { haptic.performHapticFeedback(HapticFeedbackType.LongPress); it() } },
                onLongClickLabel = onLongPress?.let { tr("Auswählen") },
            )
            .semantics {
                if (selected) stateDescription = tr("ausgewählt")
                if (canPostpone) customActions = listOf(CustomAccessibilityAction(tr("Verschieben")) { postponing = true; true })
                else if (canDelete) customActions = listOf(CustomAccessibilityAction(tr("Löschen")) { onDelete?.invoke(); true })
            }
            .padding(start = (STRIPE_WIDTH + 2).dp, end = 4.dp, top = 2.dp, bottom = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RoundCheck(task.isDone, onToggle, if (task.isDone) tr("„{title}“ wieder öffnen", "title" to task.title) else tr("„{title}“ erledigen", "title" to task.title), high = task.priority == 3)
        Column(Modifier.weight(1f).padding(vertical = 6.dp)) {
            Text(
                task.title,
                style = MaterialTheme.typography.bodyLarge,
                color = if (task.isDone) extra.subtle else MaterialTheme.colorScheme.onSurface,
                textDecoration = if (task.isDone) TextDecoration.LineThrough else null,
            )
            val meta = buildList {
                val overdue = task.dueDate != null && task.dueDate < data.today && !task.isDone
                if (showDate && task.dueDate != null) add(MetaItem(describeDay(task.dueDate, data.today), if (overdue) extra.danger else null))
                task.dueTime?.let { add(MetaItem(it, icon = Icons.Outlined.Schedule)) }
                if (task.status == "in_progress") add(MetaItem(tr("in Arbeit"), extra.info))
                if (showTopic) task.topicId?.let { id -> data.topicsById[id]?.let { add(MetaItem(it.name, icon = topicIconVector(it.icon))) } }
                if (task.assigneeId != null && task.assigneeId != me) add(MetaItem(tr("an {name}", "name" to data.userName(task.assigneeId)), extra.info, person = task.assigneeId))
                if (task.assigneeId == me && task.creatorId != me) add(MetaItem(tr("von {name}", "name" to data.userName(task.creatorId))))
                data.fileCounts[task.id]?.let { add(MetaItem("$it", icon = Icons.Outlined.AttachFile, says = tr("{n} Anhänge", "n" to it))) }
                data.commentsByTask[task.id]?.let { add(MetaItem("${it.size}", icon = Icons.Outlined.ChatBubbleOutline, says = if (it.size == 1) tr("1 Kommentar") else tr("{n} Kommentare", "n" to it.size))) }
                if (task.postponeCount > 0) add(MetaItem(tr("{n}× verschoben", "n" to task.postponeCount), if (task.postponeCount >= 3) extra.warning else null))
            }
            val labels = task.labelIds.mapNotNull { data.labelsById[it] }
            if (labels.isNotEmpty() || meta.isNotEmpty() || task.priority > 0 || task.recurrence != null) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(2.dp),
                    itemVerticalAlignment = Alignment.CenterVertically,
                ) {
                    if (task.priority > 0) {
                        val color = when (task.priority) { 3 -> extra.danger; 2 -> extra.warning; else -> extra.info }
                        Icon(Icons.Outlined.Flag, tr("Priorität {n}", "n" to task.priority), Modifier.size(16.dp), tint = color)
                    }
                    if (task.recurrence != null) {
                        Icon(Icons.Outlined.Repeat, describeRecurrence(task.recurrence), Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    meta.forEach { m ->
                        val tint = m.color ?: MaterialTheme.colorScheme.onSurfaceVariant
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            m.icon?.let { Icon(it, m.says, Modifier.padding(end = 3.dp).size(14.dp), tint = tint) }
                            m.person?.let { UserAvatar(it, data.userName(it), data.usersById[it]?.avatar, 16.dp, Modifier.padding(end = 4.dp)) }
                            Text(m.text, style = MaterialTheme.typography.bodyMedium, color = tint)
                        }
                    }
                    labels.forEach { LabelChip(it.name, it.color) }
                }
            }
        }
        if (stats != null && stats.total > 0) SubtaskChip(task, stats, unfolded) { unfolded = !unfolded }
        if (onTake != null && canTake(task, data)) {
            IconButton(onClick = onTake) { Icon(Icons.Outlined.PersonAddAlt, tr("„{title}“ übernehmen", "title" to task.title), tint = MaterialTheme.colorScheme.primary) }
        }
    }
    Box(Modifier.align(Alignment.CenterEnd).size(48.dp)) { PostponeMenu(task, data.today, postponing, { postponing = false }, onPostpone) }
    }
    if (unfolded) SubtaskList(subtasksOf(data.tasks, task.id), onOpen, onToggleSubtask)
    }
}

enum class LeftSwipe { POSTPONE, DELETE }

/** What swiping left does: postpone an open task, delete a done one if allowed (D-150). */
fun leftSwipe(task: Task): LeftSwipe? = when {
    !task.isDone -> LeftSwipe.POSTPONE
    task.access == "full" -> LeftSwipe.DELETE
    else -> null
}

/** Open, nobody responsible, in a shared project I may edit: one tap makes it mine (D-098). */
fun canTake(task: Task, data: AppData): Boolean =
    !task.isDone && task.assigneeId == null && task.access == "full" && task.topicId?.let { data.topicsById[it]?.shared } == true

/** "1/3" with a chevron: unfolds the subtasks under a row or a Kanban card. */
@Composable
fun SubtaskChip(task: Task, stats: SubtaskStats, open: Boolean, onToggle: () -> Unit) {
    AssistChip(
        onClick = onToggle,
        label = { Text("${stats.done}/${stats.total}") },
        trailingIcon = { Icon(if (open) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, null, Modifier.size(AssistChipDefaults.IconSize)) },
        modifier = Modifier.padding(horizontal = 4.dp).semantics {
            contentDescription = tr("Unteraufgaben von „{title}“, {done} von {total} erledigt", "title" to task.title, "done" to stats.done, "total" to stats.total)
        },
    )
}

/** Subtasks unfolded in place: tick them off without opening the task; the title opens the task. */
@Composable
fun SubtaskList(subtasks: List<Task>, onOpen: () -> Unit, onToggle: (Task) -> Unit, startPadding: Int = 40) {
    Column(Modifier.fillMaxWidth().padding(start = startPadding.dp, end = 8.dp, bottom = 4.dp)) {
        subtasks.forEach { s ->
            Row(Modifier.fillMaxWidth().clickable(onClick = onOpen), verticalAlignment = Alignment.CenterVertically) {
                RoundCheck(s.isDone, { onToggle(s) }, if (s.isDone) tr("„{title}“ wieder öffnen", "title" to s.title) else tr("„{title}“ erledigen", "title" to s.title), size = 18.dp)
                Text(
                    s.title, style = MaterialTheme.typography.bodyMedium,
                    color = if (s.isDone) LocalExtraColors.current.subtle else MaterialTheme.colorScheme.onSurface,
                    textDecoration = if (s.isDone) TextDecoration.LineThrough else null,
                )
            }
        }
    }
}

private data class MetaItem(val text: String, val color: androidx.compose.ui.graphics.Color? = null, val icon: androidx.compose.ui.graphics.vector.ImageVector? = null, val person: String? = null, val says: String? = null)

/** A label as a small chip in its colour, as in the web client. */
@Composable
fun LabelChip(name: String, hex: String?) {
    val color = hex?.let { shownColor(it) } ?: MaterialTheme.colorScheme.onSurfaceVariant
    Text(
        name, Modifier.clip(RoundedCornerShape(50)).background(color.copy(alpha = 0.16f)).padding(horizontal = 8.dp, vertical = 1.dp),
        style = MaterialTheme.typography.labelSmall, color = color, maxLines = 1, overflow = TextOverflow.Ellipsis,
    )
}

private const val STRIPE_WIDTH = 4
private const val SWIPE_TRIGGER = 80
private const val SWIPE_MAX = 160

/** What shows behind a row while it is swiped; grey until far enough, then in the action's colour. */
@Composable
private fun SwipeBackground(right: Boolean, armed: Boolean, done: Boolean, modifier: Modifier) {
    // Left on a done task deletes (D-150).
    val deleting = !right && done
    val bg = when {
        !armed -> MaterialTheme.colorScheme.surfaceVariant
        right -> LocalExtraColors.current.success
        deleting -> LocalExtraColors.current.danger
        else -> MaterialTheme.colorScheme.primary
    }
    val fg = if (armed) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant
    Row(
        modifier.background(bg).padding(horizontal = 16.dp),
        horizontalArrangement = if (right) Arrangement.Start else Arrangement.End,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (right) {
            Icon(if (done) Icons.Outlined.Replay else Icons.Outlined.Check, null, Modifier.size(18.dp), tint = fg)
            Spacer(Modifier.width(8.dp))
            Text(if (done) tr("Wieder öffnen") else tr("Erledigt"), color = fg, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
        } else {
            Text(if (deleting) tr("Löschen") else tr("Verschieben"), color = fg, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.width(8.dp))
            Icon(if (deleting) Icons.Outlined.Delete else Icons.Outlined.EditCalendar, null, Modifier.size(18.dp), tint = fg)
        }
    }
}

/** "Verschieben" as a button with its menu; used in the task detail. */
@Composable
fun PostponeButton(task: Task, today: String, onPostpone: (PostponeTarget) -> Unit, asText: Boolean = false) {
    var open by remember { mutableStateOf(false) }
    Box {
        if (asText) {
            TextButton(onClick = { open = true }) {
                Icon(Icons.AutoMirrored.Outlined.Redo, null, Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(tr("Verschieben"))
            }
        } else {
            IconButton(onClick = { open = true }) { Icon(Icons.Outlined.EditCalendar, tr("„{title}“ verschieben", "title" to task.title)) }
        }
        PostponeMenu(task, today, open, { open = false }, onPostpone)
    }
}

/** The postpone menu: one tap to tomorrow, next week or a chosen date (D-053). */
@Composable
fun PostponeMenu(task: Task, today: String, open: Boolean, onDismiss: () -> Unit, onPostpone: (PostponeTarget) -> Unit) {
    var picking by remember { mutableStateOf(false) }
    val labels = postponeLabels(task.dueDate, today)
    DropdownMenu(expanded = open, onDismissRequest = onDismiss) {
        for ((label, target) in listOf(labels.tomorrow to PostponeTarget.Tomorrow, labels.nextWeek to PostponeTarget.NextWeek)) {
            DropdownMenuItem(
                text = { Text("$label  ·  ${describeDay(postponeDate(target, task.dueDate, today), today)}") },
                onClick = { onDismiss(); onPostpone(target) },
            )
        }
        if (!task.isDone) skipDate(task, today)?.let { next ->
            DropdownMenuItem(
                text = { Text("${tr("Termin überspringen")}  ·  ${describeDay(next, today)}") },
                onClick = { onDismiss(); onPostpone(PostponeTarget.Skip) },
            )
        }
        HorizontalDivider()
        DropdownMenuItem(text = { Text(tr("Datum wählen …")) }, onClick = { onDismiss(); picking = true })
    }
    if (picking) {
        DatePickDialog(initial = task.dueDate, onDismiss = { picking = false }) { date ->
            picking = false
            if (date != null && date != task.dueDate) onPostpone(PostponeTarget.OnDate(date))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DatePickDialog(initial: String?, onDismiss: () -> Unit, allowClear: Boolean = false, onPick: (String?) -> Unit) {
    val state = rememberDatePickerState(
        initialSelectedDateMillis = (initial?.let(LocalDate::parse) ?: LocalDate.now()).atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli(),
    )
    DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(onClick = {
                onPick(state.selectedDateMillis?.let { Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString() })
            }) { Text("OK") }
        },
        dismissButton = {
            Row {
                if (allowClear) TextButton(onClick = { onPick(null) }) { Text(tr("Ohne Datum")) }
                TextButton(onClick = onDismiss) { Text(tr("Abbrechen")) }
            }
        },
    ) { DatePicker(state = state) }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TimePickDialog(initial: String?, onDismiss: () -> Unit, allowClear: Boolean = false, onPick: (String?) -> Unit) {
    val (h, m) = (initial ?: "09:00").split(":").map { it.toInt() }
    val state = rememberTimePickerState(initialHour = h, initialMinute = m, is24Hour = true)
    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = { TextButton(onClick = { onPick("%02d:%02d".format(state.hour, state.minute)) }) { Text("OK") } },
        dismissButton = {
            Row {
                if (allowClear) TextButton(onClick = { onPick(null) }) { Text(tr("Ganztägig")) }
                TextButton(onClick = onDismiss) { Text(tr("Abbrechen")) }
            }
        },
        icon = { Icon(Icons.Outlined.Schedule, null) },
        text = { TimePicker(state = state) },
    )
}

/**
 * A switch between a few views or values: a track with the chosen option lifted, as in the web
 * client (D-190). compact: less room at the sides, so four short labels fit on a phone.
 */
@Composable
fun <T> Segmented(options: List<Pair<T, String>>, selected: T, onSelect: (T) -> Unit, modifier: Modifier = Modifier, compact: Boolean = false) {
    val colors = MaterialTheme.colorScheme
    val lifted = if (LocalDarkTheme.current) colors.secondaryContainer else colors.surfaceContainerLowest
    Row(
        modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(colors.surfaceContainer)
            .border(1.dp, colors.outlineVariant, RoundedCornerShape(12.dp)).padding(3.dp).selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        options.forEach { (value, label) ->
            val active = value == selected
            val fill by animateColorAsState(if (active) lifted else lifted.copy(alpha = 0f), label = "segment")
            Box(
                Modifier.weight(1f).heightIn(min = 42.dp)
                    .then(if (active) Modifier.shadow(1.dp, RoundedCornerShape(9.dp)) else Modifier)
                    .clip(RoundedCornerShape(9.dp)).background(fill)
                    .selectable(active, role = Role.RadioButton) { onSelect(value) }
                    .padding(horizontal = if (compact) 2.dp else 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    label, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.labelLarge,
                    color = if (active) colors.onSurface else colors.onSurfaceVariant,
                )
            }
        }
    }
}

/**
 * A labelled, clickable value (opens a picker or menu). Framed like a text field with an icon on
 * the right, so it is clear that it can be tapped (D-108). [trailing] sits next to the frame.
 */
@Composable
fun ValueRow(
    label: String,
    value: String,
    enabled: Boolean = true,
    icon: androidx.compose.ui.graphics.vector.ImageVector = Icons.Outlined.ArrowDropDown,
    onClick: () -> Unit,
    trailing: @Composable (() -> Unit)? = null,
) {
    val shape = androidx.compose.material3.OutlinedTextFieldDefaults.shape
    val border = if (enabled) MaterialTheme.colorScheme.outline else MaterialTheme.colorScheme.outlineVariant
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Row(
            Modifier.weight(1f).clip(shape).border(1.dp, border, shape).clickable(enabled = enabled, onClick = onClick)
                .padding(start = 16.dp, end = 12.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(value, style = MaterialTheme.typography.bodyLarge, color = if (enabled) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (enabled) Icon(icon, null, Modifier.size(22.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        trailing?.invoke()
    }
}

/** Dropdown chooser over ValueRow. */
@Composable
fun <T> ChoiceRow(label: String, options: List<Pair<T, String>>, selected: T, enabled: Boolean = true, help: String? = null, onSelect: (T) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        ValueRow(label, options.firstOrNull { it.first == selected }?.second ?: "–", enabled, onClick = { open = true }, trailing = help?.let { { HelpHint(it) } })
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            options.forEach { (value, text) -> DropdownMenuItem(text = { Text(text) }, onClick = { open = false; onSelect(value) }) }
        }
    }
}
