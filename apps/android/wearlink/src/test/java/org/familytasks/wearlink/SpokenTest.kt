package org.familytasks.wearlink

import org.junit.Assert.assertEquals
import org.junit.Test

/** Dictation becomes tasks or shopping items (D-128, D-146). */
class SpokenTest {
    @Test
    fun shoppingItemsSplitAtCommasAndAnd() {
        assertEquals(listOf("Milch", "Butter", "Eier"), Spoken.items("milch, butter und eier", 120))
        assertEquals(listOf("Milk", "Bread"), Spoken.items("milk and bread", 120))
        assertEquals(listOf("Hundefutter", "Brandteig"), Spoken.items("hundefutter und brandteig", 120))
        assertEquals(emptyList<String>(), Spoken.items(" und , ", 120))
        assertEquals(10, Spoken.title("a".repeat(30), 10).length)
    }

    @Test
    fun tasksSplitOnlyAtAComma() {
        // "und" belongs to the title here.
        assertEquals(listOf("Brot und Butter kaufen"), Spoken.tasks("brot und Butter kaufen", 120))
        assertEquals(listOf("Milch", "Brot holen"), Spoken.tasks("milch, brot holen", 120))
        // Recognizers that write the spoken comma as a word.
        assertEquals(listOf("Milch", "Brot holen"), Spoken.tasks("Milch Komma Brot holen", 120))
        assertEquals(listOf("Milk", "Fetch bread"), Spoken.tasks("milk comma fetch bread", 120))
        // Only the whole word counts.
        assertEquals(listOf("Kommandant anrufen"), Spoken.tasks("kommandant anrufen", 120))
        assertEquals(listOf("Einkaufen"), Spoken.tasks("einkaufen komma", 120))
    }
}
