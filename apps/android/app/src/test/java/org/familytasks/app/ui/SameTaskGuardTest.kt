package org.familytasks.app.ui

import org.familytasks.app.core.Task
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The first "Anlegen" stops at an open task that means the same, a second, deliberate one does not (D-220). */
class SameTaskGuardTest {
    private var now = 1_000L
    private val guard = SameTaskGuard { now }
    private val same = listOf(Task(id = "t", title = "Auto Waschen", creatorId = "me", createdAt = ""))

    @Test
    fun asksOncePerTitle() {
        assertFalse(guard.stop("Garten", emptyList()))
        assertTrue(guard.stop("Autowäsche", same))
        assertTrue(guard.asked("Autowäsche", same))
        now += 100
        assertTrue("a double tap", guard.stop("Autowäsche", same))
        now += 500
        assertFalse(guard.stop("Autowäsche", same))
        assertTrue("another title", guard.stop("Waschen Auto", same))
        guard.reset()
        now += 500
        assertTrue("after creating", guard.stop("Waschen Auto", same))
    }
}
