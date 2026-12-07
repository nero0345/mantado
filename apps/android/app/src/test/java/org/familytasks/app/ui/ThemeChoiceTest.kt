package org.familytasks.app.ui

import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The colour schemes (D-114, D-118) come from the same themes.json as in the web client. */
class ThemeChoiceTest {
    @Test
    fun followsTheSystemUnlessASchemeIsChosen() {
        assertEquals("dark", Themes.resolve(Themes.SYSTEM, systemDark = true).id)
        assertEquals("light", Themes.resolve(Themes.SYSTEM, systemDark = false).id)
        assertEquals("light", Themes.resolve("light", systemDark = true).id)
        assertEquals("wald", Themes.resolve("wald", systemDark = false).id)
        assertTrue(Themes.resolve("aubergine", systemDark = false).dark)
        assertFalse(Themes.resolve("salbei", systemDark = true).dark)
    }

    @Test
    fun forgetsSchemesThatNoLongerExist() {
        assertEquals("wald", Themes.choice("wald"))
        assertEquals(Themes.SYSTEM, Themes.choice(null))
        assertEquals(Themes.SYSTEM, Themes.choice("sepia"))
    }

    @Test
    fun readsTenSchemesWithTheOriginalColours() {
        assertEquals(10, Themes.all.size)
        val light = Themes.byId("light")!!
        assertEquals(Color(0xFF35628A), light["header-bg"])
        assertEquals(Color(0xFF35628A), light.materialColors().primary)
        assertEquals(Color.White, light.materialColors().surfaceContainerLowest)
        assertEquals(Color(0xFF22384D), Themes.byId("dark")!!["header-bg"])
    }

    @Test
    fun readsColoursWithTransparencyInCssOrder() {
        assertEquals(Color(0x8CA9CDE3), Themes.parse("#a9cde38c"))
        assertEquals(Color(0xFFA9CDE3), Themes.parse("#a9cde3"))
    }
}
