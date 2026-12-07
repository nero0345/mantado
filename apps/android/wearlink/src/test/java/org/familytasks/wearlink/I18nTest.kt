package org.familytasks.wearlink

import org.junit.Assert.assertEquals
import org.junit.Test

class I18nTest {
    @Test
    fun placeholdersAndFallback() {
        assertEquals("„Müll“ angelegt", I18n.translate(Lang.DE, "„{title}“ angelegt", "title" to "Müll"))
        assertEquals("Gibt es nicht", I18n.translate(Lang.EN, "Gibt es nicht"))
    }

    @Test
    fun germanOnlyForGermanDevices() {
        assertEquals(Lang.DE, Lang.forTag("de-CH"))
        assertEquals(Lang.EN, Lang.forTag("fr-FR"))
        assertEquals(Lang.EN, Lang.forTag(null))
    }
}
