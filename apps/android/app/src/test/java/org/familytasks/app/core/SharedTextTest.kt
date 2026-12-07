package org.familytasks.app.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Shared text becomes an inbox task (D-120). */
class SharedTextTest {
    @Test
    fun aShortLineIsJustTheTitle() {
        assertEquals(SharedTask("Milch kaufen", null), SharedText.parse(null, "  Milch kaufen \n"))
    }

    @Test
    fun aSubjectIsTheTitleAndTheTextTheDescription() {
        val t = SharedText.parse("Rezept: Linsensuppe", "https://example.org/linsensuppe")
        assertEquals("Rezept: Linsensuppe", t.title)
        assertEquals("https://example.org/linsensuppe", t.description)
        assertEquals(SharedTask("Gleich", null), SharedText.parse("Gleich", "Gleich"))
    }

    @Test
    fun longerTextKeepsEverythingInTheDescription() {
        val text = "Zahnarzt anrufen\nwegen Termin für Tim\nNummer: 0123 456"
        val t = SharedText.parse(null, text)
        assertEquals("Zahnarzt anrufen", t.title)
        assertEquals(text, t.description)
    }

    @Test
    fun aVeryLongLineIsShortenedForTheTitle() {
        val line = "x".repeat(300)
        val t = SharedText.parse(null, line)
        assertEquals(SharedText.MAX_TITLE, t.title.length)
        assertTrue(t.title.endsWith("…"))
        assertEquals(line, t.description)
        assertNull(SharedText.parse(null, null).description)
    }
}
