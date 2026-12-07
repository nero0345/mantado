package org.familytasks.app.data

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.file.Files
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class BackupTest {
    private val account = LocalAccount.create("Clara", "Pixel", "Europe/Berlin", "2026-12-05T10:00:00.000Z")
    private val fileId = "3f1c2a4e-1111-4222-8333-944455556666"
    private val data = BackupData(
        createdAt = "2026-12-05T11:00:00.000Z",
        me = account.me,
        device = account.device,
        records = listOf(BackupRecord("task", "t1", JsonObject(mapOf("id" to JsonPrimitive("t1"), "title" to JsonPrimitive("Müll"))))),
        outbox = listOf(BackupChange("op1", "task", "t1", "000001764930000000-0000-n", JsonObject(mapOf("title" to JsonPrimitive("Müll"))))),
        meta = mapOf("hlc" to "000001764930000000-0000-n", "cursor" to null),
        files = listOf(BackupFile(fileId, "t1", FileKind.UPLOAD, "Zettel.jpg", "image/jpeg", 3, 1764930000000)),
    )
    private val tmp: File = Files.createTempDirectory("backup").toFile()

    private fun zip(vararg entries: Pair<String, ByteArray>): ByteArray = ByteArrayOutputStream().also { out ->
        ZipOutputStream(out).use { z -> entries.forEach { (name, bytes) -> z.putNextEntry(ZipEntry(name)); z.write(bytes); z.closeEntry() } }
    }.toByteArray()

    @Test
    fun roundTripKeepsEverything() {
        val source = File(tmp, "src").apply { writeBytes(byteArrayOf(1, 2, 3)) }
        val out = ByteArrayOutputStream()
        Backup.write(out, data) { source }
        val staging = File(tmp, "staging")
        val read = Backup.read(ByteArrayInputStream(out.toByteArray()), staging)
        assertEquals(data, read)
        assertEquals(listOf(1, 2, 3), File(staging, fileId).readBytes().map { it.toInt() })
    }

    @Test
    fun foreignEntriesNeverBecomeFiles() {
        val bytes = zip(
            Backup.INDEX to Backup.encode(data).toByteArray(),
            "files/../../evil" to byteArrayOf(9),
            "files/$fileId/../x" to byteArrayOf(9),
            "files/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" to byteArrayOf(9),
            "other.txt" to byteArrayOf(9),
        )
        val staging = File(tmp, "staging")
        val read = Backup.read(ByteArrayInputStream(bytes), staging)
        assertEquals(emptyList<String>(), staging.list()!!.toList())
        // Listed but missing: kept as a row the user sees with an error.
        assertEquals("Die Datei fehlte in der Sicherung.", read.files.single().error)
        assertTrue(!File(tmp.parentFile, "evil").exists())
    }

    @Test
    fun otherFilesAreRefusedWithAClearMessage() {
        fun failure(bytes: ByteArray): String? = try {
            Backup.read(ByteArrayInputStream(bytes), File(tmp, "s")); null
        } catch (e: BackupException) {
            e.message
        }
        assertEquals("Die Datei ist keine Mantado-Sicherung.", failure(zip("hello.txt" to byteArrayOf(1))))
        assertEquals("Die Datei ist keine Mantado-Sicherung.", failure(zip(Backup.INDEX to "{}".toByteArray())))
        assertEquals("Die Datei ist keine Mantado-Sicherung.", failure("kein zip".toByteArray()))
        val newer = Backup.encode(data.copy(version = Backup.VERSION + 1))
        assertTrue(failure(zip(Backup.INDEX to newer.toByteArray()))!!.contains("neueren"))
        try {
            Backup.decode(Backup.encode(data.copy(files = listOf(data.files.single().copy(id = "../x")))))
            fail()
        } catch (e: BackupException) {
            assertEquals("Die Sicherung ist beschädigt.", e.message)
        }
    }
}
