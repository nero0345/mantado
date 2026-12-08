package org.familytasks.app.core

// Calendar view logic, port of packages/shared/src/calendar.ts (D-062: same results, shared fixtures).
// "7 Tage" shows seven days from a given day, usually today (D-101).

/** Block length of timed tasks without duration (D-004). */
const val DEFAULT_BLOCK_MIN = 30
private const val DAY_MIN = 24 * 60

/** ALL = everything I can see (shared calendar), MINE = what I have to do myself. */
enum class CalendarScope { ALL, MINE }

/** DAY, DAYS7 = seven days from the date (D-101), WEEK = Monday to Sunday, WEEKS3 = three weeks. */
enum class CalendarMode { DAY, DAYS7, WEEK, WEEKS3 }

/** Number of week rows of the three-week view, null for day and week (D-093). */
fun weekRows(mode: CalendarMode): Int? = when (mode) {
    CalendarMode.WEEKS3 -> 3
    else -> null
}

fun inCalendarScope(task: Task, me: String, scope: CalendarScope): Boolean =
    scope == CalendarScope.ALL || (isRelevantForMe(task, me) && !isDelegatedByMe(task, me))

/** Dated top-level tasks in [from, to], grouped by date, each day sorted like the lists. */
fun tasksByDate(tasks: Iterable<Task>, from: String, to: String, me: String, scope: CalendarScope): Map<String, List<Task>> {
    val result = LinkedHashMap<String, MutableList<Task>>()
    for (t in tasks) {
        val due = t.dueDate ?: continue
        if (!isListable(t) || due < from || due > to || !inCalendarScope(t, me, scope)) continue
        result.getOrPut(due) { mutableListOf() }.add(t)
    }
    return result.mapValues { (_, list) -> list.sortedWith(compareWithinDay) }
}

fun weekStart(date: String): String = addDays(date, 1 - isoWeekday(date))

/** The 7 days (Monday first) of the week containing the date. */
fun weekDays(date: String): List<String> {
    val start = weekStart(date)
    return (0 until 7).map { addDays(start, it) }
}

/** `count` whole weeks (Monday first), starting with the week containing the date. */
fun weeksGrid(date: String, count: Int): List<List<String>> {
    val start = weekStart(date)
    return (0 until count).map { w -> (0 until 7).map { addDays(start, w * 7 + it) } }
}

/** `count` days in a row from the date, whatever weekday it is. */
fun daysFrom(date: String, count: Int): List<String> = (0 until count).map { addDays(date, it) }

/** The rows of seven days that a grid view shows; the day view has none. */
fun calendarWeeks(date: String, mode: CalendarMode): List<List<String>> = when (mode) {
    CalendarMode.DAY -> emptyList()
    CalendarMode.DAYS7 -> listOf(daysFrom(date, 7))
    CalendarMode.WEEK -> listOf(weekDays(date))
    CalendarMode.WEEKS3 -> weeksGrid(date, weekRows(mode)!!)
}

/**
 * Previous / next period for the navigation arrows; the multi-week views move one week at a time,
 * "7 Tage" by seven days from its first day.
 */
fun shiftPeriod(date: String, mode: CalendarMode, step: Int): String = when (mode) {
    CalendarMode.DAY -> addDays(date, step)
    CalendarMode.DAYS7 -> addDays(date, 7 * step)
    else -> addDays(weekStart(date), 7 * step)
}

/** First and last day that a view shows. */
fun periodRange(date: String, mode: CalendarMode): Pair<String, String> = when (mode) {
    CalendarMode.DAY -> date to date
    CalendarMode.DAYS7 -> date to addDays(date, 6)
    CalendarMode.WEEK -> weekDays(date).let { it.first() to it.last() }
    CalendarMode.WEEKS3 -> weeksGrid(date, weekRows(mode)!!).let { it.first().first() to it.last().last() }
}

fun minutesOfTime(time: String): Int = time.take(2).toInt() * 60 + time.substring(3, 5).toInt()

/** start/end in minutes since midnight (end exclusive, clipped to the day); column within its overlap group. */
data class TimedBlock(val task: Task, val start: Int, val end: Int, var column: Int = 0, var columns: Int = 1)

data class DayLayout(val allDay: List<Task>, val timed: List<TimedBlock>)

/** All-day bar plus time blocks; overlapping blocks share the width side by side. */
fun layoutDay(tasks: List<Task>): DayLayout {
    val allDay = mutableListOf<Task>()
    val blocks = mutableListOf<TimedBlock>()
    for (task in tasks) {
        val time = task.dueTime
        if (time == null) {
            allDay += task
            continue
        }
        val start = minutesOfTime(time)
        val end = minOf(DAY_MIN, start + (task.durationMin ?: DEFAULT_BLOCK_MIN))
        blocks += TimedBlock(task, start, maxOf(end, start + 1))
    }
    blocks.sortWith { a, b ->
        if (a.start != b.start) a.start - b.start else if (a.end != b.end) b.end - a.end else compareWithinDay.compare(a.task, b.task)
    }
    var group = mutableListOf<TimedBlock>()
    var columnEnds = mutableListOf<Int>()
    var groupEnd = -1
    fun closeGroup() {
        for (b in group) b.columns = columnEnds.size
        group = mutableListOf()
        columnEnds = mutableListOf()
    }
    for (block in blocks) {
        if (block.start >= groupEnd) closeGroup()
        var column = columnEnds.indexOfFirst { it <= block.start }
        if (column == -1) {
            column = columnEnds.size
            columnEnds += block.end
        } else {
            columnEnds[column] = block.end
        }
        block.column = column
        group += block
        groupEnd = maxOf(groupEnd, block.end)
    }
    closeGroup()
    return DayLayout(allDay, blocks)
}
