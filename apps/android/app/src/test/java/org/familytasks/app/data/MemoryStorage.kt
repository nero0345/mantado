package org.familytasks.app.data

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonObject
import org.familytasks.app.core.Change

/** SyncStorage in memory for tests (transaction = one lock, no rollback). */
class MemoryStorage : SyncStorage {
    val records = linkedMapOf<String, JsonObject>()
    val outbox = mutableListOf<Change>()
    val meta = mutableMapOf<String, String>()
    private val lock = Mutex()
    private var depth = 0

    override suspend fun <T> transaction(block: suspend () -> T): T =
        if (depth > 0) block() else lock.withLock { depth++; try { block() } finally { depth-- } }
    override suspend fun getRecord(entity: String, id: String) = records["$entity:$id"]
    override suspend fun putRecord(entity: String, id: String, record: JsonObject) { records["$entity:$id"] = record }
    override suspend fun deleteRecord(entity: String, id: String) { records.remove("$entity:$id") }
    override suspend fun clearRecords() = records.clear()
    override suspend fun outboxAll() = outbox.toList()
    override suspend fun outboxAdd(change: Change) { outbox += change }
    override suspend fun outboxRemove(opIds: Collection<String>) { outbox.removeAll { it.opId in opIds } }
    override suspend fun getMeta(key: String) = meta[key]
    override suspend fun setMeta(key: String, value: String?) { if (value == null) meta.remove(key) else meta[key] = value }
}
