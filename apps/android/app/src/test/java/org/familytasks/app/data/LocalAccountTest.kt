package org.familytasks.app.data

import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonPrimitive
import org.familytasks.app.core.Device
import org.familytasks.app.core.Me
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LocalAccountTest {
    private var n = 0
    private val state = LocalAccount.create("  Clara ", "Pixel 9", "Europe/Vienna", "2026-12-05T10:00:00.000Z") { "00000000-0000-0000-0000-00000000000${n++}" }

    @Test
    fun localAccountLooksLikeAServerAccount() {
        assertTrue(state.isLocal)
        assertFalse(SessionState("https://m.example.de", "t", state.me, state.device).isLocal)
        assertEquals("Clara", state.me.displayName)
        assertEquals("admin", state.me.role)
        assertEquals("Europe/Vienna", state.me.timezone)
        assertEquals(state.me.id, state.device.userId)
        assertEquals("android", state.device.platform)
        assertTrue(state.me.id != state.device.id)
        val user = LocalAccount.userRecord(state.me)
        assertEquals(state.me.id, user["id"]!!.jsonPrimitive.content)
        assertEquals("Clara", user["display_name"]!!.jsonPrimitive.content)
    }

    @Test
    fun settingsChangesUseTheServerFieldNames() {
        val me = LocalAccount.patch(Me.serializer(), state.me, JsonObject(mapOf("display_name" to JsonPrimitive("Papa"), "allday_reminder_time" to JsonNull)))
        assertEquals("Papa", me.displayName)
        assertNull(me.alldayReminderTime)
        assertEquals(state.me.id, me.id)
        val device = LocalAccount.patch(Device.serializer(), state.device, JsonObject(mapOf("quiet_start" to JsonPrimitive("22:00"), "notifications_enabled" to JsonPrimitive(false))))
        assertEquals("22:00", device.quietStart)
        assertFalse(device.notificationsEnabled)
    }

    @Test
    fun remapOnlyReplacesWholeIds() {
        val from = "11111111-1111-1111-1111-111111111111"
        val to = "22222222-2222-2222-2222-222222222222"
        val json = """{"assignee_id":"$from","member_ids":["$from","x"],"title":"$from-ish","note":"a$from"}"""
        assertEquals("""{"assignee_id":"$to","member_ids":["$to","x"],"title":"$from-ish","note":"a$from"}""", LocalAccount.remap(json, from, to))
    }
}
