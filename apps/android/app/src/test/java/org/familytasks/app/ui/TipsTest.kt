package org.familytasks.app.ui

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.familytasks.wearlink.Lang
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** "Wusstest du?" on the start page (D-180), fed by the section "tips" of help.json. */
@RunWith(RobolectricTestRunner::class)
class TipsTest {
    @Test
    fun hasTheAndroidTipsWithTheirDetails() {
        val tips = Help.tips(Lang.DE)
        val ids = tips.map { it.id }
        assertTrue("tip-swipe" in ids)
        assertTrue("tip-keyboard" !in ids)
        for (lang in Lang.entries) for (tip in Help.tips(lang)) {
            assertTrue(tip.id, tip.title.isNotBlank() && tip.body.isNotBlank())
            assertNotNull("${tip.id} → ${tip.more}", tip.more?.let { Help.item(it, lang) })
        }
        // They are in the help as well, as the first section.
        assertEquals(Tips.SECTION, Help.sections(Lang.DE).first().id)
    }

    @Test
    fun theIntroductionCoversOnlyTipsThatExist() {
        val ids = Help.tips(Lang.DE).map { it.id }.toSet()
        assertTrue(Tips.IN_INTRO.toString(), ids.containsAll(Tips.IN_INTRO))
        // Something is left for whoever saw the introduction.
        assertTrue(Tips.unseen(Help.tips(Lang.DE), Tips.IN_INTRO).isNotEmpty())
    }

    @Test
    fun remembersWhatThisDeviceHasSeen() {
        val prefs = ApplicationProvider.getApplicationContext<Context>().getSharedPreferences("ui-test", Context.MODE_PRIVATE)
        val tips = Help.tips(Lang.DE)
        assertEquals(tips, Tips.unseen(tips, Tips.seen(prefs)))
        Tips.markSeen(prefs, listOf(tips[0].id))
        Tips.markSeen(prefs, Tips.IN_INTRO)
        val left = Tips.unseen(tips, Tips.seen(prefs))
        assertTrue(tips[0].id !in left.map { it.id })
        assertTrue(left.none { it.id in Tips.IN_INTRO })
        // A new tip in a later version is not in the set, so it shows up.
        assertTrue(Tips.unseen(tips + Tip("tip-new", "Neu", "Neu.", null), Tips.seen(prefs)).any { it.id == "tip-new" })
    }
}
