package org.familytasks.wearlink

// What the speech recognizer hears becomes task titles (D-128, D-146). Recognizers often return
// everything in lower case and without punctuation. On a shopping list "Milch Butter und Eier" is
// usually meant as several items; for tasks "und" is too often part of the title ("Brot und Butter
// kaufen"), so there only a comma separates. Some recognizers write a spoken "Komma" as the word.

object Spoken {
    private val separators = Regex("""\s*(?:[,;]|(?<!\p{L})(?:und|and|sowie)(?!\p{L}))\s*""", RegexOption.IGNORE_CASE)
    private val commas = Regex("""\s*(?:[,;]|(?<!\p{L})(?:komma|comma)(?!\p{L}))\s*""", RegexOption.IGNORE_CASE)

    /** One task title: trimmed, first letter upper case, shortened to [max]. */
    fun title(heard: String, max: Int): String = capitalize(heard.trim().replace(Regex("""\s+"""), " ")).take(max)

    /** Shopping items: split at commas and "und"/"and"/"sowie". */
    fun items(heard: String, max: Int): List<String> =
        heard.split(separators).map { title(it, max) }.filter { it.isNotEmpty() }

    /** Tasks: split only at a comma, written or spoken ("Milch Komma Brot holen"). */
    fun tasks(heard: String, max: Int): List<String> =
        heard.split(commas).map { title(it, max) }.filter { it.isNotEmpty() }

    private fun capitalize(s: String) = if (s.isEmpty()) s else s.substring(0, 1).uppercase() + s.substring(1)
}
