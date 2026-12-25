package org.familytasks.app.core

// The week in review (D-219), port of packages/shared/src/review.ts: what got done, what was left
// undone, and what keeps being put off. No comparison between people.

/** Put off at least this often: worth a thought. */
const val OFTEN_POSTPONED = 3

data class WeekReview(
    /** Monday and Sunday of the week. */
    val start: String,
    val end: String,
    /** Done in this week, newest first. */
    val done: List<Task>,
    /** How many of them on each day, Monday first. */
    val days: List<Int>,
    /** How many were done the week before. */
    val before: Int,
    /** Due by the end of the week (at the latest yesterday) and still open, oldest first. */
    val left: List<Task>,
    /** Open tasks that were put off often, most often first. */
    val postponed: List<Task>,
)

/**
 * The week starting on Monday [start]. [mine] leaves out what others have to do. Items of shopping
 * lists do not count, archived projects only with what was done in them.
 */
fun weekReview(tasks: Iterable<Task>, topics: Iterable<Topic>, me: String, mine: Boolean, start: String, today: String, timeZone: String): WeekReview {
    val shopping = topics.filter { it.shopping }.map { it.id }.toSet()
    val archived = topics.filter { it.archived }.map { it.id }.toSet()
    val end = addDays(start, 6)
    val previous = addDays(start, -7)
    val week = (0 until 7).map { addDays(start, it) }
    val days = IntArray(7)
    val done = mutableListOf<Task>()
    val left = mutableListOf<Task>()
    val postponed = mutableListOf<Task>()
    var before = 0
    for (t in tasks) {
        if (!isListable(t) || t.topicId in shopping) continue
        if (mine && (isDelegatedByMe(t, me) || !isRelevantForMe(t, me))) continue
        if (t.isDone) {
            val day = t.doneAt?.let { at -> runCatching { epochToZoned(java.time.Instant.parse(at).toEpochMilli(), timeZone).date }.getOrNull() } ?: continue
            if (day in start..end) {
                done += t
                days[week.indexOf(day)]++
            } else if (day >= previous && day < start) before++
            continue
        }
        if (t.topicId in archived) continue
        if (t.dueDate != null && t.dueDate < today && t.dueDate <= end) left += t
        if (t.postponeCount >= OFTEN_POSTPONED) postponed += t
    }
    return WeekReview(
        start, end,
        done.sortedWith(compareByDescending<Task> { it.doneAt }.thenBy { it.id }),
        days.toList(), before,
        left.sortedWith(compareByDate),
        postponed.sortedWith(compareByDescending<Task> { it.postponeCount }.then(compareByDate)),
    )
}
