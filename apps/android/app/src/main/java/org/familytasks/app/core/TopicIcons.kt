package org.familytasks.app.core

// Symbols for projects (D-166), same keys and guessing rules as packages/shared/src/topic-icons.ts.
// fixtures/rules.json ("topicIcons") keeps both in step.

object TopicIcons {
    val KEYS = listOf(
        "home", "cart", "work", "travel", "garden", "school", "book", "heart",
        "health", "car", "tools", "gift", "pet", "baby", "sport", "money",
        "food", "party", "music", "camera", "computer", "cleaning", "sun", "star",
    )

    private val GUESS: List<Pair<String, List<String>>> = listOf(
        "cart" to listOf("einkauf", "einkaufen", "supermarkt", "lebensmittel", "drogerie", "shopping", "groceries", "grocery"),
        "tools" to listOf("baumarkt", "renovierung", "reparatur", "reparaturen", "heimwerken", "handwerk", "umbau", "diy", "repair", "repairs", "renovation"),
        "cleaning" to listOf("putzen", "putzplan", "sauber", "cleaning", "chores"),
        "home" to listOf("haushalt", "wohnung", "haus", "zuhause", "household", "home", "house", "flat"),
        "work" to listOf("arbeit", "büro", "job", "firma", "work", "office"),
        "travel" to listOf("urlaub", "reise", "reisen", "ferien", "flug", "holiday", "holidays", "vacation", "trip", "travel"),
        "garden" to listOf("garten", "balkon", "pflanzen", "garden", "plants"),
        "school" to listOf("schule", "uni", "studium", "hausaufgaben", "school", "homework", "university"),
        "book" to listOf("lesen", "buch", "bücher", "books", "reading"),
        "health" to listOf("arzt", "ärzte", "gesundheit", "medizin", "health", "doctor", "medical"),
        "car" to listOf("auto", "kfz", "fahrzeug", "car", "vehicle"),
        "gift" to listOf("geschenk", "geschenke", "geburtstag", "weihnachten", "gift", "gifts", "birthday", "christmas"),
        "pet" to listOf("hund", "katze", "haustier", "tierarzt", "dog", "cat", "pet", "pets", "vet"),
        "baby" to listOf("baby", "kinder", "kind", "kita", "kids", "children"),
        "sport" to listOf("sport", "training", "fitness", "verein", "gym", "workout"),
        "money" to listOf("finanzen", "geld", "steuer", "steuern", "rechnungen", "versicherung", "finance", "finances", "money", "tax", "taxes", "bills"),
        "food" to listOf("kochen", "rezepte", "essen", "cooking", "recipes", "meals"),
        "party" to listOf("party", "feier", "fest", "hochzeit", "wedding"),
        "music" to listOf("musik", "music", "band"),
        "camera" to listOf("foto", "fotos", "photo", "photos"),
        "computer" to listOf("computer", "it", "pc", "technik", "tech"),
    )

    private val SPLIT = Regex("[^\\p{L}\\p{N}]+")

    private fun matches(word: String, key: String) =
        word == key || (key.length >= 4 && (word.startsWith(key) || word.endsWith(key)))

    /** A symbol that fits the name of a new project, or null. Shopping lists without a match get the cart. */
    fun guess(name: String, shopping: Boolean = false): String? {
        val words = name.lowercase().split(SPLIT).filter { it.isNotEmpty() }
        for (word in words) for ((icon, keys) in GUESS) if (keys.any { matches(word, it) }) return icon
        return if (shopping) "cart" else null
    }
}
