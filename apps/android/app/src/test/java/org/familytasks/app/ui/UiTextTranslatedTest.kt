package org.familytasks.app.ui

import java.io.File
import org.familytasks.app.core.WEEKDAY_LONG
import org.familytasks.app.core.WEEKDAY_SHORT
import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.Lang
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * German text is the key (N_), so a label shown without tr() stays German in an English app. That
 * happened to the weekday chips under "Benachrichtigungen" and to the "bis" of the quiet hours;
 * these checks read the sources and catch the pattern again.
 */
class UiTextTranslatedTest {
    private val sources: List<Pair<String, String>> by lazy {
        File("src/main/java").walkTopDown().filter { it.extension == "kt" }.map { it.name to it.readText() }.toList()
    }

    @Test
    fun weekdaysHaveEnglishNames() {
        assertEquals(listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"), WEEKDAY_SHORT.map { I18n.translate(Lang.EN, it) })
        assertEquals(
            listOf("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"),
            WEEKDAY_LONG.map { I18n.translate(Lang.EN, it) },
        )
    }

    @Test
    fun weekdayListsAreTranslatedWhereTheyAreShown() {
        val loop = Regex("""WEEKDAY_(?:SHORT|LONG)\.forEach(?:Indexed)?\s*\{\s*(?:\w+,\s*)?(\w+)\s*->""")
        var found = 0
        for ((name, text) in sources) {
            for (m in loop.findAll(text)) {
                found++
                val label = m.groupValues[1]
                val body = text.substring(m.range.last, minOf(text.length, m.range.last + 800))
                assertTrue("$name: $label shown without tr()", Regex("""\b(?:tr|t)\($label\b""").containsMatchIn(body))
                assertTrue("$name: Text($label) without tr()", !body.contains("Text($label)"))
            }
        }
        assertTrue("no weekday chips found, is the source path right?", found >= 2)
    }

    @Test
    fun uiHelpersGetNoRawGermanText() {
        // Not translated on purpose: the language picker speaks both, "OK" and the name are the same.
        val allowed = setOf("Sprache · Language", "OK", "Mantado")
        val call = Regex("""\b(?:Text|ValueRow|SectionHeader|ChoiceRow|NavRow|Hint|EmptyHint)\("([^"$]+)"""")
        val raw = sources.flatMap { (name, text) ->
            call.findAll(text).map { it.groupValues[1] }.filter { it !in allowed && it.any(Char::isLetter) }.map { "$name: \"$it\"" }.toList()
        }
        assertEquals(emptyList<String>(), raw)
    }
}
