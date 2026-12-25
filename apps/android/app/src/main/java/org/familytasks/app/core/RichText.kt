package org.familytasks.app.core

// Links and mentions in notes and comments (D-202, D-204): the same rules as
// packages/shared/src/rich-text.ts, checked with the shared cases (SharedFixturesTest).

sealed interface TextPart {
    val text: String

    data class Plain(override val text: String) : TextPart
    data class Link(override val text: String, val href: String) : TextPart
    data class Mention(override val text: String, val userIds: List<String>) : TextPart
}

data class MentionChoice(val start: Int, val users: List<SyncUser>)

object RichText {
    // Only http and https, so a text can never open another app through its own scheme. Characters that
    // turn the reading direction around are not part of a link: they could disguise its target.
    private val LINK = Regex("(?<![\\p{L}\\p{N}_])(?:https?://|www\\.)[\\p{L}\\p{N}][^\\s<>\"\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]*", RegexOption.IGNORE_CASE)
    private const val TRAILING = ".,;:!?'»“”‘’…*"
    private val BRACKETS = mapOf(')' to '(', ']' to '[', '}' to '{')
    private const val MAX_QUERY = 60

    /** A full stop or bracket after a link belongs to the sentence, not to the link. */
    private fun trimLink(link: String): String {
        var s = link
        while (true) {
            val last = s.last()
            val open = BRACKETS[last]
            if (last in TRAILING || (open != null && s.count { it == last } > s.count { it == open })) s = s.dropLast(1) else return s
        }
    }

    private fun isWord(c: Char?) = c != null && (c.isLetterOrDigit() || c == '_')

    /** The longest name of a user right after the "@" at [at], with everyone who has it. */
    private fun mentionAt(text: String, at: Int, users: List<SyncUser>): Pair<Int, List<String>>? {
        if (at > 0 && isWord(text[at - 1])) return null
        var length = 0
        val ids = mutableListOf<String>()
        for (u in users) for (name in setOf(u.displayName.trim(), u.username)) {
            if (name.isEmpty() || name.length < length || isWord(text.getOrNull(at + 1 + name.length))) continue
            if (!text.regionMatches(at + 1, name, 0, name.length, ignoreCase = true)) continue
            if (name.length > length) ids.clear()
            length = name.length
            if (u.id !in ids) ids += u.id
        }
        return if (length > 0) at + 1 + length to ids else null
    }

    fun parse(text: String, users: List<SyncUser> = emptyList()): List<TextPart> {
        val parts = mutableListOf<TextPart>()
        fun plain(from: Int, to: Int) {
            var start = from
            var at = text.indexOf('@', from)
            while (at != -1 && at < to) {
                val mention = mentionAt(text, at, users)?.takeIf { it.first <= to }
                if (mention != null) {
                    if (at > start) parts += TextPart.Plain(text.substring(start, at))
                    parts += TextPart.Mention(text.substring(at, mention.first), mention.second)
                    start = mention.first
                    at = mention.first - 1
                }
                at = text.indexOf('@', at + 1)
            }
            if (start < to) parts += TextPart.Plain(text.substring(start, to))
        }
        var done = 0
        for (m in LINK.findAll(text)) {
            val link = trimLink(m.value)
            plain(done, m.range.first)
            parts += TextPart.Link(link, if (link.startsWith("www.", ignoreCase = true)) "https://$link" else link)
            done = m.range.first + link.length
        }
        plain(done, text.length)
        return parts
    }

    /** The links of a text, each once. */
    fun links(text: String): List<TextPart.Link> = parse(text).filterIsInstance<TextPart.Link>().distinctBy { it.href }

    /** Who can see a task, as far as this phone knows: those who can be mentioned on it. For a subtask, pass its parent. */
    fun audience(task: Task, topic: Topic?): Set<String> {
        val ids = if (topic != null) listOf(topic.ownerId) + (if (topic.shared) topic.memberIds else emptyList()) else listOf(task.creatorId)
        return (ids + listOfNotNull(task.assigneeId)).toSet()
    }

    /** While typing "@an": where the "@" is and who could be meant; null when nothing is being mentioned. */
    fun suggestions(text: String, caret: Int, users: List<SyncUser>): MentionChoice? {
        if (caret < 1 || caret > text.length) return null
        val start = text.lastIndexOf('@', caret - 1)
        if (start == -1 || caret - start > MAX_QUERY || isWord(text.getOrNull(start - 1))) return null
        val typed = text.substring(start + 1, caret)
        if ('\n' in typed || typed.lastOrNull()?.isWhitespace() == true) return null
        val query = normalizeSearchText(typed)
        val matches = users.filter { u ->
            val name = normalizeSearchText(u.displayName)
            name.startsWith(query) || " $query" in name || normalizeSearchText(u.username).startsWith(query)
        }
        return if (matches.isEmpty()) null else MentionChoice(start, matches)
    }

    /** What to write for a user: the display name, or the username where two people share a name. */
    fun mentionName(user: SyncUser, users: List<SyncUser>): String {
        val name = user.displayName.trim()
        fun same(s: String) = s.trim().equals(name, ignoreCase = true)
        return if (name.isNotEmpty() && users.all { it.id == user.id || (!same(it.displayName) && !same(it.username)) }) name else user.username
    }
}
