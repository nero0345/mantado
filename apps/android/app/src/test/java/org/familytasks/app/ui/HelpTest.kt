package org.familytasks.app.ui

import org.familytasks.wearlink.Lang
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The in-app help (D-139), read from the same help.json as the web client. */
class HelpTest {
    private fun ids(lang: Lang = Lang.DE) = Help.sections(lang).flatMap { s -> s.items.map { it.id } }

    @Test
    fun showsTheAndroidEntriesOnly() {
        val ids = ids()
        assertTrue("widgets" in ids)
        assertTrue("battery" in ids)
        assertTrue("install-web" !in ids)
        assertTrue("desktop-notifications" !in ids)
        // Every title once, so nothing looks doubled on the phone.
        val titles = Help.sections(Lang.DE).flatMap { s -> s.items.map { it.title } }
        assertEquals(titles.size, titles.toSet().size)
    }

    @Test
    fun hasTheEntriesTheQuestionMarksOpen() {
        for (lang in Lang.entries) for (id in listOf(Help.RECURRENCE, Help.QUIET_HOURS, Help.SERVER_ADDRESS, Help.DELEGATE, Help.BATTERY)) {
            assertNotNull("$id in $lang", Help.item(id, lang))
        }
    }

    @Test
    fun speaksTheLanguageOfTheApp() {
        assertEquals("Wiederkehrende Aufgaben", Help.item(Help.RECURRENCE, Lang.DE)!!.title)
        assertEquals("Repeating tasks", Help.item(Help.RECURRENCE, Lang.EN)!!.title)
        assertEquals(ids(Lang.DE), ids(Lang.EN))
    }

    @Test
    fun searchesAllWordsIgnoringCaseAndUmlauts() {
        val all = Help.sections(Lang.DE)
        fun found(q: String) = Help.search(all, q).flatMap { s -> s.items.map { it.id } }
        assertTrue("postpone" in found("SCHLUMMERN"))
        assertEquals(listOf("watch"), found("uhr komplikationen"))
        assertEquals(listOf("battery"), found("akku-optimierung zuverlassigkeit"))
        assertEquals(emptyList<String>(), found("ubersicht gibt es nicht"))
        assertEquals(all, Help.search(all, "  "))
    }

    @Test
    fun splitsBodiesIntoParagraphsAndLists() {
        assertEquals(
            listOf(HelpBlock.Paragraph("Eins zwei."), HelpBlock.Bullets(listOf("a", "b")), HelpBlock.Paragraph("Drei.")),
            Help.blocks("Eins\nzwei.\n\n- a\n- b\n\nDrei."),
        )
    }
}
