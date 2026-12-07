package org.familytasks.wear

// Local state of the watch (D-081): the last snapshot from the phone and the actions the phone
// has not confirmed yet. Both survive restarts, so the list and the queue work without the phone.

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.builtins.ListSerializer
import org.familytasks.wearlink.WatchAction
import org.familytasks.wearlink.WatchSnapshot
import org.familytasks.wearlink.WearJson
import org.familytasks.wearlink.decodeSnapshot
import org.familytasks.wearlink.encode
import org.familytasks.wearlink.withPending
import org.familytasks.wearlink.without
import java.util.UUID

data class WatchState(
    /** What the phone sent last, or null before the first contact. */
    val snapshot: WatchSnapshot?,
    /** The snapshot with the unconfirmed actions applied: this is what the watch shows. */
    val shown: WatchSnapshot?,
    val pending: List<WatchAction>,
    /** Watch clock when the last snapshot arrived. */
    val receivedAt: Long,
    /** null = not tried yet; false = the last attempt found no phone. */
    val phoneReachable: Boolean?,
) {
    val pendingCaptures: Int get() = pending.count { it is WatchAction.Capture }
}

class WatchStore private constructor(context: Context) {
    private val prefs = context.getSharedPreferences("watch", Context.MODE_PRIVATE)
    private val actions = ListSerializer(WatchAction.serializer())
    private val _state = MutableStateFlow(load())
    val state: StateFlow<WatchState> = _state

    private fun load(): WatchState {
        val snapshot = prefs.getString(KEY_SNAPSHOT, null)?.let { runCatching { decodeSnapshot(it.toByteArray()) }.getOrNull() }
        val pending = prefs.getString(KEY_PENDING, null)?.let { runCatching { WearJson.decodeFromString(actions, it) }.getOrNull() } ?: emptyList()
        return state(snapshot, pending, prefs.getLong(KEY_RECEIVED, 0), null)
    }

    private fun state(snapshot: WatchSnapshot?, pending: List<WatchAction>, receivedAt: Long, reachable: Boolean?) =
        WatchState(snapshot, snapshot?.withPending(pending), pending, receivedAt, reachable)

    @Synchronized
    fun onSnapshot(snapshot: WatchSnapshot, now: Long = System.currentTimeMillis()) {
        val pending = _state.value.pending.without(snapshot.applied)
        prefs.edit()
            .putString(KEY_SNAPSHOT, snapshot.encode().decodeToString())
            .putString(KEY_PENDING, WearJson.encodeToString(actions, pending))
            .putLong(KEY_RECEIVED, now)
            .apply()
        _state.value = state(snapshot, pending, now, true)
    }

    @Synchronized
    fun enqueue(action: WatchAction) {
        // A newer tick on the same task replaces the older one.
        val rest = _state.value.pending.filterNot {
            action is WatchAction.SetDone && it is WatchAction.SetDone && it.taskId == action.taskId
        }
        val pending = rest + action
        prefs.edit().putString(KEY_PENDING, WearJson.encodeToString(actions, pending)).apply()
        val s = _state.value
        _state.value = state(s.snapshot, pending, s.receivedAt, s.phoneReachable)
    }

    fun setDone(taskId: String, done: Boolean) = enqueue(WatchAction.SetDone(UUID.randomUUID().toString(), taskId, done))

    fun capture(title: String): WatchAction.Capture =
        WatchAction.Capture(UUID.randomUUID().toString(), UUID.randomUUID().toString(), title.trim()).also(::enqueue)

    @Synchronized
    fun setReachable(reachable: Boolean) {
        _state.value = _state.value.copy(phoneReachable = reachable)
    }

    companion object {
        private const val KEY_SNAPSHOT = "snapshot"
        private const val KEY_PENDING = "pending"
        private const val KEY_RECEIVED = "received_at"

        @Volatile private var instance: WatchStore? = null
        fun get(context: Context): WatchStore =
            instance ?: synchronized(this) { instance ?: WatchStore(context.applicationContext).also { instance = it } }
    }
}
