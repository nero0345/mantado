package org.familytasks.wearlink

import org.junit.Assert.assertEquals
import org.junit.Test

/** Dictation becomes tasks the same way on phone and watch (D-128, D-146). */
class SpokenTest {
    @Test
    fun splitsAtCommasAndAnd() {
        assertEquals(listOf("Milch", "Butter", "Eier"), Spoken.items("milch, butter und eier", 120))
        assertEquals(listOf("Zahnarzt anrufen", "Rasen mähen"), Spoken.items("zahnarzt anrufen und rasen mähen", 120))
        assertEquals(listOf("Milk", "Bread"), Spoken.items("milk and bread", 120))
        assertEquals(listOf("Hundefutter", "Brandteig"), Spoken.items("hundefutter und brandteig", 120))
        assertEquals(listOf("Einkaufen"), Spoken.items("  einkaufen  ", 120))
        assertEquals(emptyList<String>(), Spoken.items(" und , ", 120))
        assertEquals(10, Spoken.title("a".repeat(30), 10).length)
    }
}
