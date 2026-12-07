package org.familytasks.app.data

// Backup of a local account (D-113): one ZIP with mantado-backup.json (profile, device settings,
// all records, the queued changes and the attachment list) and the attachment files under files/.
// The queued changes come along so a restored account can still move to a server later.

import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.familytasks.app.core.Device
import org.familytasks.app.core.Me
import org.familytasks.app.core.WireJson
import org.familytasks.wearlink.tr

class BackupException(message: String) : Exception(message)

@Serializable
data class BackupRecord(val entity: String, val id: String, val data: JsonObject)

@Serializable
data class BackupChange(val opId: String, val entity: String, val recordId: String, val hlc: String, val fields: JsonObject)

@Serializable
data class BackupFile(
    val id: String,
    val taskId: String,
    val kind: String,
    val fileName: String,
    val mimeType: String,
    val sizeBytes: Long,
    val createdAt: Long,
    val error: String? = null,
)

@Serializable
data class BackupData(
    val format: String = Backup.FORMAT,
    val version: Int = Backup.VERSION,
    val createdAt: String,
    val me: Me,
    val device: Device,
    val records: List<BackupRecord>,
    val outbox: List<BackupChange>,
    val meta: Map<String, String?>,
    val files: List<BackupFile>,
)

object Backup {
    const val FORMAT = "mantado-backup"
    const val VERSION = 1
    const val INDEX = "mantado-backup.json"
    private const val FILES = "files/"
    private val ID = Regex("^[0-9a-fA-F-]{36}$")

    fun encode(data: BackupData): String = WireJson.encodeToString(BackupData.serializer(), data)

    fun decode(text: String): BackupData {
        val data = runCatching { WireJson.decodeFromString(BackupData.serializer(), text) }
            .getOrElse { throw BackupException(tr("Die Datei ist keine Mantado-Sicherung.")) }
        if (data.format != FORMAT) throw BackupException(tr("Die Datei ist keine Mantado-Sicherung."))
        if (data.version > VERSION) throw BackupException(tr("Die Sicherung stammt aus einer neueren Mantado-Version. Bitte zuerst die App aktualisieren."))
        if (data.files.any { !ID.matches(it.id) }) throw BackupException(tr("Die Sicherung ist beschädigt."))
        return data
    }

    /** Writes the ZIP; [fileFor] gives the local copy of an attachment (missing ones are skipped). */
    fun write(out: OutputStream, data: BackupData, fileFor: (BackupFile) -> File?) {
        ZipOutputStream(out.buffered()).use { zip ->
            zip.putNextEntry(ZipEntry(INDEX))
            zip.write(encode(data).toByteArray())
            zip.closeEntry()
            for (f in data.files) {
                val file = fileFor(f)?.takeIf { it.exists() } ?: continue
                zip.putNextEntry(ZipEntry(FILES + f.id))
                file.inputStream().use { it.copyTo(zip) }
                zip.closeEntry()
            }
        }
    }

    /**
     * Reads the ZIP. Attachment files go into [staging] under their id; only ids listed in the
     * index are kept, so entry names from the archive never become paths of their own.
     */
    fun read(input: InputStream, staging: File): BackupData {
        staging.deleteRecursively()
        staging.mkdirs()
        var data: BackupData? = null
        val found = mutableSetOf<String>()
        ZipInputStream(input.buffered()).use { zip ->
            while (true) {
                val entry = zip.nextEntry ?: break
                when {
                    entry.isDirectory -> Unit
                    entry.name == INDEX -> data = decode(zip.readBytes().decodeToString())
                    entry.name.startsWith(FILES) && ID.matches(entry.name.removePrefix(FILES)) -> {
                        val id = entry.name.removePrefix(FILES)
                        File(staging, id).outputStream().use { zip.copyTo(it) }
                        found += id
                    }
                }
            }
        }
        val result = data ?: throw BackupException(tr("Die Datei ist keine Mantado-Sicherung."))
        // Files not named in the index are dropped; listed files without content stay as rows with an error.
        val listed = result.files.map { it.id }.toSet()
        staging.listFiles()?.filter { it.name !in listed }?.forEach { it.delete() }
        return result.copy(files = result.files.map { if (it.id in found || it.kind != FileKind.UPLOAD) it else it.copy(error = tr("Die Datei fehlte in der Sicherung.")) })
    }

    fun record(row: RecordRow) = BackupRecord(row.entity, row.id, Json.parseToJsonElement(row.json).jsonObject)
    fun change(row: OutboxRow) = BackupChange(row.opId, row.entity, row.recordId, row.hlc, Json.parseToJsonElement(row.fields).jsonObject)
    fun file(row: PendingFileRow) = BackupFile(row.id, row.taskId, row.kind, row.fileName, row.mimeType, row.sizeBytes, row.createdAt, row.error)
}
