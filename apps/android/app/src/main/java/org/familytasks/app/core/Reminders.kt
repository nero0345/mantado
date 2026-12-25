package org.familytasks.app.core

// When does who get reminded (packages/shared/src/reminders.ts, D-043, D-044, D-056).

const val DEFAULT_LEAD_MIN = 15
const val DEFAULT_ALLDAY_TIME = "12:00"
const val DEFAULT_ALLDAY_DAYS_BEFORE = 1

data class ReminderPrefs(val defaultReminderMin: Int?, val alldayReminderTime: String?, val alldayReminderDaysBefore: Int)

fun reminderPrefsOf(me: Me) = ReminderPrefs(me.defaultReminderMin, me.alldayReminderTime, me.alldayReminderDaysBefore)

/** Choices for repeating a reminder until the task is done (D-218), in minutes. */
val REPEAT_OPTIONS = listOf(10, 15, 30, 60)

/** Nobody reacted for half a day: it stops. */
const val REPEAT_FOR_MS = 12 * 60 * 60_000L

/** [tag]: the notification's tag, for a repeat (D-218) the key of the reminder it repeats, else [key]. */
data class PlannedReminder(val key: String, val taskId: String, val fireAt: Long, val tag: String = key) {
    val isRepeat: Boolean get() = tag != key
}

fun reminderKey(taskId: String, fireAt: Long) = "reminder:$taskId:$fireAt"

private val REMINDER_KEY = Regex("^reminder:([^:]+):\\d+$")

/** Task id of a reminder key or notification tag, null for other tags. */
fun taskIdOfReminderKey(key: String): String? = REMINDER_KEY.matchEntire(key)?.groupValues?.get(1)

/** [repeatMin]: after the last reminder again every so many minutes, for at most [REPEAT_FOR_MS] (D-218). */
fun remindersForTask(task: Task, items: List<ReminderItem>?, me: String, prefs: ReminderPrefs, timeZone: String, repeatMin: Int? = null): List<PlannedReminder> {
    if (!isListable(task) || task.isDone) return emptyList()
    val times = sortedSetOf<Long>()
    // Dates are synced from other devices: one that does not parse only loses its own reminder (D-129).
    val due = if (task.dueDate != null && task.dueTime != null) zonedTimeToEpochOrNull(task.dueDate, task.dueTime, timeZone) else null
    if (items == null) {
        val mine = isRelevantForMe(task, me) && !isDelegatedByMe(task, me)
        if (mine && due != null && prefs.defaultReminderMin != null) times += due - prefs.defaultReminderMin * 60_000L
        if (mine && task.dueDate != null && task.dueTime == null && prefs.alldayReminderTime != null) {
            parseDateOrNull(task.dueDate)?.let { day ->
                zonedTimeToEpochOrNull(day.minusDays(prefs.alldayReminderDaysBefore.toLong()).toString(), prefs.alldayReminderTime, timeZone)
            }?.let { times += it }
        }
    } else {
        for (item in items) when (item) {
            is ReminderItem.At -> {
                val parts = item.at.split('T')
                if (parts.size == 2) zonedTimeToEpochOrNull(parts[0], parts[1], timeZone)?.let { times += it }
            }
            is ReminderItem.Offset -> if (due != null) times += due - item.offsetMin * 60_000L
        }
    }
    val planned = times.map { PlannedReminder(reminderKey(task.id, it), task.id, it) }
    val last = planned.lastOrNull()
    // Below five minutes only a broken record asks for it.
    if (last == null || repeatMin == null || repeatMin < 5) return planned
    val step = repeatMin * 60_000L
    return planned + (1..(REPEAT_FOR_MS / step)).map { n ->
        val at = last.fireAt + n * step
        PlannedReminder(reminderKey(task.id, at), task.id, at, last.tag)
    }
}

/** Reminders firing in (from, to]. */
fun remindersBetween(
    tasks: Iterable<Task>,
    itemsByTask: Map<String, List<ReminderItem>?>,
    me: String,
    prefs: ReminderPrefs,
    timeZone: String,
    from: Long,
    to: Long,
    repeats: Map<String, Int?> = emptyMap(),
): List<PlannedReminder> =
    tasks.flatMap { runCatching { remindersForTask(it, itemsByTask[it.id], me, prefs, timeZone, repeats[it.id]) }.getOrDefault(emptyList()) }
        .filter { it.fireAt in (from + 1)..to }
        .sortedBy { it.fireAt }

/** How late a missed reminder may still come; the server skips later ones too (MAX_LATE_MS). */
const val CATCH_UP_MS = 30 * 60_000L

/**
 * Reminders whose time passed in the last [CATCH_UP_MS] without being shown on this device (D-177):
 * the phone learned about the task only after the reminder time (another device created it while
 * this one slept), or the system dropped or delayed the alarm. [handled] holds the keys already
 * shown, skipped or dismissed here. Repeats (D-218) are not caught up, the next one is near.
 */
fun missedReminders(
    tasks: Iterable<Task>,
    itemsByTask: Map<String, List<ReminderItem>?>,
    me: String,
    prefs: ReminderPrefs,
    timeZone: String,
    now: Long,
    handled: Set<String>,
): List<PlannedReminder> =
    remindersBetween(tasks, itemsByTask, me, prefs, timeZone, now - CATCH_UP_MS, now).filter { it.key !in handled }

/** Fire time of a reminder key, null for other tags. */
fun fireAtOfReminderKey(key: String): Long? = if (REMINDER_KEY.matches(key)) key.substringAfterLast(':').toLongOrNull() else null

/** Handled keys still worth remembering: those that could come up for catching up again. */
fun pruneHandled(keys: Set<String>, now: Long): Set<String> =
    keys.filter { key -> fireAtOfReminderKey(key)?.let { it > now - 2 * CATCH_UP_MS } == true }.toSet()

data class QuietSettings(val notifyDays: List<Int>, val quietStart: String?, val quietEnd: String?)

/** Outside the notification days or inside the quiet hours (household time, may wrap midnight). */
fun isQuietTime(settings: QuietSettings, now: Long, timeZone: String): Boolean {
    val local = epochToZoned(now, timeZone)
    if (local.weekday !in settings.notifyDays) return true
    val from = settings.quietStart
    val to = settings.quietEnd
    if (from == null || to == null || from == to) return false
    fun minutes(t: String) = t.substring(0, 2).toInt() * 60 + t.substring(3, 5).toInt()
    val start = minutes(from)
    val end = minutes(to)
    return if (start < end) local.minutes in start until end else local.minutes >= start || local.minutes < end
}
