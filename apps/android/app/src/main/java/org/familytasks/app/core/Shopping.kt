package org.familytasks.app.core

// Shopping lists by department and with quantities (D-157), the same rules as
// packages/shared/src/shopping.ts and checked against packages/shared/fixtures/rules.json.
// Departments come from the word list in packages/shared/shopping/sections.json; what it gets
// wrong a list remembers per item name (Topic.shoppingSections). Quantities live in the title:
// "2 Milch", "2x Milch", "Milch x2", "500 g Mehl".

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.familytasks.wearlink.Lang

data class ShoppingItem(
    /** The name without the quantity, as typed. */
    val name: String,
    /** A plain count, 1 when none was given; null when [amount] is set. */
    val count: Int?,
    /** An amount with a unit ("500 g"), as typed; null for a plain count. */
    val amount: String?,
)

data class ShoppingGroup<T>(val section: String, val items: List<T>)

object Shopping {
    @Serializable
    data class Name(val de: String, val en: String)

    @Serializable
    data class Section(val id: String, val name: Name, val words: List<String> = emptyList())

    @Serializable
    private data class Raw(val sections: List<Section>, val other: Section)

    private val raw: Raw by lazy {
        val text = Shopping::class.java.getResourceAsStream("/sections.json")!!.use { it.readBytes().decodeToString() }
        Json { ignoreUnknownKeys = true }.decodeFromString(Raw.serializer(), text)
    }

    /** All departments in store order, "other" last. */
    val sections: List<Section> by lazy { raw.sections + raw.other.copy(words = emptyList()) }
    val OTHER: String get() = raw.other.id
    const val MAX_OVERRIDES = 500
    const val MAX_COUNT = 999

    fun sectionName(id: String, lang: Lang): String {
        val section = sections.firstOrNull { it.id == id } ?: raw.other
        return if (lang == Lang.EN) section.name.en else section.name.de
    }

    fun isSection(id: String?): Boolean = id != null && sections.any { it.id == id }

    // ------------------------------------------------------------ quantities

    private val numberWords = mapOf(
        "zwei" to 2, "drei" to 3, "vier" to 4, "fünf" to 5, "sechs" to 6, "sieben" to 7, "acht" to 8, "neun" to 9, "zehn" to 10, "elf" to 11, "zwölf" to 12,
        "two" to 2, "three" to 3, "four" to 4, "five" to 5, "six" to 6, "seven" to 7, "eight" to 8, "nine" to 9, "ten" to 10, "eleven" to 11, "twelve" to 12,
    )
    private const val UNITS =
        "g|gr|kg|mg|ml|cl|l|liter|litre|stück|stk|st|pck|pkg|packung|packungen|pack|packs|dose|dosen|flasche|flaschen|becher|bund|glas|gläser|tüte|tüten|beutel|rolle|rollen|kiste|kisten|pcs|pc|can|cans|bottle|bottles|bunch|jar|jars|tin|tins|box|boxes"
    private val countFirst = Regex("^(\\d{1,3})\\s*(?:[x×*]\\s*|\\s)(.+)$", RegexOption.IGNORE_CASE)
    private val countLast = Regex("^(.+?)\\s+(?:[x×*]\\s*(\\d{1,3})|(\\d{1,3})\\s*[x×*])$", RegexOption.IGNORE_CASE)
    private val amountFirst = Regex("^(\\d+(?:[.,]\\d+)?)\\s*($UNITS)\\.?\\s+(.+)$", RegexOption.IGNORE_CASE)
    private val wordFirst = Regex("^(${numberWords.keys.joinToString("|")})\\s+(.+)$", RegexOption.IGNORE_CASE)
    private val spaces = Regex("\\s+")

    fun parse(title: String): ShoppingItem {
        val text = title.trim().replace(spaces, " ")
        amountFirst.find(text)?.let { m ->
            val name = m.groupValues[3].trim()
            if (name.isNotEmpty()) return ShoppingItem(name, null, "${m.groupValues[1]} ${m.groupValues[2]}")
        }
        countFirst.find(text)?.let { m ->
            val count = m.groupValues[1].toInt()
            val name = m.groupValues[2].trim()
            if (count > 0 && name.isNotEmpty()) return ShoppingItem(name, count, null)
        }
        countLast.find(text)?.let { m ->
            val count = (m.groupValues[2].ifEmpty { m.groupValues[3] }).toInt()
            if (count > 0) return ShoppingItem(m.groupValues[1].trim(), count, null)
        }
        wordFirst.find(text)?.let { m ->
            val name = m.groupValues[2].trim()
            if (name.isNotEmpty()) return ShoppingItem(name, numberWords.getValue(m.groupValues[1].lowercase()), null)
        }
        return ShoppingItem(text, 1, null)
    }

    /** "Milch", "2× Milch" or "500 g Mehl". */
    fun format(item: ShoppingItem): String = when {
        item.amount != null -> "${item.amount} ${item.name}"
        item.count != null && item.count > 1 -> "${item.count}× ${item.name}"
        else -> item.name
    }

    /** The title with the count changed by [delta], or null if it cannot change. */
    fun step(title: String, delta: Int): String? {
        val item = parse(title)
        val count = (item.count ?: return null) + delta
        if (count < 1 || count > MAX_COUNT) return null
        return format(item.copy(count = count))
    }

    private val notKeyChars = Regex("[^\\p{L}\\p{N}\\s-]")

    /** The name for comparing and for remembered departments. */
    fun key(title: String): String =
        parse(title).name.lowercase().replace(notKeyChars, "").replace(spaces, " ").trim()

    /** Adding [title] to a list with these open items: the item whose count goes up and its new title, or null. */
    fun merge(open: List<Pair<String, String>>, title: String): Pair<String, String>? {
        val added = parse(title)
        val addedCount = added.count ?: return null
        val key = key(title)
        for ((id, existingTitle) in open) {
            val existing = parse(existingTitle)
            val existingCount = existing.count ?: continue
            if (key(existingTitle) != key) continue
            return id to format(existing.copy(count = minOf(existingCount + addedCount, MAX_COUNT)))
        }
        return null
    }

    // ------------------------------------------------------------ departments

    private const val MAX_KNOWN = 300
    private const val MAX_KNOWN_LENGTH = 100
    private const val MAX_SUGGESTIONS = 4

    /** The remembered items after [titles] leave the list (newest first, without quantity, each name once) (D-210). */
    fun remember(known: List<String>, titles: List<String>): List<String> {
        val seen = mutableSetOf<String>()
        return (titles + known).mapNotNull { title ->
            val name = parse(title).name
            val key = key(name)
            name.takeIf { key.isNotEmpty() && name.length <= MAX_KNOWN_LENGTH && seen.add(key) }
        }.take(MAX_KNOWN)
    }

    /**
     * What to offer while [text] is typed (D-210): names the list had before and that are not open
     * now, as complete titles with the quantity typed so far.
     */
    fun suggest(text: String, open: List<String>, done: List<String>, known: List<String>): List<String> {
        val typed = parse(text)
        val wanted = key(typed.name)
        if (wanted.isEmpty()) return emptyList()
        val taken = open.map(::key).toSet()
        val names = remember(known, done).map { it to key(it) }.filter { (_, key) -> key != wanted && key !in taken }
        val first = names.filter { it.second.startsWith(wanted) }
        val later = names.filter { (_, key) -> !key.startsWith(wanted) && key.split(' ', '-').any { it.startsWith(wanted) } }
        return (first + later).take(MAX_SUGGESTIONS).map { (name) -> format(typed.copy(name = name)) }
    }

    /** The open item that is meant by [text], if there is one: adding it again raises its count. */
    fun openItem(text: String, open: List<String>): String? {
        val key = key(text)
        return if (key.isEmpty()) null else open.firstOrNull { key(it) == key }
    }

    private data class Word(val word: String, val section: String, val multi: Boolean)

    private val words: List<Word> by lazy { raw.sections.flatMap { s -> s.words.map { Word(it.lowercase(), s.id, ' ' in it) } } }
    private val single: Map<String, String> by lazy {
        val map = LinkedHashMap<String, String>()
        for (w in words) if (!w.multi && w.word !in map) map[w.word] = w.section
        map
    }
    private val multi: List<Word> by lazy { words.filter { it.multi } }
    private val order: Map<String, Int> by lazy { sections.withIndex().associate { (i, s) -> s.id to i } }
    private const val MIN_SUFFIX = 3
    private val tokenSplit = Regex("[\\s-]+")

    private fun forms(token: String): List<String> {
        val out = mutableListOf(token)
        for (end in listOf("en", "n", "e", "s")) if (token.length > end.length + 2 && token.endsWith(end)) out += token.dropLast(end.length)
        return out
    }

    private data class Match(val section: String, val length: Int, val exact: Boolean)

    /** The department the word list gives an item, or "other". */
    fun guess(title: String): String {
        val key = key(title)
        if (key.isEmpty()) return OTHER
        var best: Match? = null
        fun offer(section: String, length: Int, exact: Boolean) {
            val b = best
            if (b == null ||
                length > b.length ||
                (length == b.length && exact && !b.exact) ||
                (length == b.length && exact == b.exact && order.getValue(section) < order.getValue(b.section))
            ) {
                best = Match(section, length, exact)
            }
        }
        val padded = " $key "
        for (w in multi) if (padded.contains(" ${w.word} ")) offer(w.section, w.word.length, true)
        for (token in key.split(tokenSplit)) {
            for (form in forms(token)) {
                single[form]?.let { offer(it, form.length, true) }
                // The end of a compound: "hafermilch" → "milch".
                for (i in 1..form.length - MIN_SUFFIX) {
                    val tail = form.substring(i)
                    val section = single[tail]
                    if (section != null) {
                        offer(section, tail.length, false)
                        break
                    }
                }
            }
        }
        return best?.section ?: OTHER
    }

    /** What the list remembers for the item, else the word list. */
    fun sectionOf(title: String, overrides: Map<String, String>?): String {
        val remembered = overrides?.get(key(title))
        return if (isSection(remembered)) remembered!! else guess(title)
    }

    /** The overrides after choosing [section] for [title]; null brings back the word list. */
    fun withOverride(overrides: Map<String, String>?, title: String, section: String?): Map<String, String> {
        val next = LinkedHashMap(overrides.orEmpty())
        val key = key(title)
        if (key.isEmpty()) return next
        if (section == null || section == guess(title)) next.remove(key) else next[key] = section
        val extra = next.size - MAX_OVERRIDES
        if (extra > 0) next.keys.take(extra).forEach { next.remove(it) }
        return next
    }

    /** Items grouped by department in store order; the order inside a group stays. */
    fun <T> group(items: List<T>, overrides: Map<String, String>?, title: (T) -> String): List<ShoppingGroup<T>> {
        val groups = LinkedHashMap<String, MutableList<T>>()
        for (item in items) groups.getOrPut(sectionOf(title(item), overrides)) { mutableListOf() } += item
        return sections.filter { it.id in groups }.map { ShoppingGroup(it.id, groups.getValue(it.id)) }
    }
}
