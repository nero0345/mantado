package org.familytasks.app

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.familytasks.app.ui.mapUri
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** When the app locks (D-205). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AppLockTest {
    private val prefs = ApplicationProvider.getApplicationContext<Context>().getSharedPreferences("lock-test", Context.MODE_PRIVATE)
    private var now = 1_000_000L
    private var secure = true
    private fun lock() = AppLock(prefs, { secure }, { now })

    private fun AppLock.away(ms: Long) {
        onStop()
        now += ms
        onStart()
    }

    @Test
    fun isOffUntilSwitchedOn() {
        val lock = lock()
        lock.onStart()
        lock.away(AppLock.GRACE_MS * 10)
        assertFalse(lock.locked.value)
    }

    @Test
    fun locksAfterAMinuteAwayAndInANewProcess() {
        val lock = lock()
        lock.onStart()
        lock.setEnabled(true)
        assertFalse("switching on does not lock out", lock.locked.value)
        lock.away(AppLock.GRACE_MS - 1)
        assertFalse(lock.locked.value)
        lock.away(AppLock.GRACE_MS)
        assertTrue(lock.locked.value)
        // Going away and coming back quickly is no way around it.
        lock.away(10)
        assertTrue(lock.locked.value)
        lock.unlock()
        assertFalse(lock.locked.value)
        assertTrue(lock().locked.value)
        lock.setEnabled(false)
        assertFalse(lock().locked.value)
    }

    @Test
    fun movingBetweenItsOwnWindowsDoesNotCountAsAway() {
        val lock = lock()
        lock.setEnabled(true)
        lock.onStart()
        lock.onStart()
        lock.onStop()
        now += AppLock.GRACE_MS * 2
        lock.onStart()
        assertFalse(lock.locked.value)
    }

    @Test
    fun withoutAScreenLockThereIsNothingToAskFor() {
        lock().setEnabled(true)
        val locked = lock()
        assertTrue(locked.locked.value)
        secure = false
        assertFalse(lock().locked.value)
        // Removed while Mantado was locked: it opens on the way back.
        locked.onStart()
        assertFalse(locked.locked.value)
    }

    @Test
    fun onlyTaskIdsOpenATask() {
        assertTrue(MainActivity.isTaskId("0248f9c2-aca9-4b16-89f4-76738b21b748"))
        for (bad in listOf("a/b", "", "@new", "../settings")) assertFalse(bad, MainActivity.isTaskId(bad))
    }

    @Test
    fun aPlaceIsEncodedForTheMapsApp() {
        assertEquals("geo:0,0?q=Caf%C3%A9%20%26%20Co%2C%20Hauptstr.%205%23a", mapUri(" Café & Co,\nHauptstr. 5#a ").toString())
    }
}
