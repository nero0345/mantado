package org.familytasks.app.data

import org.familytasks.app.core.ChangeResult
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Which sync results the app reports as "not accepted". */
class SyncProblemsTest {
    @Test
    fun `refused changes are reported`() {
        assertTrue(isProblem(ChangeResult("op", "rejected", reason = "invalid")))
        assertTrue(isProblem(ChangeResult("op", "partial", reason = "forbidden", rejectedFields = listOf("title"))))
    }

    @Test
    fun `a later edit from another device is not an error`() {
        assertFalse(isProblem(ChangeResult("op", "applied")))
        assertFalse(isProblem(ChangeResult("op", "partial", supersededFields = listOf("status"))))
        assertFalse(isProblem(ChangeResult("op", "partial", rejectedFields = emptyList(), supersededFields = listOf("title"))))
    }
}
