package org.familytasks.app.data

import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import okhttp3.ResponseBody.Companion.toResponseBody
import org.familytasks.app.core.Entity
import org.familytasks.app.core.TemplateInput
import org.familytasks.app.core.TemplateItem
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Local account on a real (in-memory) Room database: works without a server, then moves to one. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class LocalAccountRoomTest {
    private val db = MantadoDatabase.open(ApplicationProvider.getApplicationContext(), null)
    private val account = LocalAccount.create("Clara", "Pixel", "Europe/Berlin", "2026-12-05T10:00:00.000Z")
    private val client = SyncClient(RoomSyncStorage(db), { error("A local account never syncs") }, "node-local")
    private val repo = Repository(db, client, { account.me.id }) {}.apply { assignSelf = { true } }

    @After fun close() = db.close()

    @Test
    fun movingToAServerRewritesMyId() = runBlocking {
        val serverId = "99999999-9999-9999-9999-999999999999"
        db.records().put(RecordRow(Entity.USER, account.me.id, LocalAccount.userRecord(account.me).toString()))
        val topic = repo.createTopic("Haushalt", emptyList())
        val task = repo.createTask("Fenster putzen", topicId = topic.id)
        assertEquals(account.me.id, repo.task(task.id)!!.assigneeId)

        LocalAccount.moveToServer(db, account.me.id, serverId)

        val moved = repo.task(task.id)!!
        assertEquals(serverId, moved.assigneeId)
        assertEquals(serverId, moved.creatorId)
        assertEquals(serverId, repo.allTopics().single().ownerId)
        assertNull(db.records().get(Entity.USER, account.me.id))
        val queued = db.records().outbox()
        assertEquals(2, queued.size)
        assertTrue(queued.none { account.me.id in it.fields })
        assertTrue(queued.any { "\"assignee_id\":\"$serverId\"" in it.fields })
        // Order is kept: the topic comes before the task that uses it.
        assertEquals(listOf(Entity.TOPIC, Entity.TASK), queued.map { it.entity })
    }

    @Test
    fun templatesStayOnThePhoneUntilThereIsAServer() = runBlocking {
        val serverId = "99999999-9999-9999-9999-999999999999"
        var state: SessionState? = account
        val sent = mutableListOf<okhttp3.Request>()
        var answer = 404
        val http = okhttp3.OkHttpClient.Builder().addInterceptor { chain ->
            val req = chain.request().also { sent += it }
            val id = req.url.pathSegments.last()
            val body = """{"id":"$id","owner_id":"$serverId","name":"Urlaub","shared":false,"topic_id":null,"items":[{"title":"Packen","assignee_id":"$serverId"}],"updated_at":"x"}"""
            okhttp3.Response.Builder().request(req).protocol(okhttp3.Protocol.HTTP_1_1).code(answer).message("").body((if (answer == 200) body else "{}").toResponseBody()).build()
        }.build()
        val store = TemplateStore(db, Api({ state?.serverUrl }, { state?.token }, http)) { state }

        store.save(TemplateInput("Urlaub", true, null, listOf(TemplateItem("Packen", assigneeId = account.me.id))))
        store.refresh()
        assertEquals(0, sent.size)
        assertEquals(listOf(account.me.id to false), store.templates.first()!!.map { it.ownerId to it.shared })

        LocalAccount.moveToServer(db, account.me.id, serverId)
        state = SessionState("https://example.test", "token", account.me.copy(id = serverId), account.device)
        store.upload() // a server without templates: nothing is lost
        assertEquals(1, store.templates.first()!!.size)
        answer = 200
        store.upload()
        assertEquals(serverId, store.templates.first()!!.single().items.single().assigneeId)
        val uploads = sent.size
        store.upload()
        assertEquals(uploads, sent.size)
        assertEquals("PUT", sent.last().method)

        store.clear()
        assertNull(store.templates.first())
    }
}
