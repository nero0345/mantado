package org.familytasks.app.core

// What another app shares with Mantado ("Teilen → Mantado", D-120) becomes a task in the inbox.
// This turns the shared subject and text into a title and a description.

/** Title and description for a task made from shared text. */
data class SharedTask(val title: String, val description: String?)

object SharedText {
    const val MAX_TITLE = 120
    /** The server's limit for a description; a longer one would be refused and the text lost. */
    const val MAX_DESCRIPTION = 4000

    /**
     * A subject (a web page's title, an e-mail subject) becomes the title and the text the
     * description. Without one, a short single line is the title; longer text gives its first line
     * as title and keeps everything as description, so nothing gets lost.
     */
    fun parse(subject: String?, text: String?): SharedTask {
        val s = subject?.trim().orEmpty()
        val t = text?.trim().orEmpty()
        if (s.isNotEmpty()) return SharedTask(shorten(s, MAX_TITLE), t.takeIf { it.isNotEmpty() && it != s }?.let { shorten(it, MAX_DESCRIPTION) })
        val first = t.lineSequence().map { it.trim() }.firstOrNull { it.isNotEmpty() }.orEmpty()
        val single = first == t && t.length <= MAX_TITLE
        return SharedTask(shorten(first, MAX_TITLE), if (single || t.isEmpty()) null else shorten(t, MAX_DESCRIPTION))
    }

    private fun shorten(text: String, max: Int): String = if (text.length <= max) text else text.take(max - 1).trimEnd() + "…"
}
