package org.familytasks.wearlink

// What the speech recognizer hears becomes task titles (D-128, on the watch since D-146).
// Recognizers often return everything in lower case and without punctuation; "Milch Butter und
// Eier" is usually meant as several tasks. Shared by phone and watch so both split the same way.

object Spoken {
    private val separators = Regex("""\s*(?:[,;]|(?<!\p{L})(?:und|and|sowie)(?!\p{L}))\s*""", RegexOption.IGNORE_CASE)

    /** One task title: trimmed, first letter upper case, shortened to [max]. */
    fun title(heard: String, max: Int): String = capitalize(heard.trim().replace(Regex("""\s+"""), " ")).take(max)

    /** Several titles: split at commas and "und"/"and"/"sowie". */
    fun items(heard: String, max: Int): List<String> =
        heard.split(separators).map { title(it, max) }.filter { it.isNotEmpty() }

    private fun capitalize(s: String) = if (s.isEmpty()) s else s.substring(0, 1).uppercase() + s.substring(1)
}
