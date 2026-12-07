package org.familytasks.wear

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The watch app updates itself with the APK from the phone (D-144). */
class WatchUpdaterTest {
    private val own = "org.mantado.app"
    private val key = setOf("d64d")

    @Test
    fun onlyANewerMantadoFromTheSameKeyIsAccepted() {
        assertTrue(WatchUpdater.acceptable(own, 90071, key, own, 90061, key))
        assertFalse(WatchUpdater.acceptable(own, 90061, key, own, 90061, key))
        assertFalse(WatchUpdater.acceptable(own, 90051, key, own, 90061, key))
        assertFalse(WatchUpdater.acceptable("org.other", 90071, key, own, 90061, key))
        assertFalse(WatchUpdater.acceptable(null, 90071, key, own, 90061, key))
        assertFalse(WatchUpdater.acceptable(own, 90071, setOf("beef"), own, 90061, key))
        assertFalse(WatchUpdater.acceptable(own, 90071, emptySet(), own, 90061, key))
        // A rotated key keeps the old one in its history.
        assertTrue(WatchUpdater.acceptable(own, 90071, setOf("d64d", "new"), own, 90061, key))
    }

    @Test
    fun theCardSaysWhatToDo() {
        assertNull(updateText(UpdateState.None))
        assertEquals("Erlauben", updateText(UpdateState.NeedsPermission("0.9.7"))?.second)
        assertEquals(
            "Uhr-App 0.9.7 wird installiert, sobald du Mantado schließt." to "Jetzt installieren",
            updateText(UpdateState.Ready("0.9.7")),
        )
        assertEquals("Installieren", updateText(UpdateState.NeedsConfirm("0.9.7"))?.second)
    }
}
