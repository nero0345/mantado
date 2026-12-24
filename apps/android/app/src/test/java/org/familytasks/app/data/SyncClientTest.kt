package org.familytasks.app.data

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonPrimitive
import org.familytasks.app.core.ChangeResult
import org.familytasks.app.core.SyncItem
import org.familytasks.app.core.SyncRequest
import org.familytasks.app.core.SyncResponse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private fun obj(vararg pairs: Pair<String, Any?>) = JsonObject(pairs.associate { (k, v) ->
    k to when (v) {
        null -> kotlinx.serialization.json.JsonNull
        is String -> JsonPrimitive(v)
        is Number -> JsonPrimitive(v)
        is Boolean -> JsonPrimitive(v)
        else -> v as kotlinx.serialization.json.JsonElement
    }
})

private fun response(
    items: List<SyncItem> = emptyList(),
    results: List<ChangeResult> = emptyList(),
    cursor: String = "1",
    hasMore: Boolean = false,
    reset: Boolean = false,
) = SyncResponse(cursor, reset, hasMore, items, results, "1700000000000:0000:server", "2026-11-21T10:00:00Z")

class SyncClientTest {
    private val storage = MemoryStorage()
    private val requests = mutableListOf<SyncRequest>()

    private fun client(handler: (SyncRequest) -> SyncResponse) =
        SyncClient(storage, { req -> requests += req; handler(req) }, "node-a")

    private fun applied(req: SyncRequest) = req.changes.map { ChangeResult(it.opId, "applied") }

    @Test
    fun deletingARecordThatIsAlreadyGoneIsNoErrorAndSendsNothing() = runTest {
        val c = client { response(results = applied(it)) }
        c.remove("task", "gone")
        assertTrue(storage.outbox.isEmpty())
        assertTrue(runCatching { c.update("task", "gone", obj("title" to "x")) }.isFailure)
    }

    @Test
    fun createWritesRecordAndOutboxAndSyncClearsIt() = runTest {
        val c = client { response(results = applied(it)) }
        c.create("task", "t1", obj("id" to "t1", "title" to "Milch", "creator_id" to "u1", "postpone_count" to 0))
        assertEquals("Milch", storage.records["task:t1"]!!["title"]!!.jsonPrimitive.content)
        // Only writable fields go to the server.
        assertEquals(setOf("title"), storage.outbox.single().fields.keys)

        val summary = c.sync()
        assertEquals(1, summary.pushed)
        assertTrue(storage.outbox.isEmpty())
        assertEquals("1", storage.meta["sync.cursor"])
        assertNull(requests.single().cursor)
    }

    @Test
    fun pendingChangesStayOnTopOfIncomingRecords() = runTest {
        storage.records["task:t1"] = obj("id" to "t1", "title" to "alt", "status" to "open")
        lateinit var c: SyncClient
        var round = 0
        c = SyncClient(storage, { req ->
            requests += req
            round++
            if (round == 1) {
                // The user edits the title while the request is on the way; the server answer
                // carries a newer status from another device but still the old title.
                c.update("task", "t1", obj("title" to "lokal"))
                response(items = listOf(SyncItem("task", "t1", 5, "upsert", obj("id" to "t1", "title" to "alt", "status" to "done"))), cursor = "5")
            } else {
                response(results = applied(req), cursor = "6")
            }
        }, "node-a")
        c.sync()
        val record = storage.records["task:t1"]!!
        assertEquals("lokal", record["title"]!!.jsonPrimitive.content)
        assertEquals("done", record["status"]!!.jsonPrimitive.content)
        assertEquals(2, round)
        assertEquals(setOf("title"), requests[1].changes.single().fields.keys)
        assertTrue(storage.outbox.isEmpty())
    }

    @Test
    fun removeItemsAndTombstonesDeleteLocally() = runTest {
        storage.records["task:t1"] = obj("id" to "t1")
        storage.records["task:t2"] = obj("id" to "t2")
        val c = client {
            response(items = listOf(
                SyncItem("task", "t1", 2, "remove"),
                SyncItem("task", "t2", 3, "upsert", obj("id" to "t2", "deleted_at" to "2026-11-21T09:00:00Z")),
            ), cursor = "3")
        }
        c.sync()
        assertTrue(storage.records.isEmpty())
    }

    @Test
    fun resetDropsEverythingButKeepsPendingChanges() = runTest {
        storage.records["task:old"] = obj("id" to "old")
        storage.records["task:t1"] = obj("id" to "t1", "title" to "a")
        val c = client { req ->
            if (req.changes.isEmpty()) response(cursor = "9")
            else response(reset = true, results = applied(req), items = listOf(SyncItem("task", "t1", 9, "upsert", obj("id" to "t1", "title" to "b"))), cursor = "9")
        }
        c.update("task", "t1", obj("title" to "b"))
        val summary = c.sync()
        assertTrue(summary.reset)
        assertEquals(setOf("task:t1"), storage.records.keys)
    }

    @Test
    fun rejectedChangesAreReportedAndLeaveTheOutbox() = runTest {
        storage.records["task:t1"] = obj("id" to "t1", "title" to "a")
        val c = client { req -> response(results = req.changes.map { ChangeResult(it.opId, "rejected", reason = "forbidden") }) }
        c.update("task", "t1", obj("title" to "b"))
        val summary = c.sync()
        assertEquals("forbidden", summary.problems.single().reason)
        assertTrue(storage.outbox.isEmpty())
    }

    @Test
    fun pagesUntilTheServerHasNothingMore() = runTest {
        val c = client { req ->
            when (req.cursor) {
                null -> response(items = listOf(SyncItem("label", "l1", 1, "upsert", obj("id" to "l1"))), cursor = "1", hasMore = true)
                else -> response(items = listOf(SyncItem("label", "l2", 2, "upsert", obj("id" to "l2"))), cursor = "2")
            }
        }
        assertEquals(2, c.sync().received)
        assertEquals(listOf(null, "1"), requests.map { it.cursor })
        assertEquals("2", storage.meta["sync.cursor"])
    }

    @Test
    fun concurrentSyncCallsShareOneRun() = runTest {
        val gate = CompletableDeferred<Unit>()
        var calls = 0
        val c = SyncClient(storage, { calls++; gate.await(); response() }, "node-a")
        val a = async { c.sync() }
        val b = async { c.sync() }
        testScheduler.advanceUntilIdle()
        gate.complete(Unit)
        a.await(); b.await()
        // First run plus one re-run for the call that came in while it was busy.
        assertEquals(2, calls)
    }

    @Test
    fun provisionalRecordsWaitForTheServer() = runTest {
        // D-092: the preview stays until the server sends the record, without an outbox entry.
        var serverHasIt = false
        val c = client { req ->
            response(results = applied(req), items = if (serverHasIt) listOf(SyncItem("task", "f1", 5, "upsert", obj("id" to "f1", "title" to "Server"))) else emptyList())
        }
        storage.records["task:t1"] = obj("id" to "t1", "status" to "open")
        c.update("task", "t1", obj("status" to "done"))
        assertTrue(c.putProvisional("task", "f1", obj("id" to "f1", "title" to "Vorschau")))
        assertEquals(false, c.putProvisional("task", "f1", obj("id" to "f1", "title" to "nochmal")))
        assertEquals(1, storage.outbox.size)

        serverHasIt = true
        c.sync()
        assertEquals("Server", storage.records["task:f1"]!!["title"]!!.jsonPrimitive.content)
        serverHasIt = false
        c.sync()
        assertEquals("Server", storage.records["task:f1"]!!["title"]!!.jsonPrimitive.content)
    }

    @Test
    fun provisionalRecordsTheServerDidNotCreateAreRemoved() = runTest {
        val c = client { req -> response(results = req.changes.map { ChangeResult(it.opId, "rejected", reason = "deleted") }) }
        storage.records["task:t1"] = obj("id" to "t1", "status" to "open")
        c.update("task", "t1", obj("status" to "done"))
        c.putProvisional("task", "f1", obj("id" to "f1", "title" to "Vorschau"))
        c.sync()
        assertNull(storage.records["task:f1"])
        assertNull(storage.meta["sync.provisional"])
    }

    @Test
    fun clockSurvivesRestart() = runTest {
        storage.records["task:t1"] = obj("id" to "t1")
        val c = client { response(results = applied(it)) }
        c.update("task", "t1", obj("title" to "x"))
        val first = storage.outbox.single().hlc
        val restarted = SyncClient(storage, { response(results = applied(it)) }, "node-a", now = { 0L })
        restarted.update("task", "t1", obj("title" to "y"))
        assertTrue(storage.outbox.last().hlc > first)
    }
}
