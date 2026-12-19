package org.familytasks.app.sync

import org.familytasks.app.core.Device
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// Another device switched this one's notifications (D-188): the phone takes the server's values over.
class DeviceRefreshTest {
    private val mine = Device(id = "d1", userId = "u1", name = "Pixel", platform = "android", pushKind = "poll", quietStart = "22:00", quietEnd = "07:00")

    @Test
    fun sameSettingsAreNotAChange() {
        // Other fields (last seen, current) change all the time and do not count.
        assertFalse(differs(mine, mine.copy(lastSeenAt = "2026-12-19T08:00:00Z", current = true)))
    }

    @Test
    fun switchedOffElsewhere() {
        assertTrue(differs(mine, mine.copy(notificationsEnabled = false)))
    }

    @Test
    fun quietHoursAndDaysChangedElsewhere() {
        assertTrue(differs(mine, mine.copy(quietStart = null, quietEnd = null)))
        assertTrue(differs(mine, mine.copy(notifyDays = listOf(1, 2, 3, 4, 5))))
    }
}
