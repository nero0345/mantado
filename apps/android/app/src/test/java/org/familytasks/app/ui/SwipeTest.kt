package org.familytasks.app.ui

import org.familytasks.app.core.Task
import org.familytasks.app.core.TaskStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Swiping left on a task row (D-105, D-150), the same rule as in the web client. */
class SwipeTest {
    private fun task(status: String = TaskStatus.OPEN, access: String = "full") =
        Task(id = "a", title = "Müll", status = status, access = access, creatorId = "u", createdAt = "2026-12-08T08:00:00Z")

    @Test
    fun postponesOpenTasks() {
        assertEquals(LeftSwipe.POSTPONE, leftSwipe(task()))
        assertEquals(LeftSwipe.POSTPONE, leftSwipe(task(TaskStatus.IN_PROGRESS, "assignee")))
    }

    @Test
    fun deletesDoneTasksOnlyForWhoeverMayDeleteThem() {
        assertEquals(LeftSwipe.DELETE, leftSwipe(task(TaskStatus.DONE)))
        assertNull(leftSwipe(task(TaskStatus.DONE, "assignee")))
    }
}
