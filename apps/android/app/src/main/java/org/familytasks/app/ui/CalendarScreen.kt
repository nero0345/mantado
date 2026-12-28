package org.familytasks.app.ui

// Calendar as an overview, not a diary (D-093): the day is a list, week and three weeks are
// grids of seven narrow columns with every task of a day. A time is a hint, so there is no hour grid.
// "Alle" shows everything I can see, "Meine" what I do myself. "7 Tage" starts with the chosen day
// (usually today), as a grid or a list (D-101); the title opens a date picker to jump anywhere.

import android.content.Context
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.outlined.ViewList
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.intl.LocaleList
import androidx.compose.ui.text.style.Hyphens
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.temporal.IsoFields
import org.familytasks.app.core.CalendarMode
import org.familytasks.app.core.CalendarScope
import org.familytasks.app.core.Task
import org.familytasks.app.core.WEEKDAY_SHORT
import org.familytasks.app.core.addDays
import org.familytasks.app.core.calendarWeeks
import org.familytasks.app.core.daysFrom
import org.familytasks.app.core.describeDay
import org.familytasks.app.core.parseDate
import org.familytasks.app.core.periodRange
import org.familytasks.app.core.shiftPeriod
import org.familytasks.app.core.subtaskStats
import org.familytasks.app.core.tasksByDate
import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.Lang
import org.familytasks.wearlink.tr

/** New task from the calendar: date, optionally a time. */
data class CalendarDraft(val date: String, val time: String?)

/** Calendar state lives in AppRoot, so the add button there knows the shown date. Mode and scope are remembered per device. */
class CalendarState(private val prefs: android.content.SharedPreferences, today: String) {
    var mode by mutableStateOf(runCatching { CalendarMode.valueOf(prefs.getString("calendar_mode", "WEEK")!!) }.getOrDefault(CalendarMode.WEEK))
        private set
    var scope by mutableStateOf(if (prefs.getString("calendar_scope", "ALL") == "MINE") CalendarScope.MINE else CalendarScope.ALL)
        private set
    var date by mutableStateOf(today)
    var draft by mutableStateOf<CalendarDraft?>(null)
    /** "7 Tage" as a list per day instead of the grid (D-101). */
    var daysAsList by mutableStateOf(prefs.getBoolean("calendar_days7_list", false))
        private set

    fun toggleDaysLayout() {
        daysAsList = !daysAsList
        prefs.edit().putBoolean("calendar_days7_list", daysAsList).apply()
    }

    /** Switching to "7 Tage" while the shown period contains today starts with today. */
    fun switchMode(mode: CalendarMode, today: String) {
        val (from, to) = periodRange(date, this.mode)
        show(mode, if (mode == CalendarMode.DAYS7 && today in from..to) today else date)
    }

    fun show(mode: CalendarMode, date: String = this.date) {
        this.mode = mode
        this.date = date
        prefs.edit().putString("calendar_mode", mode.name).apply()
    }

    fun changeScope(scope: CalendarScope) {
        this.scope = scope
        prefs.edit().putString("calendar_scope", scope.name).apply()
    }

    /** Add button: on the shown day in the day view, otherwise today or the first shown day after it. */
    fun newDraft(today: String) {
        val (from, to) = periodRange(date, mode)
        draft = CalendarDraft(if (mode == CalendarMode.DAY) date else if (today in from..to) today else from, null)
    }

    companion object {
        fun prefs(context: Context) = context.getSharedPreferences("ui", Context.MODE_PRIVATE)
    }
}

// Getters: the language can change while the process lives on (D-115).
private val DAY_TITLE get() = datePattern("EEEE, d. MMMM yyyy", "EEEE d MMMM yyyy")
private val SHORT_DAY get() = datePattern("d. MMM", "d MMM")
private val WEEKDAY_LONG get() = datePattern("EEEE", "EEEE")

fun periodTitle(date: String, mode: CalendarMode): String {
    val d = parseDate(date)
    return when (mode) {
        CalendarMode.DAY -> DAY_TITLE.format(d)
        CalendarMode.DAYS7 -> {
            val (from, to) = periodRange(date, mode).let { parseDate(it.first) to parseDate(it.second) }
            // "5.–11. Dez." within a month, otherwise "29. Dez. – 4. Jan."
            if (from.month == to.month) "${from.dayOfMonth}${if (I18n.lang == Lang.DE) "." else ""}–${SHORT_DAY.format(to)}" else "${SHORT_DAY.format(from)} – ${SHORT_DAY.format(to)}"
        }
        else -> {
            val (from, to) = periodRange(date, mode).let { parseDate(it.first) to parseDate(it.second) }
            val kwFrom = from.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR)
            val kw = if (mode == CalendarMode.WEEK) tr("KW {n}", "n" to kwFrom) else tr("KW {from}–{to}", "from" to kwFrom, "to" to to.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR))
            "$kw · ${SHORT_DAY.format(from)} – ${SHORT_DAY.format(to)}"
        }
    }
}

/** Today, tomorrow and yesterday by name, other days by weekday. */
private fun isNear(date: String, today: String) = date == today || date == addDays(today, 1) || date == addDays(today, -1)

private fun dayName(date: String, today: String): String =
    if (isNear(date, today)) describeDay(date, today) else WEEKDAY_LONG.format(parseDate(date))

@Composable
fun CalendarScreen(vm: AppViewModel, data: AppData, me: String, state: CalendarState, openTask: (String) -> Unit) {
    val (from, to) = periodRange(state.date, state.mode)
    val byDate = remember(data.activeTasks, from, to, me, state.scope) { tasksByDate(data.activeTasks, from, to, me, state.scope) }
    var dragged by remember { mutableStateOf(0f) }
    var jumping by remember { mutableStateOf(false) }
    val swipe = Modifier.pointerInput(state.mode, state.date) {
        detectHorizontalDragGestures(
            onDragStart = { dragged = 0f },
            onDragEnd = {
                if (dragged > 120) state.show(state.mode, shiftPeriod(state.date, state.mode, -1))
                if (dragged < -120) state.show(state.mode, shiftPeriod(state.date, state.mode, 1))
            },
        ) { _, amount -> dragged += amount }
    }

    Column(Modifier.fillMaxSize()) {
        TopSpacer()
        Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = { state.show(state.mode, shiftPeriod(state.date, state.mode, -1)) }) {
                Icon(Icons.AutoMirrored.Outlined.KeyboardArrowLeft, tr("Zurück"))
            }
            OutlinedButton(onClick = { state.show(state.mode, data.today) }, contentPadding = PaddingValues(horizontal = 12.dp)) { Text(tr("Heute")) }
            IconButton(onClick = { state.show(state.mode, shiftPeriod(state.date, state.mode, 1)) }) {
                Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, tr("Weiter"))
            }
            TextButton(onClick = { jumping = true }, Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 8.dp)) {
                Text(periodTitle(state.date, state.mode), Modifier.weight(1f, fill = false), style = MaterialTheme.typography.titleSmall, maxLines = 2)
                Spacer(Modifier.width(6.dp))
                Icon(Icons.Outlined.CalendarMonth, tr("Zu einem Datum springen"), Modifier.size(18.dp))
            }
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Segmented(
                listOf(CalendarMode.DAY to tr("Tag"), CalendarMode.DAYS7 to tr("7 Tage"), CalendarMode.WEEK to tr("Woche"), CalendarMode.WEEKS3 to tr("3 Wo."))
                    .map { (mode, label) -> mode to label.replaceFirstChar { it.titlecase(I18n.locale) } },
                state.mode, { state.switchMode(it, data.today) }, Modifier.weight(1f), compact = true,
            )
            if (state.mode == CalendarMode.DAYS7) {
                IconButton(onClick = { state.toggleDaysLayout() }) {
                    if (state.daysAsList) Icon(Icons.Outlined.GridView, tr("Als Raster zeigen")) else Icon(Icons.AutoMirrored.Outlined.ViewList, tr("Als Liste zeigen"))
                }
            } else Spacer(Modifier.width(8.dp))
            FilterChip(
                state.scope == CalendarScope.MINE,
                { state.changeScope(if (state.scope == CalendarScope.MINE) CalendarScope.ALL else CalendarScope.MINE) },
                label = { Text(tr("Meine")) },
            )
        }
        Box(Modifier.weight(1f).then(swipe)) {
            when {
                state.mode == CalendarMode.DAY || state.mode == CalendarMode.DAYS7 && state.daysAsList -> DayList(
                    vm, data, me, if (state.mode == CalendarMode.DAY) listOf(state.date) else daysFrom(state.date, 7), byDate, openTask,
                ) { state.draft = CalendarDraft(it, null) }
                else -> WeeksGrid(
                    data, calendarWeeks(state.date, state.mode), byDate, openTask,
                    onDay = { state.show(CalendarMode.DAY, it) },
                ) { state.draft = CalendarDraft(it, null) }
            }
        }
    }

    if (jumping) DatePickDialog(state.date, onDismiss = { jumping = false }) { picked ->
        jumping = false
        if (picked != null) state.show(state.mode, picked)
    }

    state.draft?.let { draft ->
        CalendarCreateDialog(draft, data, me, vm.app.session.current?.me?.timezone ?: "Europe/Berlin", onDismiss = { state.draft = null }, onOpen = { state.draft = null; openTask(it.id) }) { title, time ->
            state.draft = null
            vm.launch {
                val task = vm.repo.createTask(title, dueDate = draft.date, dueTime = time)
                openTask(task.id)
            }
        }
    }
}

// ---------------------------------------------------------------- day

/** The day view, and "7 Tage" as a list: each day's tasks as a normal list, without times on a grid (D-093, D-101). */
@Composable
private fun DayList(
    vm: AppViewModel,
    data: AppData,
    me: String,
    days: List<String>,
    byDate: Map<String, List<Task>>,
    openTask: (String) -> Unit,
    onCreate: (String) -> Unit,
) {
    val stats = remember(data.tasks) { subtaskStats(data.tasks) }
    LazyColumn(contentPadding = PaddingValues(bottom = 96.dp)) {
      for (date in days) {
        val tasks = byDate[date].orEmpty()
        item(key = "head-$date") {
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    dayName(date, data.today), style = MaterialTheme.typography.titleMedium,
                    color = if (date == data.today) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                )
                Text("  " + SHORT_DAY.format(parseDate(date)), Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                IconButton(onClick = { onCreate(date) }) { Icon(Icons.Outlined.Add, tr("Aufgabe am {date} anlegen", "date" to SHORT_DAY.format(parseDate(date)))) }
            }
        }
        if (tasks.isEmpty()) item(key = "empty-$date") {
            Text(tr("Nichts geplant."), Modifier.padding(start = 16.dp, bottom = 4.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        itemsIndexed(tasks, key = { _, t -> t.id }) { i, t -> TaskItem(t, vm, data, me, stats, showDate = false, openTask, index = i, count = tasks.size, modifier = Modifier.animateItem()) }
      }
    }
}

// ---------------------------------------------------------------- weeks

private val CELL_TEXT = TextStyle(fontSize = 10.sp, lineHeight = 12.sp, hyphens = Hyphens.Auto, localeList = LocaleList("de"))

/**
 * Week and three weeks as a grid of seven narrow columns (D-093): every task of a day, the
 * title wrapped with hyphenation, the time as a small line above it. A row grows with its fullest day.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun WeeksGrid(
    data: AppData,
    weeks: List<List<String>>,
    byDate: Map<String, List<Task>>,
    openTask: (String) -> Unit,
    onDay: (String) -> Unit,
    onCreate: (String) -> Unit,
) {
    val line = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val rowMin = ((maxHeight - 72.dp) / weeks.size).coerceAtLeast(96.dp)
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 2.dp)) {
            Row(Modifier.fillMaxWidth()) {
                // From the first row: "7 Tage" does not start on Monday.
                weeks.first().map { tr(WEEKDAY_SHORT[parseDate(it).dayOfWeek.value - 1]) }.forEach {
                    Text(
                        it, Modifier.weight(1f).padding(vertical = 4.dp), textAlign = TextAlign.Center,
                        style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            for (week in weeks) {
                Row(Modifier.fillMaxWidth().heightIn(min = rowMin).height(IntrinsicSize.Min)) {
                    for (d in week) {
                        val past = d < data.today
                        Column(
                            Modifier.weight(1f).fillMaxHeight()
                                .border(0.5.dp, line)
                                .background(if (past) MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f) else Color.Transparent)
                                .combinedClickable(onClick = { onDay(d) }, onLongClick = { onCreate(d) }, onClickLabel = tr("Tag öffnen"), onLongClickLabel = tr("Aufgabe anlegen"))
                                .padding(2.dp),
                        ) {
                            val today = d == data.today
                            Box(
                                Modifier.size(20.dp).background(if (today) MaterialTheme.colorScheme.primary else Color.Transparent, CircleShape),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    "${parseDate(d).dayOfMonth}", fontSize = 11.sp, fontWeight = if (today) FontWeight.Bold else FontWeight.Medium,
                                    color = when {
                                        today -> MaterialTheme.colorScheme.onPrimary
                                        past -> MaterialTheme.colorScheme.onSurfaceVariant
                                        else -> MaterialTheme.colorScheme.onSurface
                                    },
                                )
                            }
                            byDate[d].orEmpty().forEach { t -> CellTask(t, data) { openTask(t.id) } }
                        }
                    }
                }
            }
            Text(
                tr("Tippen öffnet den Tag, langes Drücken legt dort eine Aufgabe an."),
                // The plus button lies over the right end.
                Modifier.padding(start = 12.dp, top = 12.dp, end = 88.dp, bottom = 96.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun CellTask(task: Task, data: AppData, onClick: () -> Unit) {
    val color = topicColor(data.topicsById[task.topicId]) ?: MaterialTheme.colorScheme.primary
    val strike = if (task.isDone) TextDecoration.LineThrough else null
    Row(
        Modifier.fillMaxWidth().padding(top = 2.dp).height(IntrinsicSize.Min).alpha(if (task.isDone) 0.55f else 1f)
            .background(color.copy(alpha = 0.18f), RoundedCornerShape(3.dp))
            .clickable(onClickLabel = tr("Aufgabe öffnen"), onClick = onClick),
    ) {
        Box(Modifier.width(2.dp).fillMaxHeight().background(color, RoundedCornerShape(topStart = 3.dp, bottomStart = 3.dp)))
        Column(Modifier.padding(horizontal = 2.dp, vertical = 1.dp)) {
            task.dueTime?.let { Text(it, style = CELL_TEXT.copy(fontSize = 9.sp, lineHeight = 11.sp), color = MaterialTheme.colorScheme.onSurfaceVariant) }
            Text(task.title, style = CELL_TEXT, textDecoration = strike, color = MaterialTheme.colorScheme.onSurface)
        }
    }
}

// ---------------------------------------------------------------- create

@Composable
private fun CalendarCreateDialog(draft: CalendarDraft, data: AppData, me: String, zone: String, onDismiss: () -> Unit, onOpen: (Task) -> Unit, onCreate: (String, String?) -> Unit) {
    var title by remember { mutableStateOf("") }
    var time by remember { mutableStateOf(draft.time) }
    val today = data.today
    // The first "Anlegen" stops when a task like this is already open (D-220).
    val findSame = rememberSameTasks(data.tasks, data.topics)
    val guard = remember { SameTaskGuard() }
    val same = remember(findSame, title) { findSame(title) }
    val asked = guard.asked(title, same)
    var picking by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(tr("Neue Aufgabe")) },
        text = {
            Column {
                Text(
                    "${describeDay(draft.date, today)}${if (isNear(draft.date, today)) ", " + SHORT_DAY.format(parseDate(draft.date)) else ""}",
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                OutlinedTextField(title, { title = it }, Modifier.fillMaxWidth().padding(top = 8.dp).focusRequester(focus), label = { Text(tr("Titel")) }, singleLine = true)
                SameTaskHint(same, asked, { data.topicsById[it]?.name }, { id -> if (id == me) null else data.userName(id) }, zone, onOpen)
                Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    FilterChip(time == null, { time = null }, label = { Text(tr("Ganztägig")) })
                    Spacer(Modifier.width(6.dp))
                    FilterChip(time != null, { picking = true }, label = { Text(time?.let { tr("{time} Uhr", "time" to it) } ?: tr("Uhrzeit")) })
                }
            }
        },
        confirmButton = { TextButton(onClick = { if (!guard.stop(title, same)) onCreate(title, time) }, enabled = title.isNotBlank()) { Text(if (asked) tr("Trotzdem anlegen") else tr("Anlegen")) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text(tr("Abbrechen")) } },
    )
    if (picking) TimePickDialog(time ?: "09:00", onDismiss = { picking = false }) { picked -> picking = false; if (picked != null) time = picked }
}
