package org.familytasks.app.data

// Runs against a real Mantado server (apps/android/scripts/integration-test.sh starts one with a
// temporary database). Skipped when MANTADO_TEST_SERVER is not set.

import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.familytasks.app.core.LoginResponse
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ServerIntegrationTest {
    private val server = System.getenv("MANTADO_TEST_SERVER")
    private val adminPassword = System.getenv("MANTADO_TEST_ADMIN_PASSWORD")
    private val opened = mutableListOf<MantadoDatabase>()

    private inner class Device(val login: LoginResponse) {
        val api = Api({ server }, { login.token })
        val db = MantadoDatabase.open(ApplicationProvider.getApplicationContext(), null).also { opened += it }
        val client = SyncClient(RoomSyncStorage(db), { api.sync(it) }, "node-${login.device.id}")
        val repo = Repository(db, client, { login.user.id }) {}
        val files = AttachmentStore(ApplicationProvider.getApplicationContext(), db, api) {}
    }

    private suspend fun login(user: String, password: String) =
        Device(Api({ server }, { null }).login(user, password, "Test $user"))

    @Before fun requireServer() = assumeTrue("MANTADO_TEST_SERVER not set", server != null && adminPassword != null)

    @After fun close() = opened.forEach { it.close() }

    @Test
    fun twoDevicesConvergeAndPermissionsHold() = runBlocking {
        val admin = login("admin", adminPassword!!)
        val benName = "ben${System.nanoTime() % 100000}"
        admin.api.request("POST", "/users", buildJsonObject {
            put("username", benName); put("display_name", "Ben"); put("password", "ben-password-123")
        }.toString())
        val ben = login(benName, "ben-password-123")

        // Admin: a task in the Inbox, assigned to Ben.
        val task = admin.repo.createTask("Müll rausbringen", dueDate = "2026-11-24", assigneeId = ben.login.user.id)
        admin.client.sync()
        ben.client.sync()
        val seen = ben.repo.task(task.id)!!
        assertEquals("assignee", seen.access)

        // Both edit offline: Ben finishes it and tries to rename it, the admin moves it.
        ben.repo.setStatus(seen, "done")
        ben.repo.updateTask(task.id, mapOf("title" to field("Umbenannt")))
        admin.repo.updateTask(task.id, mapOf("due_date" to field("2026-11-26")))
        admin.client.sync()
        val benSummary = ben.client.sync()
        admin.client.sync()

        // The assignee may change status, date and time, but not the title.
        assertTrue(benSummary.problems.any { it.status == "rejected" || it.status == "partial" })
        for (d in listOf(admin, ben)) {
            val t = d.repo.task(task.id)!!
            assertEquals("done", t.status)
            assertEquals("Müll rausbringen", t.title)
            assertEquals("2026-11-26", t.dueDate)
        }
    }

    @Test
    fun recurringTaskComesBackOnceWithTheSameId() = runBlocking {
        val phone = login("admin", adminPassword!!)
        val tablet = login("admin", adminPassword)
        val today = java.time.LocalDate.now().toString()
        val task = phone.repo.createTask("Blumen gießen", dueDate = today)
        phone.repo.updateTask(task.id, mapOf("recurrence" to field("FREQ=DAILY;INTERVAL=2")))
        phone.repo.createTask("Balkon", parentId = task.id)
        phone.client.sync()
        tablet.client.sync()

        // Both tick it off before syncing: one follow-up, visible right away (D-092).
        phone.repo.setStatus(phone.repo.task(task.id)!!, "done")
        tablet.repo.setStatus(tablet.repo.task(task.id)!!, "done")
        val nextId = org.familytasks.app.core.followUpId(task.id)
        assertEquals(0L, phone.repo.task(nextId)!!.seq)
        phone.client.sync()
        tablet.client.sync()
        phone.client.sync()

        for (d in listOf(phone, tablet)) {
            val open = d.repo.allTasks().filter { it.title == "Blumen gießen" && it.status == "open" }
            assertEquals(listOf(nextId), open.map { it.id })
            assertTrue(open.single().seq > 0)
            assertEquals(java.time.LocalDate.now().plusDays(2).toString(), open.single().dueDate)
            assertEquals(listOf("Balkon"), d.repo.allTasks().filter { it.parentId == nextId }.map { it.title })
        }
    }

    @Test
    fun localAccountMovesToTheServer() = runBlocking {
        // Weeks without a server (D-113): a project, a recurring task ticked off, its follow-up edited.
        val account = LocalAccount.create("Clara", "Pixel", "Europe/Berlin", "2026-12-05T10:00:00.000Z")
        val db = MantadoDatabase.open(ApplicationProvider.getApplicationContext(), null).also { opened += it }
        val offline = Repository(db, SyncClient(RoomSyncStorage(db), { error("no server") }, "node-local"), { account.me.id }) {}
        offline.assignSelf = { true }
        val today = java.time.LocalDate.now().toString()
        val topic = offline.createTopic("Garten", emptyList())
        val task = offline.createTask("Rasen mähen", topicId = topic.id, dueDate = today)
        offline.updateTask(task.id, mapOf("recurrence" to field("FREQ=WEEKLY;INTERVAL=1")))
        offline.setStatus(offline.task(task.id)!!, "done")
        val nextId = org.familytasks.app.core.followUpId(task.id)
        offline.updateTask(nextId, mapOf("location" to field("Hinterhof")))

        // Connect: log in, rewrite my id, sync with the same database.
        val name = "lia${System.nanoTime() % 100000}"
        login("admin", adminPassword!!).api.createUser(name, "Lia", "lia-password-123")
        val res = Api({ server }, { null }).login(name, "lia-password-123", "Pixel")
        LocalAccount.moveToServer(db, account.me.id, res.user.id)
        val api = Api({ server }, { res.token })
        val summary = SyncClient(RoomSyncStorage(db), { api.sync(it) }, "node-local").sync()
        assertEquals(emptyList<Any>(), summary.problems)

        // Another device of the same account sees it all, once, with the real id.
        val other = login(name, "lia-password-123")
        other.client.sync()
        val tasks = other.repo.allTasks().filter { it.title == "Rasen mähen" }
        assertEquals(setOf(task.id, nextId), tasks.map { it.id }.toSet())
        assertEquals("done", tasks.first { it.id == task.id }.status)
        val next = tasks.first { it.id == nextId }
        assertEquals("open", next.status)
        assertEquals("Hinterhof", next.location)
        assertEquals(res.user.id, next.assigneeId)
        assertEquals(res.user.id, other.repo.allTopics().first { it.id == topic.id }.ownerId)
    }

    @Test
    fun accountManagementFromTheApp() = runBlocking {
        val admin = login("admin", adminPassword!!)
        val name = "kim${System.nanoTime() % 100000}"
        val created = admin.api.createUser(name, "Kim", "kim-password-123")
        assertTrue(admin.api.users().any { it.id == created.id && it.role == "user" })
        // Admin rights need the own password (D-201).
        val refused = runCatching { admin.api.updateUser(created.id, buildJsonObject { put("role", "admin") }) }.exceptionOrNull()
        assertEquals("password_required", (refused as ApiException).code)
        assertEquals("admin", admin.api.updateUser(created.id, buildJsonObject { put("role", "admin"); put("current_password", adminPassword) }).role)

        // Kim changes the password: the other device is signed out, the current one stays.
        val first = login(name, "kim-password-123")
        val second = login(name, "kim-password-123")
        second.api.changePassword("kim-password-123", "kim-password-456")
        val firstFails = runCatching { first.api.me() }.exceptionOrNull()
        assertEquals(401, (firstFails as ApiException).status)
        assertEquals(name, second.api.me().username)
        val wrong = runCatching { second.api.changePassword("falsch-falsch-1", "kim-password-789") }.exceptionOrNull()
        assertEquals(403, (wrong as ApiException).status)

        // Devices: Kim locks a lost device; a normal user cannot create invites.
        val third = login(name, "kim-password-456")
        second.api.revokeDevice(third.login.device.id)
        assertTrue(second.api.devices().first { it.id == third.login.device.id }.revokedAt != null)
        admin.api.updateUser(created.id, buildJsonObject { put("role", "user") })
        assertEquals(403, (runCatching { second.api.createInvite() }.exceptionOrNull() as ApiException).status)
        val invite = admin.api.createInvite()
        assertTrue(invite.code.startsWith("inv_"))

        // Labels: create, rename, delete reach the other device through the sync.
        val label = admin.repo.createLabel("Schule", "#3B7DBF")
        admin.client.sync()
        second.client.sync()
        assertEquals("#3B7DBF", second.repo.labels.first().first { it.id == label.id }.color)
        second.repo.updateLabel(label.id, mapOf("name" to field("Schule & Kita")))
        second.client.sync()
        admin.client.sync()
        assertEquals("Schule & Kita", admin.repo.labels.first().first { it.id == label.id }.name)
        admin.repo.deleteLabel(label.id)
        admin.client.sync()
        second.client.sync()
        assertTrue(second.repo.labels.first().none { it.id == label.id })
    }

    @Test
    fun pollInboxDeliversTheTestMessage() = runBlocking {
        val admin = login("admin", adminPassword!!)
        val device = admin.api.registerPoll(admin.login.device.id)
        assertEquals("poll", device.pushKind)
        val before = admin.api.messages(0).let { it.messages.maxOfOrNull { m -> m.id } ?: 0 }
        admin.api.testPush(admin.login.device.id)
        val after = admin.api.messages(before)
        assertEquals(1, after.messages.size)
        assertTrue(after.messages.single().message.title.isNotBlank())
        admin.api.logout()
    }

    @Test
    fun privateRemindersStayPrivate() = runBlocking {
        val admin = login("admin", adminPassword!!)
        val task = admin.repo.createTask("Zahnarzt", dueDate = "2026-11-30", dueTime = "09:00")
        admin.repo.setReminders(task.id, emptyList())
        admin.client.sync()
        val second = login("admin", adminPassword)
        second.client.sync()
        assertEquals(emptyList<Any>(), second.repo.reminder(task.id)!!.items)
    }

    @Test
    fun attachmentsUploadOfflineFirstAndReachOtherDevices(): Unit = runBlocking {
        val admin = login("admin", adminPassword!!)
        val phone = login("admin", adminPassword)
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val source = java.io.File(context.cacheDir, "einkauf.txt").apply { writeText("Milch, Brot, Äpfel") }

        // The task exists only locally: the upload waits for it.
        val task = admin.repo.createTask("Einkaufen")
        admin.files.add(task.id, listOf(android.net.Uri.fromFile(source)))
        assertTrue(admin.files.process())
        val queued = admin.files.pending.first()
        assertEquals(1, queued.size)
        assertEquals(null, queued.single().error)

        admin.client.sync()
        assertTrue(admin.files.process())
        assertTrue(admin.files.pending.first().isEmpty())
        val uploaded = admin.repo.attachments.first().single { it.taskId == task.id }
        assertEquals("einkauf.txt", uploaded.fileName)
        assertEquals(source.length(), uploaded.sizeBytes)

        // The second device gets the metadata via sync and can open the file.
        phone.client.sync()
        val seen = phone.repo.attachments.first().single { it.id == uploaded.id }
        assertEquals("Milch, Brot, Äpfel", phone.files.fetch(seen).readText())

        // Deleting goes through the queue; the other device drops it on the next sync.
        phone.files.remove(seen.id, task.id)
        assertTrue(phone.files.process())
        admin.client.sync()
        assertTrue(admin.repo.attachments.first().none { it.id == uploaded.id })
        admin.files.clear()
        phone.files.clear()
    }

    /** integration-test.sh starts the server with ATTACHMENT_STORAGE_GB=0.000001 (1074 bytes). */
    @Test
    fun fullStorageMarksTheUploadAsFailed(): Unit = runBlocking {
        val admin = login("admin", adminPassword!!)
        val usage = admin.api.attachmentUsage()
        assertEquals(1074L, usage.limitBytes)
        assertEquals(25L * 1024 * 1024, usage.maxFileBytes)

        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val source = java.io.File(context.cacheDir, "scan.bin").apply { writeBytes(ByteArray(2000) { 1 }) }
        val task = admin.repo.createTask("Scan")
        admin.client.sync()
        admin.files.add(task.id, listOf(android.net.Uri.fromFile(source)))
        // Not a network problem: the queue goes on, the row keeps an error for the user.
        assertTrue(admin.files.process())
        assertEquals(uploadError(507), admin.files.pending.first().single().error)
        assertEquals(usage.usedBytes, admin.api.attachmentUsage().usedBytes)
        admin.files.clear()
    }

    /** Code of an authenticator app (RFC 6238), as the server expects it. */
    private fun totp(secret: String): String {
        val alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
        val key = secret.map { alphabet.indexOf(it).toString(2).padStart(5, '0') }.joinToString("").chunked(8).filter { it.length == 8 }.map { it.toInt(2).toByte() }.toByteArray()
        val mac = javax.crypto.Mac.getInstance("HmacSHA1").apply { init(javax.crypto.spec.SecretKeySpec(key, "HmacSHA1")) }
            .doFinal(java.nio.ByteBuffer.allocate(8).putLong(System.currentTimeMillis() / 30_000).array())
        val value = java.nio.ByteBuffer.wrap(mac, mac.last().toInt() and 15, 4).int and Int.MAX_VALUE
        return (value % 1_000_000).toString().padStart(6, '0')
    }

    @Test
    fun secondFactorAccessKeysAndBackupStatus() = runBlocking {
        val admin = login("admin", adminPassword!!)
        assertEquals(null, admin.api.backupStatus().lastAt)
        val name = "eva${System.nanoTime() % 100000}"
        val password = "eva-password-123"
        admin.api.request("POST", "/users", buildJsonObject { put("username", name); put("display_name", "Eva"); put("password", password) }.toString())
        val eva = login(name, password)

        val key = eva.api.createAccessKey("Anzeige", password, readOnly = true)
        val asKey = Api({ server }, { key.token })
        assertEquals("[]", asKey.request("GET", "/tasks"))
        assertEquals(403, runCatching { asKey.request("POST", "/tasks", """{"title":"X"}""") }.exceptionOrNull().let { (it as ApiException).status })
        assertTrue(eva.api.accessKeys().single().readOnly)
        eva.api.revokeDevice(key.id)
        assertTrue(eva.api.accessKeys().isEmpty())

        val recovery = eva.api.enableTwoFactor(totp(eva.api.setupTwoFactor(password).secret)).recoveryCodes
        assertEquals(10, eva.api.twoFactor().recoveryCodesLeft)
        val anonymous = Api({ server }, { null })
        assertEquals("code_required", (runCatching { anonymous.login(name, password, "neu") }.exceptionOrNull() as ApiException).code)
        assertEquals("code_invalid", (runCatching { anonymous.login(name, password, "neu", "abcdef") }.exceptionOrNull() as ApiException).code)
        anonymous.login(name, password, "neu", recovery[0])
        eva.api.disableTwoFactor(password, recovery[1])
        assertEquals(false, eva.api.twoFactor().enabled)
    }

    @Test
    fun trashTemplatesAndRepeatsOnARealServer() = runBlocking {
        val admin = login("admin", adminPassword!!)
        val task = admin.repo.createTask("Versehen", dueDate = "2026-12-20", dueTime = "10:00")
        admin.repo.setReminderRepeat(task.id, 15)
        admin.repo.createTask("Teil", parentId = task.id)
        assertEquals(emptyList<Any>(), admin.client.sync().problems)

        // D-216: gone, listed, back again with its subtask.
        admin.repo.deleteTask(task.id)
        admin.client.sync()
        val entry = admin.api.trash().single { it.id == task.id }
        assertEquals("task" to 1, entry.entity to entry.count)
        admin.api.restoreFromTrash(entry)
        admin.client.sync()
        assertEquals("Versehen", admin.repo.task(task.id)!!.title)
        assertEquals(1, admin.repo.allTasks().count { it.parentId == task.id })
        assertEquals(15, admin.repo.reminder(task.id)!!.repeatMin)

        // D-217
        val session = SessionState(server!!, admin.login.token, admin.login.user, admin.login.device)
        val store = TemplateStore(admin.db, admin.api) { session }
        val items = org.familytasks.app.core.templateItems(listOf(admin.repo.task(task.id)!!), admin.repo.allTasks())
        store.save(org.familytasks.app.core.TemplateInput("Vorlage", true, null, items))
        store.refresh()
        val template = store.templates.first()!!.single { it.name == "Vorlage" }
        assertEquals(1, admin.repo.startTemplate(template, "2026-12-30", null, today = "2026-12-25"))
        assertEquals(emptyList<Any>(), admin.client.sync().problems)
        assertEquals(listOf("2026-12-20", "2026-12-30"), admin.repo.allTasks().filter { it.title == "Versehen" }.mapNotNull { it.dueDate }.sorted())
        store.delete(template.id)
        store.refresh()
        assertTrue(store.templates.first()!!.none { it.id == template.id })
    }
}
