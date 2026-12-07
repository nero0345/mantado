package org.familytasks.wear

import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.Lang
import org.familytasks.wearlink.WatchTask
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The watch follows its own system language (D-115). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "en-rGB")
class WatchEnglishTest {
    @Test
    fun englishWatchTranslatesTexts() {
        assertEquals(Lang.EN, I18n.lang)
        val today = "2026-11-21"
        assertEquals("Overdue, Wed 18/11", watchMeta(WatchTask("old", "Steuer", "2026-11-18"), today))
        assertEquals("1 attachment", watchMeta(WatchTask("x", "X", today, attachments = 1), today))
        assertEquals("Waiting for the phone", capturedStatus(false))
        assertEquals(
            "Watch app 0.9.7 has arrived from the phone. Allow Mantado once to install apps." to "Allow",
            updateText(UpdateState.NeedsPermission("0.9.7")),
        )
    }
}
