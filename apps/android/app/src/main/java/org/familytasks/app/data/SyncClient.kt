package org.familytasks.app.data

// Offline-first sync client, port of packages/shared/src/sync/client.ts.
//
// Each table holds the merged view: last known server state with all pending outbox changes
// applied on top. Every local edit writes the record and appends to the outbox in one
// transaction. A sync uploads the outbox, receives everything new since the cursor and
// re-applies still-pending changes on top of incoming server records.

import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import org.familytasks.app.core.Change
import org.familytasks.app.core.ChangeResult
import org.familytasks.app.core.HybridLogicalClock
import org.familytasks.app.core.SyncRequest
import org.familytasks.app.core.SyncResponse
import org.familytasks.app.core.WRITABLE_FIELDS
import org.familytasks.app.core.isoTimestamp

interface SyncStorage {
    suspend fun <T> transaction(block: suspend () -> T): T
    suspend fun getRecord(entity: String, id: String): JsonObject?
    suspend fun putRecord(entity: String, id: String, record: JsonObject)
    suspend fun deleteRecord(entity: String, id: String)
    suspend fun clearRecords()
    /** Outbox in insertion order. */
    suspend fun outboxAll(): List<Change>
    suspend fun outboxAdd(change: Change)
    suspend fun outboxRemove(opIds: Collection<String>)
    suspend fun getMeta(key: String): String?
    suspend fun setMeta(key: String, value: String?)
}

data class SyncSummary(var pushed: Int = 0, var received: Int = 0, val problems: MutableList<ChangeResult> = mutableListOf(), var reset: Boolean = false)

private const val META_CURSOR = "sync.cursor"
private const val META_HLC = "sync.hlc"
/** Records created locally without an outbox entry, expected from the server (D-092). */
private const val META_PROVISIONAL = "sync.provisional"

fun applyFields(record: JsonObject, fields: JsonObject): JsonObject = JsonObject(record + fields)

private fun JsonObject.isDeleted(): Boolean {
    val v = this["deleted_at"]
    return v != null && v !is JsonNull
}

class SyncClient(
    private val storage: SyncStorage,
    private val transport: suspend (SyncRequest) -> SyncResponse,
    private val nodeId: String,
    private val now: () -> Long = System::currentTimeMillis,
    private val batchSize: Int = 200,
    private val pageSize: Int = 500,
) {
    private var clock = HybridLogicalClock(nodeId, now)
    private var initialized = false
    private val initLock = Mutex()
    private val runLock = Mutex()
    private var running: CompletableDeferred<SyncSummary>? = null
    private var rerun = false

    private suspend fun init() = initLock.withLock {
        if (initialized) return@withLock
        clock = HybridLogicalClock(nodeId, now, storage.getMeta(META_HLC))
        initialized = true
    }

    /** Creates a record locally; only writable fields are sent. */
    suspend fun create(entity: String, id: String, record: JsonObject) {
        val writable = WRITABLE_FIELDS.getValue(entity)
        write(entity, id, JsonObject(record.filterKeys { it in writable }), record)
    }

    suspend fun update(entity: String, id: String, fields: JsonObject) = write(entity, id, fields, null)

    /** Deletes a record; one that is already gone (deleted elsewhere meanwhile) is fine (D-199). */
    suspend fun remove(entity: String, id: String) =
        write(entity, id, JsonObject(mapOf("deleted_at" to JsonPrimitive(isoTimestamp(now())))), null)

    /**
     * Stores a record the server is going to create by itself (follow-up of a recurring task,
     * D-092). Nothing goes to the outbox; the server's record replaces it, and a sync that ends
     * with an empty outbox without it removes it again. An existing record is left alone.
     */
    suspend fun putProvisional(entity: String, id: String, record: JsonObject): Boolean {
        init()
        return storage.transaction {
            if (storage.getRecord(entity, id) != null) return@transaction false
            storage.putRecord(entity, id, record)
            storage.setMeta(META_PROVISIONAL, encodeKeys(provisional() + "$entity:$id"))
            true
        }
    }

    private suspend fun provisional(): List<String> =
        storage.getMeta(META_PROVISIONAL)?.let { Json.parseToJsonElement(it).jsonArray.map { e -> e.jsonPrimitive.content } }.orEmpty()

    private fun encodeKeys(keys: Collection<String>) = JsonArray(keys.map(::JsonPrimitive)).toString()

    /** Outbox empty and server done: provisional records it did not send are not coming. */
    private suspend fun dropUnconfirmed(): Boolean = storage.transaction {
        if (storage.outboxAll().isNotEmpty()) return@transaction false
        val keys = provisional()
        for (k in keys) storage.deleteRecord(k.substringBefore(':'), k.substringAfter(':'))
        if (keys.isNotEmpty()) storage.setMeta(META_PROVISIONAL, null)
        true
    }

    suspend fun pendingCount(): Int = storage.outboxAll().size

    /** Runs sync rounds until the outbox is empty and the server has nothing more. Calls are coalesced. */
    suspend fun sync(): SyncSummary {
        val (deferred, owner) = runLock.withLock {
            val current = running
            if (current != null) {
                rerun = true
                current to false
            } else {
                val d = CompletableDeferred<SyncSummary>()
                running = d
                d to true
            }
        }
        if (!owner) return deferred.await()
        val total = SyncSummary()
        try {
            do {
                runLock.withLock { rerun = false }
                syncUntilIdle(total)
            } while (runLock.withLock { rerun })
            deferred.complete(total)
        } catch (e: Throwable) {
            deferred.completeExceptionally(e)
            throw e
        } finally {
            runLock.withLock { running = null }
        }
        return total
    }

    /** Drops all local data (logout). */
    suspend fun clear() {
        storage.transaction {
            storage.clearRecords()
            storage.outboxRemove(storage.outboxAll().map { it.opId })
            storage.setMeta(META_CURSOR, null)
            storage.setMeta(META_PROVISIONAL, null)
        }
    }

    private suspend fun write(entity: String, id: String, fields: JsonObject, base: JsonObject?) {
        init()
        storage.transaction {
            val existing = base ?: storage.getRecord(entity, id)
            if (existing == null) {
                if (fields.isDeleted()) return@transaction
                error("Unknown $entity $id")
            }
            val hlc = clock.now()
            val merged = applyFields(existing, fields)
            if (merged.isDeleted()) storage.deleteRecord(entity, id) else storage.putRecord(entity, id, merged)
            storage.outboxAdd(Change(UUID.randomUUID().toString(), entity, id, hlc, fields))
            storage.setMeta(META_HLC, clock.current())
        }
    }

    private suspend fun syncUntilIdle(total: SyncSummary) {
        init()
        repeat(10_000) {
            val batch = storage.outboxAll().take(batchSize)
            val cursor = storage.getMeta(META_CURSOR)
            val response = transport(SyncRequest(cursor, batch, pageSize))
            applyResponse(response)
            total.pushed += batch.size
            total.received += response.items.size
            total.reset = total.reset || response.reset
            response.results.filter(::isProblem).forEach { total.problems += it }
            if (!response.hasMore && dropUnconfirmed()) return
        }
        error("Sync did not converge")
    }

    private suspend fun applyResponse(response: SyncResponse) {
        clock.receive(response.serverHlc)
        storage.transaction {
            storage.outboxRemove(response.results.map { it.opId })
            if (response.reset) storage.clearRecords()
            val provisional = provisional().toMutableSet()
            if (provisional.isNotEmpty() && response.items.count { provisional.remove("${it.entity}:${it.id}") } > 0) {
                storage.setMeta(META_PROVISIONAL, encodeKeys(provisional))
            }
            val pending = storage.outboxAll().groupBy { "${it.entity}:${it.id}" }
            for (item in response.items) {
                if (item.op == "remove" || item.data == null) {
                    storage.deleteRecord(item.entity, item.id)
                    continue
                }
                var record: JsonObject = item.data
                for (change in pending["${item.entity}:${item.id}"].orEmpty()) record = applyFields(record, change.fields)
                if (record.isDeleted()) storage.deleteRecord(item.entity, item.id) else storage.putRecord(item.entity, item.id, record)
            }
            storage.setMeta(META_CURSOR, response.cursor)
            storage.setMeta(META_HLC, clock.current())
        }
    }
}

/**
 * A change the server did not take as sent. Superseded fields alone are normal conflict
 * resolution (another device was later), not worth a message; the web app does the same.
 */
fun isProblem(result: ChangeResult): Boolean =
    result.status == "rejected" || (result.status == "partial" && !result.rejectedFields.isNullOrEmpty())
