package org.familytasks.app.core

// What the speech recognizer hears becomes task titles (D-128). Recognizers often return
// everything in lower case and without punctuation; on a shopping list "Milch Butter und Eier"
// is usually meant as several items.

object SpokenText {
    private val separators = Regex("""\s*(?:[,;]|(?<!\p{L})(?:und|and|sowie)(?!\p{L}))\s*""", RegexOption.IGNORE_CASE)

    /** One task title: trimmed, first letter upper case, shortened to the title limit. */
    fun title(heard: String): String = capitalize(heard.trim().replace(Regex("""\s+"""), " ")).take(SharedText.MAX_TITLE)

    /** Items of a shopping list: split at commas and "und"/"and", each as a title. */
    fun items(heard: String): List<String> =
        heard.split(separators).map { title(it) }.filter { it.isNotEmpty() }

    private fun capitalize(s: String) = if (s.isEmpty()) s else s.substring(0, 1).uppercase() + s.substring(1)
}
