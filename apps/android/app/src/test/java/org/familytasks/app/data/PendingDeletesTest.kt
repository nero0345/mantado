package org.familytasks.app.data

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Deleting with "Rückgängig" (D-154). */
@OptIn(ExperimentalCoroutinesApi::class)
class PendingDeletesTest {
    @Test
    fun hidesAtOnceAndDeletesWhenTheTimeIsUp() = runTest {
        val deleted = mutableListOf<String>()
        val p = PendingDeletes(backgroundScope) { deleted += it }
        p.delete(listOf("a", "b"), "2 Einträge entfernt")
        assertEquals(setOf("a", "b"), p.hidden.value)
        advanceTimeBy(PendingDeletes.UNDO_MS - 1)
        assertTrue(deleted.isEmpty())
        advanceTimeBy(2)
        runCurrent()
        assertEquals(listOf("a", "b"), deleted)
        assertTrue(p.hidden.value.isEmpty())
    }

    @Test
    fun undoBringsThemBackAndDeletesNothing() = runTest {
        val deleted = mutableListOf<String>()
        val p = PendingDeletes(backgroundScope) { deleted += it }
        val d = p.delete(listOf("a"), "„Milch“ gelöscht")!!
        p.undo(d)
        assertTrue(p.hidden.value.isEmpty())
        advanceTimeBy(PendingDeletes.UNDO_MS * 2)
        runCurrent()
        assertTrue(deleted.isEmpty())
    }

    @Test
    fun flushDeletesRightAwayAndOnlyOnce() = runTest {
        val deleted = mutableListOf<String>()
        val p = PendingDeletes(backgroundScope) { deleted += it }
        p.delete(listOf("a"), "x")
        p.flush()
        assertEquals(listOf("a"), deleted)
        advanceTimeBy(PendingDeletes.UNDO_MS * 2)
        runCurrent()
        assertEquals(listOf("a"), deleted)
    }

    @Test
    fun listsLeaveOutHiddenTasksAndTheirSubtasks() {
        val tasks = listOf("a" to null, "a1" to "a", "b" to null)
        assertEquals(listOf("b" to null), withoutHidden(tasks, setOf("a"), { it.first }, { it.second }))
        assertEquals(tasks, withoutHidden(tasks, emptySet(), { it.first }, { it.second }))
    }
}
