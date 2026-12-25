package org.familytasks.app.core

// Recurring tasks (D-089 to D-092), port of packages/shared/src/recurrence.ts.
// Checked against the same cases in packages/shared/fixtures/rules.json (SharedFixturesTest).

import java.security.MessageDigest
import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.Lang
import org.familytasks.wearlink.N_
import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit

enum class Frequency { DAILY, WEEKLY, MONTHLY, YEARLY }

data class NthWeekday(val n: Int, val weekday: Int)

data class RecurrenceRule(
    val freq: Frequency,
    val interval: Int = 1,
    /** weekly: ISO weekdays 1..7, sorted; empty = weekday of the due date. */
    val weekdays: List<Int> = emptyList(),
    /** monthly/yearly: 1..31 or -1 (last day); null = day of the due date. */
    val monthDay: Int? = null,
    val nthWeekday: NthWeekday? = null,
    /** yearly: 1..12; null = month of the due date. */
    val month: Int? = null,
    val until: String? = null,
    val fromDone: Boolean = false,
)

const val MAX_INTERVAL = 99
private val DAY_CODES = listOf("MO", "TU", "WE", "TH", "FR", "SA", "SU")
private val NTH = Regex("^(-1|[1-4])(MO|TU|WE|TH|FR|SA|SU)$")
private val MONTH_DAY = Regex("^(-1|[1-9]|[12]\\d|3[01])$")
private val MONTH = Regex("^([1-9]|1[0-2])$")
private val UNTIL = Regex("^(\\d{4})(\\d{2})(\\d{2})$")

fun parseRule(text: String?): RecurrenceRule? {
    if (text.isNullOrBlank()) return null
    val parts = linkedMapOf<String, String>()
    for (part in text.trim().replace(Regex("^RRULE:", RegexOption.IGNORE_CASE), "").split(';')) {
        if (part.isEmpty()) continue
        val eq = part.indexOf('=')
        if (eq < 1) return null
        val k = part.substring(0, eq).uppercase()
        if (k in parts) return null
        parts[k] = part.substring(eq + 1).uppercase()
    }
    val freq = when (parts["FREQ"]) {
        "DAILY" -> Frequency.DAILY
        "WEEKLY" -> Frequency.WEEKLY
        "MONTHLY" -> Frequency.MONTHLY
        "YEARLY" -> Frequency.YEARLY
        else -> return null
    }
    var rule = RecurrenceRule(freq)
    for ((k, v) in parts) {
        rule = when (k) {
            "FREQ" -> rule
            "INTERVAL" -> {
                if (!v.matches(Regex("^\\d{1,2}$")) || v.toInt() < 1) return null
                rule.copy(interval = v.toInt())
            }
            "BYDAY" -> when (freq) {
                Frequency.WEEKLY -> {
                    val days = v.split(',').map { DAY_CODES.indexOf(it) + 1 }
                    if (days.any { it == 0 } || days.toSet().size != days.size) return null
                    rule.copy(weekdays = days.sorted())
                }
                Frequency.MONTHLY -> {
                    val m = NTH.find(v) ?: return null
                    rule.copy(nthWeekday = NthWeekday(m.groupValues[1].toInt(), DAY_CODES.indexOf(m.groupValues[2]) + 1))
                }
                else -> return null
            }
            "BYMONTHDAY" -> {
                if ((freq != Frequency.MONTHLY && freq != Frequency.YEARLY) || !v.matches(MONTH_DAY)) return null
                rule.copy(monthDay = v.toInt())
            }
            "BYMONTH" -> {
                if (freq != Frequency.YEARLY || !v.matches(MONTH)) return null
                rule.copy(month = v.toInt())
            }
            "UNTIL" -> {
                val m = UNTIL.find(v) ?: return null
                val date = "${m.groupValues[1]}-${m.groupValues[2]}-${m.groupValues[3]}"
                runCatching { LocalDate.parse(date) }.getOrNull() ?: return null
                rule.copy(until = date)
            }
            "X-FROM" -> if (v == "DONE") rule.copy(fromDone = true) else return null
            else -> return null
        }
    }
    return rule.takeIf(::isConsistent)
}

private fun isConsistent(rule: RecurrenceRule): Boolean {
    if (rule.monthDay != null && rule.nthWeekday != null) return false
    if (rule.freq == Frequency.YEARLY && rule.monthDay == -1) return false
    if (rule.freq == Frequency.YEARLY && rule.month != null && rule.monthDay != null &&
        rule.monthDay > YearMonth.of(2024, rule.month).lengthOfMonth()
    ) return false
    if (rule.fromDone && (rule.weekdays.isNotEmpty() || rule.monthDay != null || rule.nthWeekday != null || rule.month != null)) return false
    return rule.interval in 1..MAX_INTERVAL
}

fun formatRule(rule: RecurrenceRule): String {
    val parts = mutableListOf("FREQ=${rule.freq.name}")
    if (rule.interval != 1) parts += "INTERVAL=${rule.interval}"
    if (rule.freq == Frequency.WEEKLY && rule.weekdays.isNotEmpty()) parts += "BYDAY=" + rule.weekdays.sorted().joinToString(",") { DAY_CODES[it - 1] }
    if (rule.freq == Frequency.MONTHLY && rule.nthWeekday != null) parts += "BYDAY=${rule.nthWeekday.n}${DAY_CODES[rule.nthWeekday.weekday - 1]}"
    if (rule.freq == Frequency.YEARLY && rule.month != null) parts += "BYMONTH=${rule.month}"
    if ((rule.freq == Frequency.MONTHLY || rule.freq == Frequency.YEARLY) && rule.monthDay != null) parts += "BYMONTHDAY=${rule.monthDay}"
    rule.until?.let { parts += "UNTIL=${it.replace("-", "")}" }
    if (rule.fromDone) parts += "X-FROM=DONE"
    return parts.joinToString(";")
}

/** Weekday, day or month taken from the due date, so the series does not drift. */
fun ruleForDate(freq: Frequency, date: String): RecurrenceRule {
    val d = LocalDate.parse(date)
    return when (freq) {
        Frequency.DAILY -> RecurrenceRule(freq)
        Frequency.WEEKLY -> RecurrenceRule(freq, weekdays = listOf(d.dayOfWeek.value))
        Frequency.MONTHLY -> RecurrenceRule(freq, monthDay = d.dayOfMonth)
        Frequency.YEARLY -> RecurrenceRule(freq, month = d.monthValue, monthDay = d.dayOfMonth)
    }
}

/** Due date of the follow-up (D-090): after the due date and after today; null when the rule ends. */
fun nextDueDate(rule: RecurrenceRule, dueDate: String?, today: String): String? {
    val next: LocalDate? = if (rule.fromDone) {
        addUnits(LocalDate.parse(today), rule.freq, rule.interval)
    } else {
        val anchor = LocalDate.parse(dueDate ?: today)
        val todayDate = LocalDate.parse(today)
        var candidate = if (anchor > todayDate) anchor else todayDate
        var found: LocalDate? = null
        var left = 366 * rule.interval + 7
        while (found == null && left-- > 0) {
            candidate = candidate.plusDays(1)
            if (matches(rule, anchor, candidate)) found = candidate
        }
        found
    }
    if (next == null || (rule.until != null && next.toString() > rule.until)) return null
    return next.toString()
}

private fun matches(rule: RecurrenceRule, anchor: LocalDate, date: LocalDate): Boolean {
    val last = date.lengthOfMonth()
    return when (rule.freq) {
        Frequency.DAILY -> ChronoUnit.DAYS.between(anchor, date) % rule.interval == 0L
        Frequency.WEEKLY -> {
            val days = rule.weekdays.ifEmpty { listOf(anchor.dayOfWeek.value) }
            if (date.dayOfWeek.value !in days) return false
            val weeks = ChronoUnit.DAYS.between(weekStart(anchor), weekStart(date)) / 7
            weeks % rule.interval == 0L
        }
        Frequency.MONTHLY -> {
            val months = (date.year * 12 + date.monthValue) - (anchor.year * 12 + anchor.monthValue)
            if (months % rule.interval != 0) return false
            val nth = rule.nthWeekday
            if (nth != null) {
                if (date.dayOfWeek.value != nth.weekday) return false
                return if (nth.n == -1) date.dayOfMonth + 7 > last else (date.dayOfMonth + 6) / 7 == nth.n
            }
            date.dayOfMonth == dayOfMonth(rule.monthDay ?: anchor.dayOfMonth, last)
        }
        Frequency.YEARLY -> {
            if ((date.year - anchor.year) % rule.interval != 0) return false
            if (date.monthValue != (rule.month ?: anchor.monthValue)) return false
            date.dayOfMonth == dayOfMonth(rule.monthDay ?: anchor.dayOfMonth, last)
        }
    }
}

private fun weekStart(d: LocalDate): LocalDate = d.minusDays((d.dayOfWeek.value - 1).toLong())

private fun dayOfMonth(wanted: Int, last: Int) = if (wanted == -1) last else minOf(wanted, last)

private fun addUnits(date: LocalDate, freq: Frequency, n: Int): LocalDate = when (freq) {
    Frequency.DAILY -> date.plusDays(n.toLong())
    Frequency.WEEKLY -> date.plusWeeks(n.toLong())
    // plusMonths clamps to the last day of the month, like the TypeScript version.
    Frequency.MONTHLY -> date.plusMonths(n.toLong())
    Frequency.YEARLY -> date.plusYears(n.toLong())
}

// ---------------------------------------------------------------- text

val WEEKDAY_SHORT = listOf(N_("Mo"), N_("Di"), N_("Mi"), N_("Do"), N_("Fr"), N_("Sa"), N_("So"))
val WEEKDAY_LONG = listOf(N_("Montag"), N_("Dienstag"), N_("Mittwoch"), N_("Donnerstag"), N_("Freitag"), N_("Samstag"), N_("Sonntag"))

/** "2." in German, "2nd" in English. */
fun ordinal(n: Int, lang: Lang = I18n.lang): String {
    if (lang == Lang.DE) return "$n."
    val tens = n % 100
    val suffix = if (tens in 11..13) "th" else listOf("th", "st", "nd", "rd").getOrElse(n % 10) { "th" }
    return "$n$suffix"
}

/** Description such as "Alle 2 Wochen am Mo, Do bis 31.12.2027", like packages/shared/src/recurrence.ts. */
fun describeRule(rule: RecurrenceRule, lang: Lang = I18n.lang): String {
    fun t(text: String, vararg params: Pair<String, Any?>) = I18n.translate(lang, text, *params)
    fun every(n: Int, one: String, many: String) = if (n == 1) t(one) else t(many, "n" to n)
    fun date(d: Int, m: Int, y: Int? = null) = if (lang == Lang.DE) "$d.$m.${y ?: ""}" else "$d/$m${y?.let { "/$it" } ?: ""}"
    val parts = mutableListOf<String>()
    when (rule.freq) {
        Frequency.DAILY -> parts += every(rule.interval, N_("Täglich"), N_("Alle {n} Tage"))
        Frequency.WEEKLY ->
            if (rule.interval == 1 && rule.weekdays == listOf(1, 2, 3, 4, 5)) parts += t("Werktags")
            else {
                parts += every(rule.interval, N_("Wöchentlich"), N_("Alle {n} Wochen"))
                if (rule.weekdays.isNotEmpty()) parts += t("am {days}", "days" to rule.weekdays.joinToString(", ") { t(WEEKDAY_SHORT[it - 1]) })
            }
        Frequency.MONTHLY -> {
            parts += every(rule.interval, N_("Monatlich"), N_("Alle {n} Monate"))
            when {
                rule.nthWeekday != null -> {
                    val day = t(WEEKDAY_LONG[rule.nthWeekday.weekday - 1])
                    parts += if (rule.nthWeekday.n == -1) t("am letzten {weekday}", "weekday" to day)
                    else t("am {n} {weekday}", "n" to ordinal(rule.nthWeekday.n, lang), "weekday" to day)
                }
                rule.monthDay == -1 -> parts += t("am letzten Tag")
                rule.monthDay != null -> parts += t("am {day}", "day" to ordinal(rule.monthDay, lang))
            }
        }
        Frequency.YEARLY -> {
            parts += every(rule.interval, N_("Jährlich"), N_("Alle {n} Jahre"))
            if (rule.monthDay != null && rule.month != null) parts += t("am {date}", "date" to date(rule.monthDay, rule.month))
        }
    }
    if (rule.fromDone) parts += t("nach Erledigung")
    rule.until?.let {
        val d = LocalDate.parse(it)
        parts += t("bis {date}", "date" to date(d.dayOfMonth, d.monthValue, d.year))
    }
    return parts.joinToString(" ")
}

/** null for one-off tasks, a hint for rules the app cannot read. */
fun describeRecurrence(text: String?, lang: Lang = I18n.lang): String? {
    if (text.isNullOrEmpty()) return null
    return parseRule(text)?.let { describeRule(it, lang) } ?: I18n.translate(lang, "Wiederholt sich (unbekannte Regel)")
}

// ---------------------------------------------------------------- taking turns, leaving out

/** The most people who can take turns. */
const val MAX_ROTATION = 20

/**
 * Whose turn it is after [current] (D-208): the next active person in the list, starting over at
 * its end. With fewer than two people nobody takes turns and [current] keeps the task.
 */
fun nextInRotation(ids: List<String>, current: String?, isActive: (String) -> Boolean): String? {
    if (ids.size < 2) return current
    val at = ids.indexOf(current)
    for (i in 1..ids.size) ids[(at + i + ids.size) % ids.size].let { if (isActive(it)) return it }
    return current
}

/** The date after leaving out the current one (D-209); null: not a series, or it has no further date. */
fun skipDate(task: Task, today: String): String? {
    if (task.parentId != null) return null
    val rule = parseRule(task.recurrence) ?: return null
    // "Every 3 days after it was done" has no date to go by but the due date itself.
    val from = if (rule.fromDone && task.dueDate != null && task.dueDate > today) task.dueDate else today
    return nextDueDate(rule, task.dueDate, from)
}

// ---------------------------------------------------------------- follow-up

data class FollowUpPlan(val id: String, val dueDate: String, val seriesId: String)

fun planFollowUp(task: Task, today: String): FollowUpPlan? {
    if (task.parentId != null) return null
    val rule = parseRule(task.recurrence) ?: return null
    val due = nextDueDate(rule, task.dueDate, today) ?: return null
    return FollowUpPlan(followUpId(task.id), due, task.seriesId ?: task.id)
}

fun shiftDate(date: String?, from: String?, to: String): String? {
    if (date == null || from == null) return date
    return LocalDate.parse(date).plusDays(ChronoUnit.DAYS.between(LocalDate.parse(from), LocalDate.parse(to))).toString()
}

fun shiftReminderItems(items: List<ReminderItem>?, from: String?, to: String): List<ReminderItem>? {
    if (items == null || from == null) return items
    return items.map { item ->
        if (item is ReminderItem.At) {
            val (date, time) = item.at.split('T', limit = 2)
            ReminderItem.At("${shiftDate(date, from, to)}T$time")
        } else item
    }
}

/** Local preview of the follow-up and its subtasks, as the server creates them (D-092). */
fun buildFollowUp(done: Task, children: List<Task>, today: String, nowIso: String, isActive: (String) -> Boolean = { true }): Pair<Task, List<Task>>? {
    val plan = planFollowUp(done, today) ?: return null
    val assignee = nextInRotation(done.rotationIds, done.assigneeId, isActive)
    // Someone else's turn in a project I cannot see: the next task is not for me either (D-208).
    if (done.access == "assignee" && assignee != done.assigneeId) return null
    val task = done.copy(
        id = plan.id, dueDate = plan.dueDate, status = TaskStatus.OPEN, doneAt = null, seriesId = plan.seriesId,
        assigneeId = assignee, postponeCount = 0, skipCount = 0, createdAt = nowIso, deletedAt = null, seq = 0,
    )
    val subtasks = children.filter { it.deletedAt == null }.map {
        it.copy(
            id = followUpId(it.id), parentId = task.id, topicId = task.topicId, dueDate = shiftDate(it.dueDate, done.dueDate, plan.dueDate),
            status = TaskStatus.OPEN, doneAt = null, postponeCount = 0, createdAt = nowIso, deletedAt = null, seq = 0,
        )
    }
    return task to subtasks
}

// ---------------------------------------------------------------- follow-up id

/** Never change: ids already handed out depend on it (same value as in TypeScript). */
const val FOLLOW_UP_NAMESPACE = "6f0c1d2e-8b4a-5c3d-9e7f-1a2b3c4d5e6f"

/** UUID v5 of the lower-case task id. */
fun followUpId(taskId: String): String {
    val ns = FOLLOW_UP_NAMESPACE.replace("-", "").chunked(2).map { it.toInt(16).toByte() }.toByteArray()
    val digest = MessageDigest.getInstance("SHA-1").apply {
        update(ns)
        update(taskId.lowercase().toByteArray(Charsets.UTF_8))
    }.digest()
    val b = digest.copyOf(16)
    b[6] = ((b[6].toInt() and 0x0f) or 0x50).toByte()
    b[8] = ((b[8].toInt() and 0x3f) or 0x80).toByte()
    val hex = b.joinToString("") { "%02x".format(it) }
    return "${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}"
}

fun isFollowUpId(id: String): Boolean = id.length == 36 && id[14] == '5'
