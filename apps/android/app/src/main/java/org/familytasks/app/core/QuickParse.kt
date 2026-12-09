package org.familytasks.app.core

import java.text.Normalizer
import java.time.LocalDate
import java.time.YearMonth
import java.util.Locale
import java.util.regex.Pattern

// Quick add understands date, time, priority and project in the text (D-162):
// "Zahnarzt morgen 10 Uhr #Haushalt !hoch" → title "Zahnarzt", tomorrow, 10:00, project, high.
// Port of packages/shared/src/quick-parse.ts; the shared fixtures ("quick") keep both the same.

enum class QuickPartKind(val key: String) { DATE("date"), TIME("time"), PRIORITY("priority"), TOPIC("topic") }

/** [text] as typed, for the chip; [start] and [end] are positions in the input. */
data class QuickPart(val kind: QuickPartKind, val text: String, val start: Int, val end: Int)

data class QuickParse(
    val title: String,
    val dueDate: String?,
    val dueTime: String?,
    val priority: Int?,
    val topicId: String?,
    val parts: List<QuickPart>,
)

object QuickParser {
    // Not after or before a letter, digit, hyphen or underscore: "Heute-Show" stays text.
    private const val B = "(?<![\\p{L}\\p{N}_-])"
    private const val E = "(?![\\p{L}\\p{N}_-])"

    private val NUMBER_WORDS = mapOf(
        "ein" to 1, "eine" to 1, "einen" to 1, "einer" to 1, "einem" to 1, "a" to 1, "an" to 1, "one" to 1,
        "zwei" to 2, "two" to 2, "drei" to 3, "three" to 3, "vier" to 4, "four" to 4, "fünf" to 5, "five" to 5,
        "sechs" to 6, "six" to 6, "sieben" to 7, "seven" to 7, "acht" to 8, "eight" to 8, "neun" to 9, "nine" to 9,
        "zehn" to 10, "ten" to 10,
    )

    private val WEEKDAYS = mapOf(
        "montag" to 1, "monday" to 1, "dienstag" to 2, "tuesday" to 2, "mittwoch" to 3, "wednesday" to 3,
        "donnerstag" to 4, "thursday" to 4, "freitag" to 5, "friday" to 5, "samstag" to 6, "sonnabend" to 6,
        "saturday" to 6, "sonntag" to 7, "sunday" to 7,
    )

    private val MONTHS = mapOf(
        "januar" to 1, "jan" to 1, "january" to 1, "februar" to 2, "feb" to 2, "february" to 2, "märz" to 3,
        "mär" to 3, "maerz" to 3, "march" to 3, "mar" to 3, "april" to 4, "apr" to 4, "mai" to 5, "may" to 5,
        "juni" to 6, "jun" to 6, "june" to 6, "juli" to 7, "jul" to 7, "july" to 7, "august" to 8, "aug" to 8,
        "september" to 9, "sept" to 9, "sep" to 9, "oktober" to 10, "okt" to 10, "october" to 10, "oct" to 10,
        "november" to 11, "nov" to 11, "dezember" to 12, "dez" to 12, "december" to 12, "dec" to 12,
    )

    private val PRIORITIES = mapOf(
        "hoch" to 3, "high" to 3, "hohe" to 3, "hoher" to 3, "3" to 3, "!!" to 3, "mittel" to 2, "medium" to 2,
        "mittlere" to 2, "mittlerer" to 2, "2" to 2, "!" to 2, "niedrig" to 1, "low" to 1, "niedrige" to 1, "niedriger" to 1, "1" to 1,
    )

    private fun alt(words: Collection<String>) = words.sortedByDescending { it.length }.joinToString("|")
    private val MONTH = alt(MONTHS.keys)
    private val WEEKDAY = alt(WEEKDAYS.keys)
    private val COUNT = "[0-9]{1,3}|${alt(NUMBER_WORDS.keys)}"
    private const val ON = "(?:(?:am|on|bis|by|ab)\\s+)?"
    private const val AT = "(?:(?:um|at|gegen|ab)\\s+)?"

    // Unicode case folding, like the JavaScript "iu" flags. No UNICODE_CHARACTER_CLASS: Android's
    // ICU regex rejects it (and its \s is Unicode anyway).
    private fun regex(pattern: String) = Pattern.compile(pattern, Pattern.CASE_INSENSITIVE or Pattern.UNICODE_CASE).toRegex()

    private fun pad(n: Int) = n.toString().padStart(2, '0')
    private fun ymd(y: Int, m: Int, d: Int): String? =
        if (y in 1..9999 && m in 1..12 && d in 1..YearMonth.of(y, m).lengthOfMonth()) "${y.toString().padStart(4, '0')}-${pad(m)}-${pad(d)}" else null
    private fun count(word: String) = NUMBER_WORDS[word.lowercase(Locale.ROOT)] ?: word.toInt()

    private fun upcoming(today: String, month: Int, day: Int): String? {
        val year = today.substring(0, 4).toInt()
        val thisYear = ymd(year, month, day)
        if (thisYear != null && thisYear >= today) return thisYear
        return ymd(year + 1, month, day)
    }

    private fun withYear(today: String, month: Int, day: Int, year: String?): String? {
        if (year.isNullOrEmpty()) return upcoming(today, month, day)
        val y = (if (year.length == 2) "20$year" else year).toInt()
        return ymd(y, month, day)
    }

    private fun addMonths(today: String, months: Int): String = LocalDate.parse(today).plusMonths(months.toLong()).toString()

    private fun time(hour: Int, minute: Int, meridiem: String? = null): String? {
        var h = hour
        if (!meridiem.isNullOrEmpty()) {
            if (h < 1 || h > 12) return null
            h = h % 12 + if (meridiem.lowercase(Locale.ROOT) == "pm") 12 else 0
        }
        if (h > 23 || minute > 59) return null
        return "${pad(h)}:${pad(minute)}"
    }

    private class Rule(val kind: QuickPartKind, pattern: String, val value: (MatchResult, String) -> Any?) {
        val re = regex("$B$pattern$E")
    }

    private fun MatchResult.g(i: Int): String? = groups[i]?.value

    private val RULES = listOf(
        Rule(QuickPartKind.DATE, "$ON([0-9]{4})-([0-9]{2})-([0-9]{2})") { m, _ ->
            ymd(m.g(1)!!.toInt(), m.g(2)!!.toInt(), m.g(3)!!.toInt())
        },
        Rule(QuickPartKind.DATE, "$ON([0-9]{1,2})\\.([0-9]{1,2})\\.([0-9]{4}|[0-9]{2})?") { m, today ->
            withYear(today, m.g(2)!!.toInt(), m.g(1)!!.toInt(), m.g(3))
        },
        Rule(QuickPartKind.DATE, "$ON([0-9]{1,2})\\.?\\s+($MONTH)\\.?(?:\\s+([0-9]{4}))?") { m, today ->
            withYear(today, MONTHS.getValue(m.g(2)!!.lowercase(Locale.GERMAN)), m.g(1)!!.toInt(), m.g(3))
        },
        Rule(QuickPartKind.DATE, "$ON($MONTH)\\.?\\s+([0-9]{1,2})(?:st|nd|rd|th)?(?:,?\\s+([0-9]{4}))?") { m, today ->
            withYear(today, MONTHS.getValue(m.g(1)!!.lowercase(Locale.GERMAN)), m.g(2)!!.toInt(), m.g(3))
        },
        Rule(QuickPartKind.DATE, "(?:übermorgen|day after tomorrow)") { _, today -> addDays(today, 2) },
        Rule(QuickPartKind.DATE, "(?:heute abend|heute|today|tonight)") { _, today -> today },
        Rule(QuickPartKind.DATE, "(?:morgen|tomorrow)") { _, today -> addDays(today, 1) },
        Rule(QuickPartKind.DATE, "in\\s+($COUNT)\\s+(tag|tagen|day|days)") { m, today -> addDays(today, count(m.g(1)!!)) },
        Rule(QuickPartKind.DATE, "in\\s+($COUNT)\\s+(woche|wochen|week|weeks)") { m, today -> addDays(today, 7 * count(m.g(1)!!)) },
        Rule(QuickPartKind.DATE, "in\\s+($COUNT)\\s+(monat|monaten|month|months)") { m, today -> addMonths(today, count(m.g(1)!!)) },
        Rule(QuickPartKind.DATE, "(?:nächste|naechste|kommende)\\s+woche|next\\s+week") { _, today -> nextWeekStart(today) },
        Rule(QuickPartKind.DATE, "$ON(?:(?:nächsten|nächster|naechsten|kommenden|next|this)\\s+)?($WEEKDAY)") { m, today ->
            val target = WEEKDAYS.getValue(m.g(1)!!.lowercase(Locale.GERMAN))
            val diff = ((target - isoWeekday(today) + 7) % 7).let { if (it == 0) 7 else it } // never today
            addDays(today, diff)
        },
        Rule(QuickPartKind.TIME, "$AT([0-9]{1,2})[:.]([0-9]{2})\\s*uhr") { m, _ -> time(m.g(1)!!.toInt(), m.g(2)!!.toInt()) },
        Rule(QuickPartKind.TIME, "$AT([0-9]{1,2}):([0-9]{2})(?:\\s*(am|pm))?") { m, _ -> time(m.g(1)!!.toInt(), m.g(2)!!.toInt(), m.g(3)) },
        Rule(QuickPartKind.TIME, "$AT([0-9]{1,2})\\s*(am|pm)") { m, _ -> time(m.g(1)!!.toInt(), 0, m.g(2)) },
        Rule(QuickPartKind.TIME, "$AT([0-9]{1,2})\\s*uhr") { m, _ -> time(m.g(1)!!.toInt(), 0) },
        Rule(QuickPartKind.TIME, "(?:um|at)\\s+([0-9]{1,2})") { m, _ -> time(m.g(1)!!.toInt(), 0) },
    )

    // "!hoch", "!3", "!!!": the "!" at the start of a word. Keyboards and dictation often move it to
    // the word before and put a space after ("#Haushalt! Hoch"), so that counts too; "Hallo!hoch"
    // does not. Spoken: "Priorität hoch", "Ausrufezeichen hoch", "mit hoher Priorität", "high priority".
    private const val PRIORITY_WORD = "hoch|high|mittel|medium|niedrig|low"
    private val PRIORITY = listOf(
        regex("(?<!\\S)!([123]|!!|!)(?!\\S)"),
        regex("(?:(?<!\\S)!|!(?=\\s))\\s*($PRIORITY_WORD)$E"),
        regex("$B(?:ausrufezeichen|priorität|prioritaet|priority)\\s+($PRIORITY_WORD|[123])$E"),
        regex("$B(?:mit\\s+|with\\s+)?(hohe|hoher|mittlere|mittlerer|niedrige|niedriger|high|medium|low)\\s+(?:priorität|prioritaet|priority)$E"),
    )

    private fun fold(s: String) = Normalizer.normalize(s.lowercase(Locale.GERMAN), Normalizer.Form.NFC)
    private val WORD_CHAR = regex("[\\p{L}\\p{N}_-]")
    private val SPACES = regex("\\s+")
    private val SPACE_BEFORE_MARK = regex("\\s+([,.;:!?])")

    private class Found(val kind: QuickPartKind, val start: Int, val end: Int, val value: Any?, val order: Int)

    /**
     * Splits a quick-add text into title and fields. [topics] are (id, name) of the projects one
     * may file into; "#name" matches the longest name. Kinds in [ignore] stay part of the title.
     * Nothing is recognised if the title would end up empty.
     */
    fun parse(
        text: String,
        today: String,
        topics: List<Pair<String, String>> = emptyList(),
        ignore: Set<QuickPartKind> = emptySet(),
    ): QuickParse {
        val parts = mutableListOf<Pair<QuickPart, Any>>()
        fun free(start: Int, end: Int) = parts.all { (p) -> end <= p.start || start >= p.end }
        fun take(kind: QuickPartKind, start: Int, end: Int, value: Any?) {
            if (value == null || kind in ignore || parts.any { it.first.kind == kind } || !free(start, end)) return
            parts += QuickPart(kind, text.substring(start, end), start, end) to value
        }

        // Projects first: "#Garten" must not lose "Garten" to anything else.
        val byLength = topics.sortedByDescending { it.second.length }
        var i = text.indexOf('#')
        while (i != -1) {
            if (i == 0 || text[i - 1].isWhitespace()) {
                val rest = fold(text.substring(i + 1))
                val topic = byLength.firstOrNull { (_, n) ->
                    val name = fold(n.trim())
                    name.isNotEmpty() && rest.startsWith(name) &&
                        (rest.length == name.length || !WORD_CHAR.matches(rest[name.length].toString()))
                }
                if (topic != null) take(QuickPartKind.TOPIC, i, i + 1 + topic.second.trim().length, topic.first)
            }
            i = text.indexOf('#', i + 1)
        }
        for (m in PRIORITY.flatMap { it.findAll(text).toList() }.sortedBy { it.range.first }) {
            take(QuickPartKind.PRIORITY, m.range.first, m.range.last + 1, PRIORITIES.getValue(m.groupValues[1].lowercase(Locale.ROOT)))
        }
        val found = RULES.flatMapIndexed { order, r ->
            r.re.findAll(text).map { m -> Found(r.kind, m.range.first, m.range.last + 1, r.value(m, today), order) }.toList()
        }.sortedWith(compareBy<Found> { it.start }.thenBy { it.order })
        for (f in found) take(f.kind, f.start, f.end, f.value)

        parts.sortBy { it.first.start }
        val sb = StringBuilder()
        var at = 0
        for ((p) in parts) {
            sb.append(text, at, p.start).append(' ')
            at = p.end
        }
        sb.append(text, at, text.length)
        val title = sb.toString().replace(SPACES, " ").replace(SPACE_BEFORE_MARK, "$1").trim()
        if (parts.isEmpty() || title.isEmpty()) return QuickParse(text.trim(), null, null, null, null, emptyList())
        fun get(kind: QuickPartKind) = parts.firstOrNull { it.first.kind == kind }?.second
        val dueTime = get(QuickPartKind.TIME) as String?
        return QuickParse(
            title = title,
            dueDate = (get(QuickPartKind.DATE) as String?) ?: dueTime?.let { today },
            dueTime = dueTime,
            priority = get(QuickPartKind.PRIORITY) as Int?,
            topicId = get(QuickPartKind.TOPIC) as String?,
            parts = parts.map { it.first },
        )
    }
}
