package org.familytasks.app.core

import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.Lang
import org.familytasks.wearlink.N_

// The morning summary (D-164), port of packages/shared/src/summary.ts. The app plans it itself
// with an alarm, like the reminders; the shared fixtures ("summary") keep the texts the same.

const val SUMMARY_TITLES = 3
const val SUMMARY_TAG = "summary"

/** Null when nothing is due today and nothing is overdue: then there is no message. */
fun dailySummary(tasks: Iterable<Task>, today: String, me: String, timestamp: Long, lang: Lang = I18n.lang): NotificationMessage? {
    val view = buildStartView(tasks, today, me, StartScope.MINE)
    // Appointments first, by time; then the rest in the order of the start view.
    val due = view.today.filter { !it.isDone }.sortedWith(compareBy { it.dueTime ?: "~" })
    val overdue = view.overdue.size
    if (due.isEmpty() && overdue == 0) return null
    fun tr(text: String, vararg params: Pair<String, Any?>) = I18n.translate(lang, text, *params)

    val title = when (due.size) {
        0 -> tr(N_("Heute ist nichts Neues fällig"))
        1 -> tr(N_("Heute: 1 Aufgabe"))
        else -> tr(N_("Heute: {n} Aufgaben"), "n" to due.size)
    }
    val names = due.take(SUMMARY_TITLES).map { if (it.dueTime != null) "${it.dueTime} ${it.title}" else it.title }
    val more = due.size - names.size
    val parts = buildList {
        if (names.isNotEmpty()) add(if (more > 0) tr(N_("{names} und {n} weitere"), "names" to names.joinToString(", "), "n" to more) else names.joinToString(", "))
        if (overdue > 0) add(if (overdue == 1) tr(N_("1 überfällig")) else tr(N_("{n} überfällig"), "n" to overdue))
    }
    return NotificationMessage(type = "summary", tag = SUMMARY_TAG, title = title, body = parts.joinToString(" · "), url = "/", actions = false, timestamp = timestamp)
}

/** When the next summary is due after [now], or null when it is off. */
fun nextSummaryAt(me: Me, now: Long): Long? {
    val time = me.dailySummaryTime?.takeIf { it != SUMMARY_UNKNOWN } ?: return null
    val today = zonedToday(now, me.timezone)
    return listOf(today, addDays(today, 1)).firstNotNullOfOrNull { day ->
        zonedTimeToEpochOrNull(day, time, me.timezone)?.takeIf { it > now }
    }
}
