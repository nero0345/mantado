package org.familytasks.app.widget

import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import org.familytasks.app.core.ChangeResult
import org.familytasks.app.core.SyncResponse
import org.familytasks.app.data.MantadoDatabase
import org.familytasks.app.data.Repository
import org.familytasks.app.data.RoomSyncStorage
import org.familytasks.app.data.SyncClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** The circle in the widget "Heute" (D-181). */
@RunWith(RobolectricTestRunner::class)
class TickOffTest {
    private val context = ApplicationProvider.getApplicationContext<android.content.Context>()
    private val db = MantadoDatabase.open(context, null)
    private val client = SyncClient(RoomSyncStorage(db), { req ->
        SyncResponse("1", false, false, emptyList(), req.changes.map { ChangeResult(it.opId, "applied") }, "1:0000:s", "2026-11-21T10:00:00Z")
    }, "node-test")
    private val repo = Repository(db, client, { "me" }) {}

    @After fun close() = db.close()

    @Test
    fun ticksOffOnceAndLeavesTheRestAlone() = runBlocking {
        val milk = repo.createTask("Milch", dueDate = "2026-11-21")
        val bread = repo.createTask("Brot", dueDate = "2026-11-21")
        assertTrue(TickOffActivity.tickOff(repo, milk.id))
        assertTrue(repo.task(milk.id)!!.isDone)
        assertFalse(repo.task(bread.id)!!.isDone)
        // A second tap, or one on a row the widget had not redrawn yet, changes nothing.
        assertFalse(TickOffActivity.tickOff(repo, milk.id))
        assertFalse(TickOffActivity.tickOff(repo, "gone"))
    }

    @Test
    fun everyRowHasItsOwnIntent() {
        val a = TickOffActivity.intent(context, "a")
        val b = TickOffActivity.intent(context, "b")
        assertEquals("a", a.getStringExtra(TickOffActivity.EXTRA_TASK_ID))
        // Intents equal apart from extras would share one PendingIntent.
        assertFalse(a.filterEquals(b))
        assertNotEquals(a.data, b.data)
        assertEquals(TickOffActivity::class.java.name, a.component!!.className)
    }
}
