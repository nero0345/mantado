package org.familytasks.app.data

// Login state of this installation: server, token, profile and device (app-private preferences).
// A local account (D-113) keeps the same shape with LOCAL_SERVER and no token.

import android.content.Context
import android.content.SharedPreferences
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.familytasks.app.core.Device
import org.familytasks.app.core.Me
import org.familytasks.app.core.WireJson

/** Server address of a local account (D-113): the app works without a server and never syncs. */
const val LOCAL_SERVER = "local:"

data class SessionState(val serverUrl: String, val token: String, val me: Me, val device: Device) {
    val isLocal: Boolean get() = serverUrl == LOCAL_SERVER
}

class Session(context: Context) {
    private val prefs: SharedPreferences = context.getSharedPreferences("session", Context.MODE_PRIVATE)
    private val _state = MutableStateFlow(load())
    val state: StateFlow<SessionState?> = _state

    val current: SessionState? get() = _state.value

    /** Stable per installation, becomes the HLC node id. */
    val nodeId: String
        get() = prefs.getString("node_id", null) ?: UUID.randomUUID().toString().also { prefs.edit().putString("node_id", it).apply() }

    var lastServerUrl: String?
        get() = prefs.getString("last_server_url", null)
        set(value) = prefs.edit().putString("last_server_url", value).apply()

    /** Id of the last confirmed message from the server inbox. */
    var messageCursor: Long
        get() = prefs.getLong("message_cursor", 0)
        set(value) = prefs.edit().putLong("message_cursor", value).apply()

    private fun load(): SessionState? {
        val url = prefs.getString("server_url", null) ?: return null
        val token = prefs.getString("token", null) ?: return null
        val me = prefs.getString("me", null)?.let { runCatching { WireJson.decodeFromString(Me.serializer(), it) }.getOrNull() } ?: return null
        val device = prefs.getString("device", null)?.let { runCatching { WireJson.decodeFromString(Device.serializer(), it) }.getOrNull() } ?: return null
        return SessionState(url, token, me, device)
    }

    fun set(state: SessionState?) {
        prefs.edit().apply {
            if (state == null) {
                remove("server_url"); remove("token"); remove("me"); remove("device"); remove("message_cursor")
            } else {
                putString("server_url", state.serverUrl)
                putString("token", state.token)
                putString("me", WireJson.encodeToString(Me.serializer(), state.me))
                putString("device", WireJson.encodeToString(Device.serializer(), state.device))
            }
        }.apply()
        _state.value = state
    }

    fun updateMe(me: Me) = current?.let { set(it.copy(me = me)) }

    fun updateDevice(device: Device) = current?.let { set(it.copy(device = device)) }
}
