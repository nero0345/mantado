package org.familytasks.app.data

// Attachments on the phone: offline queue for uploads and deletions (Room table pending_files,
// file copies in filesDir/uploads), photo downscaling, previews and opened files in the cache.
// Same rules as apps/web/src/lib/attachments.ts. The metadata itself comes through the sync.

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import java.io.File
import kotlinx.coroutines.CancellationException
import java.io.IOException
import java.util.UUID
import kotlin.math.max
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.familytasks.app.core.Attachment
import org.familytasks.app.core.Entity
import org.familytasks.app.core.toJsonObject
import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.tr

/** Photos are scaled down to this edge length before upload (like the web client). */
const val MAX_IMAGE_EDGE = 2560
private const val JPEG_QUALITY = 85
private val SCALABLE = setOf("image/jpeg", "image/png", "image/webp", "image/heic", "image/heif")
/** Always converted to JPEG: other users' devices may not show HEIC. */
private val CONVERT = setOf("image/heic", "image/heif")

object FileKind {
    const val UPLOAD = "upload"
    const val DELETE = "delete"
}

class AttachmentStore(
    private val context: Context,
    private val db: MantadoDatabase,
    private val api: Api,
    /** Called after something was queued (the sync manager then works through the queue). */
    private val onQueued: () -> Unit,
) {
    private val dao = db.records()
    /** Copies of files waiting for upload; for a local account (D-113) this is where attachments live. */
    val uploadsDir = File(context.filesDir, "uploads")
    private val previewDir = File(context.cacheDir, "previews")
    private val openDir = File(context.cacheDir, "attachments")
    private val lock = Mutex()

    val pending: Flow<List<PendingFileRow>> = dao.observePendingFiles()

    // ------------------------------------------------------------------ queue

    /**
     * Copies the picked files (photos scaled down) and queues them for upload. Returns how many
     * could not be added: too large, no longer there, not allowed, or no space left.
     */
    suspend fun add(taskId: String, uris: List<Uri>): Int = withContext(Dispatchers.IO) {
        uploadsDir.mkdirs()
        val now = System.currentTimeMillis()
        var failed = 0
        uris.forEachIndexed { i, uri ->
            val id = UUID.randomUUID().toString()
            val target = File(uploadsDir, id)
            try {
                if (!addOne(taskId, id, uri, target, now + i)) throw IOException("not added")
            } catch (e: CancellationException) {
                target.delete()
                throw e
            } catch (e: Exception) {
                // The other app answers for the file, with whatever exception it likes.
                android.util.Log.w("Mantado", "attachment not added: ${e.javaClass.simpleName}")
                target.delete()
                failed++
            }
        }
        onQueued()
        failed
    }

    private suspend fun addOne(taskId: String, id: String, uri: Uri, target: File, createdAt: Long): Boolean {
        var name = displayName(uri)
        var mime = mimeType(uri, name)
        if (mime in SCALABLE) {
            val scaled = runCatching { shrink(uri, mime, target) }.getOrElse { target.delete(); false }
            if (scaled) {
                name = name.substringBeforeLast('.') + ".jpg"
                mime = "image/jpeg"
            }
        }
        if (!target.exists()) {
            // Larger than any server accepts: not worth filling the phone with it (D-131).
            val copied = context.contentResolver.openInputStream(uri)?.use { input ->
                target.outputStream().use { copyAtMost(input, it, MAX_COPY_BYTES) }
            }
            if (copied != true) return false
        }
        dao.putPendingFile(PendingFileRow(id, taskId, FileKind.UPLOAD, name, mime, target.length(), target.absolutePath, createdAt, null))
        return true
    }

    suspend fun remove(id: String, taskId: String) {
        val pending = dao.pendingFile(id)
        if (pending?.kind == FileKind.UPLOAD) {
            // Not on the server yet: just drop it.
            pending.path?.let { File(it).delete() }
            dao.deletePendingFile(id)
            return
        }
        dao.putPendingFile(PendingFileRow(id, taskId, FileKind.DELETE, "", "", 0, null, System.currentTimeMillis(), null))
        onQueued()
    }

    suspend fun retry(id: String) {
        dao.setPendingError(id, null)
        onQueued()
    }

    /** Works through the queue in order; stops at the first network problem. Returns false then. */
    suspend fun process(): Boolean = lock.withLock {
        for (row in dao.pendingFiles()) {
            if (row.error != null) continue
            try {
                if (row.kind == FileKind.UPLOAD) upload(row) else delete(row)
            } catch (e: NetworkException) {
                return false
            } catch (e: ApiException) {
                // 507 (storage full) is not temporary: the row gets an error and a retry button.
                if (e.status == 401 || e.status == 429 || (e.status >= 500 && e.status != 507)) return false
                handleRefusal(row, e)
            }
        }
        true
    }

    private suspend fun upload(row: PendingFileRow) {
        val file = row.path?.let(::File)
        if (file == null || !file.exists()) {
            dao.setPendingError(row.id, tr("Die Datei ist auf dem Gerät nicht mehr vorhanden."))
            return
        }
        val attachment = api.uploadAttachment(row.taskId, row.id, file, row.fileName, row.mimeType)
        dao.put(RecordRow(Entity.ATTACHMENT, attachment.id, attachment.toJsonObject().toString()))
        dao.deletePendingFile(row.id)
        file.delete()
    }

    private suspend fun delete(row: PendingFileRow) {
        try {
            api.deleteAttachment(row.id)
        } catch (e: ApiException) {
            if (e.status != 404 && e.status != 410) throw e
        }
        dao.delete(Entity.ATTACHMENT, row.id)
        dao.deletePendingFile(row.id)
        File(previewDir, "${row.id}.jpg").delete()
        File(openDir, row.id).deleteRecursively()
    }

    private suspend fun handleRefusal(row: PendingFileRow, e: ApiException) {
        if (row.kind == FileKind.DELETE) {
            // Not allowed: the file stays, the queue entry goes.
            dao.deletePendingFile(row.id)
            return
        }
        when {
            // The task is still in the outbox: try again after the next sync.
            e.status == 404 && dao.outbox().any { it.entity == Entity.TASK && it.recordId == row.taskId } -> Unit
            e.status == 410 -> {
                row.path?.let { File(it).delete() }
                dao.deletePendingFile(row.id)
            }
            else -> dao.setPendingError(row.id, uploadError(e.status))
        }
    }

    // ------------------------------------------------------------------ reading

    /** Server preview in the cache, or null (no preview, offline). */
    suspend fun preview(attachment: Attachment): File? {
        if (!attachment.hasPreview) return null
        val file = File(previewDir, "${attachment.id}.jpg")
        if (file.exists()) return file
        return runCatching { api.downloadTo("/attachments/${attachment.id}/preview", file); file }.getOrNull()
    }

    /** The file itself, downloaded into the cache under its own name (for viewer apps). */
    suspend fun fetch(attachment: Attachment): File {
        val file = File(File(openDir, attachment.id), safeName(attachment.fileName))
        if (!file.exists()) api.downloadTo("/attachments/${attachment.id}/download", file)
        return file
    }

    /** A file kept on the phone (local account, D-113), copied under its own name for viewer apps. */
    suspend fun openLocal(row: PendingFileRow): File = withContext(Dispatchers.IO) {
        val source = row.path?.let(::File)?.takeIf { it.exists() } ?: throw java.io.FileNotFoundException(row.fileName)
        val file = File(File(openDir, row.id), safeName(row.fileName))
        if (!file.exists()) {
            file.parentFile?.mkdirs()
            source.copyTo(file)
        }
        file
    }

    /**
     * Cached previews and opened files of attachments this device no longer has: deleted, or the
     * task is no longer visible (D-130). Runs after each sync.
     */
    suspend fun pruneCache() = withContext(Dispatchers.IO) {
        val keep = dao.all(Entity.ATTACHMENT).mapNotNull { json ->
            runCatching { kotlinx.serialization.json.Json.parseToJsonElement(json).jsonObject["id"]?.jsonPrimitive?.content }.getOrNull()
        }.toMutableSet()
        dao.pendingFiles().forEach { keep += it.id }
        previewDir.listFiles()?.forEach { if (it.name.removeSuffix(".jpg") !in keep) it.delete() }
        openDir.listFiles()?.forEach { if (it.name !in keep) it.deleteRecursively() }
    }

    /** Logout: queue and all local copies go. */
    suspend fun clear() = withContext(Dispatchers.IO) {
        dao.clearPendingFiles()
        uploadsDir.deleteRecursively()
        previewDir.deleteRecursively()
        openDir.deleteRecursively()
    }

    // ------------------------------------------------------------------ helpers

    private fun displayName(uri: Uri): String {
        val fromProvider = runCatching {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) else null
            }
        }.getOrNull()
        return safeName(fromProvider ?: uri.lastPathSegment ?: tr("Datei"))
    }

    private fun mimeType(uri: Uri, name: String): String =
        context.contentResolver.getType(uri)
            ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase())
            ?: "application/octet-stream"

    /**
     * Decodes the photo (ImageDecoder applies the EXIF rotation) and writes a JPEG of at most
     * MAX_IMAGE_EDGE px. Returns false when the original is small enough and should stay as it is.
     */
    private fun shrink(uri: Uri, mime: String, target: File): Boolean {
        var scale = 1.0
        val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { decoder, info, _ ->
            val edge = max(info.size.width, info.size.height)
            scale = if (edge > MAX_IMAGE_EDGE) MAX_IMAGE_EDGE.toDouble() / edge else 1.0
            if (scale < 1.0) decoder.setTargetSize((info.size.width * scale).roundToInt(), (info.size.height * scale).roundToInt())
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        }
        try {
            if (scale == 1.0 && mime !in CONVERT) return false
            target.outputStream().use { out ->
                // JPEG has no alpha: paint transparent areas white, like the web client.
                val opaque = if (bitmap.hasAlpha()) bitmap.copy(Bitmap.Config.ARGB_8888, true).also { b ->
                    android.graphics.Canvas(b).drawColor(android.graphics.Color.WHITE, android.graphics.PorterDuff.Mode.DST_OVER)
                } else bitmap
                opaque.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, out)
                if (opaque !== bitmap) opaque.recycle()
            }
            return true
        } finally {
            bitmap.recycle()
        }
    }
}

fun uploadError(status: Int): String = when (status) {
    413 -> tr("Die Datei ist zu groß für den Server.")
    507 -> tr("Der Speicher für Anhänge ist voll. Erst andere Anhänge löschen.")
    404 -> tr("Die Aufgabe ist nicht (mehr) sichtbar.")
    403 -> tr("Keine Berechtigung.")
    else -> tr("Hochladen fehlgeschlagen ({status}).", "status" to status)
}

/** File name for the local cache: no path separators or control characters. */
fun safeName(name: String): String =
    name.substringAfterLast('/').substringAfterLast('\\').filter { it >= ' ' && it !in "\"<>:|?*" }.trim().trimStart('.')
        .take(200).ifEmpty { tr("Datei") }

/** "1,5" or "1.5", without a trailing zero. */
private fun oneDecimal(value: Double): String =
    String.format(I18n.locale, "%.1f", value).removeSuffix(",0").removeSuffix(".0")

fun formatBytes(bytes: Long): String = when {
    bytes < 1024 -> "$bytes B"
    bytes < 1024 * 1024 -> "${(bytes / 1024.0).roundToInt()} KB"
    bytes < 1024L * 1024 * 1024 -> oneDecimal(bytes / 1024.0 / 1024.0) + " MB"
    else -> oneDecimal(bytes / 1024.0 / 1024.0 / 1024.0) + " GB"
}

/** Copies until the end of [input]; false (and stops) once more than [limit] bytes came. */
internal fun copyAtMost(input: java.io.InputStream, output: java.io.OutputStream, limit: Long): Boolean {
    val buffer = ByteArray(64 * 1024)
    var total = 0L
    while (true) {
        val n = input.read(buffer)
        if (n < 0) return true
        total += n
        if (total > limit) return false
        output.write(buffer, 0, n)
    }
}

/** Upper bound for one local copy; the server limit (MAX_ATTACHMENT_MB, 25 by default) is lower. */
internal const val MAX_COPY_BYTES = 200L * 1024 * 1024

/** What to tell someone when [failed] files could not be added. */
fun notAddedText(failed: Int): String =
    if (failed == 1) tr("Eine Datei ließ sich nicht hinzufügen.") else tr("{n} Dateien ließen sich nicht hinzufügen.", "n" to failed)
