package org.familytasks.app.core

import org.junit.Assert.assertEquals
import org.junit.Test

class SpokenTextTest {
    @Test
    fun titleIsTrimmedAndCapitalized() {
        assertEquals("Zahnarzt anrufen", SpokenText.title("  zahnarzt   anrufen "))
        assertEquals("", SpokenText.title("   "))
    }

    @Test
    fun titleIsShortened() {
        assertEquals(SharedText.MAX_TITLE, SpokenText.title("a".repeat(300)).length)
    }

    @Test
    fun itemsSplitAtCommasAndAnd() {
        assertEquals(listOf("Milch", "Butter", "Eier"), SpokenText.items("milch, butter und eier"))
        assertEquals(listOf("Milk", "Bread"), SpokenText.items("milk and bread"))
        assertEquals(listOf("Salz", "Pfeffer"), SpokenText.items("Salz UND Pfeffer"))
    }

    @Test
    fun wordsContainingUndStayWhole() {
        assertEquals(listOf("Hundefutter", "Brandteig"), SpokenText.items("hundefutter und brandteig"))
        assertEquals(listOf("Mundwasser"), SpokenText.items("Mundwasser"))
    }

    @Test
    fun emptyPartsAreDropped() {
        assertEquals(listOf("Äpfel"), SpokenText.items("äpfel, , und"))
    }
}
