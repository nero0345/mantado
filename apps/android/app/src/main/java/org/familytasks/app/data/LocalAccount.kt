package org.familytasks.app.data

// Local account (D-113): the app runs without a server. The account looks like a server account
// with LOCAL_SERVER as address, so screens, reminders and the watch work unchanged. Changes still
// go into the outbox; when the account later moves to a server, that outbox is what gets sent.

import androidx.room.withTransaction
import java.util.UUID
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.familytasks.app.core.Device
import org.familytasks.app.core.Entity
import org.familytasks.app.core.Me
import org.familytasks.app.core.SyncUser
import org.familytasks.app.core.WireJson

object LocalAccount {
    /** Never shown; a server account brings its own user name. */
    const val USERNAME = "lokal"

    fun create(
        displayName: String,
        deviceName: String,
        timezone: String,
        now: String,
        newId: () -> String = { UUID.randomUUID().toString() },
    ): SessionState {
        val id = newId()
        // Admin: there is nobody else, and screens like labels check the role.
        val me = Me(id, USERNAME, displayName.trim(), role = "admin", createdAt = now, timezone = timezone)
        val device = Device(newId(), id, deviceName, "android", createdAt = now, current = true)
        return SessionState(LOCAL_SERVER, "", me, device)
    }

    /** The user record that lets screens show my name (normally sent by the server). */
    fun userRecord(me: Me): JsonObject =
        WireJson.encodeToJsonElement(SyncUser.serializer(), SyncUser(me.id, me.username, me.displayName, me.role, createdAt = me.createdAt)).jsonObject

    /** Applies a settings change (wire field names, as sent to the server) to the stored profile or device. */
    fun <T> patch(serializer: KSerializer<T>, value: T, fields: JsonObject): T {
        val current = WireJson.encodeToJsonElement(serializer, value).jsonObject
        return WireJson.decodeFromJsonElement(serializer, JsonObject(current + fields))
    }

    /**
     * Replaces the local user id by the server's in stored JSON (records and queued changes):
     * assignee, creator, owner and members then point to the real account. Ids are UUIDs, so a
     * quoted match cannot hit anything else.
     */
    fun remap(json: String, from: String, to: String): String = json.replace("\"$from\"", "\"$to\"")

    /**
     * The local account moves to the server it just logged in to. My id becomes the server's in
     * all records and queued changes; the first sync then sends everything, and the attachment
     * queue uploads the files kept on the phone.
     */
    suspend fun moveToServer(db: MantadoDatabase, from: String, to: String) = db.withTransaction {
        val dao = db.records()
        // The server sends the real user records.
        dao.deleteEntity(Entity.USER)
        dao.putAll(dao.allRows().map { it.copy(json = remap(it.json, from, to)) })
        dao.outboxPut(dao.outbox().map { it.copy(fields = remap(it.fields, from, to)) })
        // The templates wait for TemplateStore.upload().
        dao.meta(TemplateStore.KEY)?.let { dao.setMeta(MetaRow(TemplateStore.KEY, remap(it, from, to))) }
    }
}
