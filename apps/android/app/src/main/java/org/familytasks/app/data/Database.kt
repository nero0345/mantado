package org.familytasks.app.data

// Local database (Room). Records are stored as JSON per entity, like the web client stores them in
// IndexedDB (D-061): the sync protocol stays the same on all platforms, and a new server field
// needs no migration here. Several households' worth of tasks are decoded in memory without effort.

import android.content.Context
import androidx.room.AutoMigration
import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Upsert
import androidx.room.withTransaction
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.familytasks.app.core.Change

@Entity(tableName = "records", primaryKeys = ["entity", "id"])
data class RecordRow(val entity: String, val id: String, val json: String)

@Entity(tableName = "outbox", indices = [Index(value = ["op_id"], unique = true)])
data class OutboxRow(
    @PrimaryKey(autoGenerate = true) val seq: Long = 0,
    @ColumnInfo(name = "op_id") val opId: String,
    val entity: String,
    @ColumnInfo(name = "record_id") val recordId: String,
    val hlc: String,
    val fields: String,
)

/** Attachment work waiting for the network. Uploads point to a copy of the file in filesDir. */
@Entity(tableName = "pending_files", indices = [Index(value = ["task_id"])])
data class PendingFileRow(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "task_id") val taskId: String,
    /** upload or delete */
    val kind: String,
    @ColumnInfo(name = "file_name") val fileName: String,
    @ColumnInfo(name = "mime_type") val mimeType: String,
    @ColumnInfo(name = "size_bytes") val sizeBytes: Long,
    /** Absolute path of the local copy (uploads only). */
    val path: String?,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    /** Set when the server refused it for good; the user decides. */
    val error: String?,
)

@Entity(tableName = "meta")
data class MetaRow(@PrimaryKey val key: String, val value: String?)

@Dao
interface RecordDao {
    @Query("SELECT json FROM records WHERE entity = :entity AND id = :id")
    suspend fun get(entity: String, id: String): String?

    @Query("SELECT json FROM records WHERE entity = :entity")
    suspend fun all(entity: String): List<String>

    @Query("SELECT json FROM records WHERE entity = :entity")
    fun observe(entity: String): Flow<List<String>>

    @Upsert
    suspend fun put(row: RecordRow)

    @Query("DELETE FROM records WHERE entity = :entity AND id = :id")
    suspend fun delete(entity: String, id: String)

    @Query("DELETE FROM records")
    suspend fun clear()

    @Query("SELECT * FROM records")
    suspend fun allRows(): List<RecordRow>

    @Upsert
    suspend fun putAll(rows: List<RecordRow>)

    @Query("DELETE FROM records WHERE entity = :entity")
    suspend fun deleteEntity(entity: String)

    @Query("SELECT * FROM outbox ORDER BY seq")
    suspend fun outbox(): List<OutboxRow>

    @Query("SELECT COUNT(*) FROM outbox")
    fun observeOutboxSize(): Flow<Int>

    @Insert
    suspend fun outboxAdd(row: OutboxRow)

    @Query("DELETE FROM outbox WHERE op_id IN (:opIds)")
    suspend fun outboxRemove(opIds: List<String>)

    /** Rewrites queued changes in place (moving a local account to a server, restoring a backup). */
    @Upsert
    suspend fun outboxPut(rows: List<OutboxRow>)

    @Query("SELECT value FROM meta WHERE `key` = :key")
    suspend fun meta(key: String): String?

    @Query("SELECT value FROM meta WHERE `key` = :key")
    fun observeMeta(key: String): Flow<String?>

    @Upsert
    suspend fun setMeta(row: MetaRow)

    @Query("DELETE FROM meta")
    suspend fun clearMeta()

    @Query("SELECT * FROM meta")
    suspend fun allMeta(): List<MetaRow>

    // ---------------------------------------------------------------- attachments

    @Query("SELECT * FROM pending_files ORDER BY created_at")
    suspend fun pendingFiles(): List<PendingFileRow>

    @Query("SELECT * FROM pending_files ORDER BY created_at")
    fun observePendingFiles(): Flow<List<PendingFileRow>>

    @Query("SELECT * FROM pending_files WHERE id = :id")
    suspend fun pendingFile(id: String): PendingFileRow?

    @Upsert
    suspend fun putPendingFile(row: PendingFileRow)

    @Query("UPDATE pending_files SET error = :error WHERE id = :id")
    suspend fun setPendingError(id: String, error: String?)

    @Query("DELETE FROM pending_files WHERE id = :id")
    suspend fun deletePendingFile(id: String)

    @Query("DELETE FROM pending_files")
    suspend fun clearPendingFiles()
}

@Database(
    entities = [RecordRow::class, OutboxRow::class, MetaRow::class, PendingFileRow::class],
    version = 2,
    exportSchema = true,
    // 2: queue for attachment uploads (phase 4)
    autoMigrations = [AutoMigration(from = 1, to = 2)],
)
abstract class MantadoDatabase : RoomDatabase() {
    abstract fun records(): RecordDao

    companion object {
        fun open(context: Context, name: String? = "mantado.db"): MantadoDatabase =
            (if (name == null) Room.inMemoryDatabaseBuilder(context, MantadoDatabase::class.java)
            else Room.databaseBuilder(context, MantadoDatabase::class.java, name)).build()
    }
}

/** SyncStorage on Room. */
class RoomSyncStorage(private val db: MantadoDatabase) : SyncStorage {
    private val dao = db.records()

    override suspend fun <T> transaction(block: suspend () -> T): T = db.withTransaction { block() }
    override suspend fun getRecord(entity: String, id: String): JsonObject? = dao.get(entity, id)?.let { Json.parseToJsonElement(it).jsonObject }
    override suspend fun putRecord(entity: String, id: String, record: JsonObject) = dao.put(RecordRow(entity, id, record.toString()))
    override suspend fun deleteRecord(entity: String, id: String) = dao.delete(entity, id)
    override suspend fun clearRecords() = dao.clear()
    override suspend fun outboxAll(): List<Change> =
        dao.outbox().map { Change(it.opId, it.entity, it.recordId, it.hlc, Json.parseToJsonElement(it.fields).jsonObject) }
    override suspend fun outboxAdd(change: Change) =
        dao.outboxAdd(OutboxRow(opId = change.opId, entity = change.entity, recordId = change.id, hlc = change.hlc, fields = change.fields.toString()))
    override suspend fun outboxRemove(opIds: Collection<String>) {
        opIds.chunked(500).forEach { dao.outboxRemove(it) }
    }
    override suspend fun getMeta(key: String): String? = dao.meta(key)
    override suspend fun setMeta(key: String, value: String?) = dao.setMeta(MetaRow(key, value))
}
