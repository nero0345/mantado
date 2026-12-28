package org.familytasks.app.core

// "Gibt es schon" (D-220), port of packages/shared/src/same-task.ts: finds open tasks that mean the
// same as a new title. "Auto waschen", "Waschen Auto" and "Autowäsche" are the same.

import java.text.Normalizer
import java.util.Locale

private val SMALL_WORDS = ("der die das den dem des ein eine einen einem einer eines am an auf bei beim fur im in ins mit und vom von zu zum zur bitte noch mal " +
    "the a and at for of on to with please").split(' ').toSet()

/** Longest first; a word keeps at least three letters. */
private val ENDINGS = listOf("ungen", "ung", "ing", "ern", "en", "er", "em", "es", "e", "n", "s")
/** What may stand between the parts of a compound: "Rasen" + "mähen", "Geburtstag" + s + "Feier". */
private val LINKS = listOf("", "s", "es", "n", "en", "e", "er")
/** A compound of more parts than this is not looked at. */
private const val MAX_PARTS = 6
private val SEPARATORS = Regex("[^\\p{L}\\p{N}]+")

/** Everyday words that mean the same in a task. Written as [normalizeSearchText] leaves them. */
internal val SAME_MEANING = listOf(
    listOf("auto", "wagen", "pkw"),
    listOf("putzen", "reinigen", "saubern"),
    listOf("kaufen", "besorgen"),
    listOf("mull", "abfall"),
    listOf("anrufen", "telefonieren"),
    listOf("zahlen", "bezahlen", "uberweisen"),
    listOf("wechseln", "tauschen", "austauschen"),
    listOf("reparieren", "reparatur"),
    listOf("giessen", "wassern"),
    listOf("kehren", "fegen"),
    listOf("arzt", "doktor"),
    listOf("handy", "smartphone"),
    listOf("fernseher", "tv"),
    listOf("trash", "garbage", "rubbish"),
    listOf("repair", "fix"),
)

/** Words that would lose what tells them apart from another word, in lower case with their umlauts. */
internal val OWN_WORDS = mapOf(
    "küche" to "kueche", "küchen" to "kueche", "schüler" to "schueler", "schülern" to "schueler", "kohle" to "kohle",
    "kohlen" to "kohle", "poster" to "poster", "rechner" to "rechner", "zeitung" to "zeitung", "zeitungen" to "zeitung",
    "leiter" to "leiter", "leitern" to "leiter", "messer" to "messer", "mauer" to "mauer", "christian" to "christian",
    "christina" to "christina",
)

/** [word] as written, without accents; [stem] is what words are compared by: without ending, and one word for all of the same meaning. */
data class TitleWord(val word: String, val stem: String)

private fun withoutEnding(word: String): String =
    ENDINGS.firstOrNull { word.endsWith(it) && word.length - it.length >= 3 }?.let { word.dropLast(it.length) } ?: word

private val MEANING = SAME_MEANING.flatMap { group -> group.map { withoutEnding(it) to group.map(::withoutEnding) } }.toMap()
private val OWN_STEMS = OWN_WORDS.values.toSet()

/** The words of a title that count for the comparison. */
fun titleWords(title: String): List<TitleWord> {
    val all = Normalizer.normalize(title, Normalizer.Form.NFC).split(SEPARATORS).filter { it.isNotEmpty() }.map { raw ->
        val word = normalizeSearchText(raw)
        val stem = withoutEnding(word)
        TitleWord(word, OWN_WORDS[raw.lowercase(Locale.GERMAN)] ?: MEANING[stem]?.first() ?: stem)
    }
    return all.filter { it.word !in SMALL_WORDS }.ifEmpty { all }
}

private const val TYPO_LENGTH = 7
private val LETTERS = Regex("\\p{L}+")

/**
 * One letter wrong, missing, too many or up to two places off ("wachsen" for "waschen"), in a longer
 * word without digits. The first two letters have to be right: "anmelden" is not "abmelden", and
 * "aufräumen" is not "ausräumen" either.
 */
private fun isTypo(a: TitleWord, b: TitleWord): Boolean {
    val (short, long) = if (a.word.length <= b.word.length) a.word to b.word else b.word to a.word
    if (short.length < TYPO_LENGTH || long.length - short.length > 1 || short.take(2) != long.take(2)) return false
    if (a.stem in OWN_STEMS || b.stem in OWN_STEMS || !LETTERS.matches(short) || !LETTERS.matches(long)) return false
    if (setOf(short.take(3), long.take(3)) == setOf("auf", "aus")) return false
    var i = 0
    while (i < short.length && short[i] == long[i]) i++
    if (long.length > short.length) return short.drop(i) == long.drop(i + 1)
    var end = short.length
    while (end > i && short[end - 1] == long[end - 1]) end--
    val p = short.substring(i, end)
    val q = long.substring(i, end)
    return p.length <= 1 || (p.length <= 3 && (p.drop(1) + p[0] == q || q.drop(1) + q[0] == p))
}

private class Piece(val word: String, val forms: List<String>)

/** Whether [parts], each used once and in any order, make up the compounds. */
private fun composes(compounds: List<TitleWord>, parts: List<TitleWord>): Boolean {
    if (compounds.isEmpty() || parts.size > MAX_PARTS || parts.size <= compounds.size) return false
    val wholes = compounds.map { withoutEnding(it.word) }
    // Everything a word may look like inside a compound.
    val pieces = parts.map { Piece(it.word, MEANING[it.stem] ?: listOf(withoutEnding(it.word))) }
    // Most pairs end here: no part starts the first compound.
    if (pieces.none { p -> p.forms.any { wholes[0].startsWith(it) } }) return false
    fun fits(index: Int, rest: String, left: List<Piece>): Boolean {
        if (rest.isEmpty()) return if (index + 1 == wholes.size) left.isEmpty() else fits(index + 1, wholes[index + 1], left)
        return left.indices.any { i ->
            val part = left[i]
            val others = left.filterIndexed { k, _ -> k != i }
            part.forms.any { form ->
                form.length >= 2 && rest.startsWith(form) && LINKS.any { rest.startsWith(form + it) && fits(index, rest.drop(form.length + it.length), others) }
            } || (part.word.length >= 2 && rest.startsWith(part.word) && fits(index, rest.drop(part.word.length), others))
        }
    }
    return fits(0, wholes[0], pieces)
}

/** Takes the words that have a partner out of both lists. */
private fun cancel(a: List<TitleWord>, b: List<TitleWord>, equal: (TitleWord, TitleWord) -> Boolean): Pair<List<TitleWord>, List<TitleWord>> {
    val restB = b.toMutableList()
    val restA = a.filter { w ->
        val i = restB.indexOfFirst { equal(w, it) }
        if (i >= 0) restB.removeAt(i)
        i < 0
    }
    return restA to restB
}

fun sameWords(a: List<TitleWord>, b: List<TitleWord>): Boolean {
    if (a.isEmpty() || b.isEmpty()) return false
    // What is left without equal words may differ by a typo, or be one word here and two there.
    var (restA, restB) = cancel(a, b) { x, y -> x.stem == y.stem }
    if (restA.isNotEmpty() && restB.isNotEmpty()) cancel(restA, restB, ::isTypo).let { (x, y) -> restA = x; restB = y }
    if (restA.isEmpty() && restB.isEmpty()) return true
    return composes(restA, restB) || composes(restB, restA)
}

/** An open task with its words, so that typing does not take every title apart again. */
data class OpenTitle(val task: Task, val words: List<TitleWord>)

/** What a new task is compared with: open tasks, without subtasks, shopping items and the archive. */
fun openTitles(tasks: List<Task>, topics: Iterable<Topic>): List<OpenTitle> {
    val shopping = topics.filter { it.shopping }.map { it.id }.toSet()
    return withoutArchived(tasks, topics)
        .filter { isListable(it) && !it.isDone && it.topicId !in shopping }
        .map { OpenTitle(it, titleWords(it.title)) }
}

/** The open tasks that mean the same as [title], the next due first. */
fun sameOpenTasks(title: String, open: List<OpenTitle>): List<Task> {
    val words = titleWords(title)
    return open.filter { sameWords(words, it.words) }.map { it.task }.sortedWith(compareByDate)
}
