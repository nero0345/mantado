package org.familytasks.app.wear

// The phone's side of the watch link (D-080). Whenever the local data changes, nearby watches
// with Mantado get a fresh snapshot; what the watch sends back (ticked off, dictated) is applied
// to the local data like any other change and reaches the server with the next sync.
// Only nearby nodes (Bluetooth or local Wi-Fi) are used, never the Google cloud relay.
// On phones without Google Play services every call fails quietly: there is no watch then.

import android.content.Context
import android.util.Log
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.tasks.await
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import org.familytasks.app.core.AppRelease
import org.familytasks.app.core.TaskStatus
import org.familytasks.app.data.Repository
import org.familytasks.app.data.Session
import org.familytasks.wearlink.WatchAction
import org.familytasks.wearlink.WatchActions
import org.familytasks.wearlink.WatchSnapshot
import org.familytasks.wearlink.WearJson
import org.familytasks.wearlink.WearPaths
import org.familytasks.wearlink.decodeActions
import org.familytasks.wearlink.encode

private const val TAG = "WearBridge"
private const val APPLIED_KEPT = 300

/**
 * Applies the watch's actions to the local data. Returns the ids the watch may forget.
 * [seen] holds ids applied earlier: a resent action (lost confirmation) is confirmed again but
 * not applied twice, so an old "done" cannot undo a later change on the phone.
 */
suspend fun applyWatchActions(repo: Repository, actions: List<WatchAction>, seen: Set<String>): List<String> {
    val confirmed = mutableListOf<String>()
    for (action in actions) {
        if (action.id !in seen) {
            when (action) {
                is WatchAction.SetDone -> {
                    val task = repo.task(action.taskId)
                    if (task != null && task.deletedAt == null && task.isDone != action.done) {
                        repo.setStatus(task, if (action.done) TaskStatus.DONE else TaskStatus.OPEN)
                    }
                }
                is WatchAction.Capture -> {
                    val title = action.title.trim().take(500)
                    if (title.isNotEmpty() && repo.task(action.taskId) == null) repo.createQuickTask(title, id = action.taskId)
                }
            }
        }
        confirmed += action.id
    }
    return confirmed
}

class WearBridge(
    private val context: Context,
    private val repo: Repository,
    private val session: Session,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val prefs = context.getSharedPreferences("wear", Context.MODE_PRIVATE)
    private val lock = Mutex()
    private val ids = ListSerializer(String.serializer())

    private fun seen(): List<String> =
        prefs.getString(KEY_APPLIED, null)?.let { runCatching { WearJson.decodeFromString(ids, it) }.getOrNull() } ?: emptyList()

    private fun remember(applied: List<String>) {
        val all = (seen() + applied).distinct().takeLast(APPLIED_KEPT)
        prefs.edit().putString(KEY_APPLIED, WearJson.encodeToString(ids, all)).apply()
    }

    suspend fun snapshot(applied: List<String> = emptyList(), watchApp: AppRelease? = null): WatchSnapshot = buildWatchSnapshot(
        me = session.current?.me,
        tasks = repo.allActiveTasks(),
        topics = repo.allTopics().filter { !it.archived },
        attachments = repo.allAttachments(),
        reminderItems = repo.allReminders().associate { it.id to it.items },
        now = now(),
        unsynced = repo.pendingCount(),
        applied = applied,
        watchApp = watchApp ?: watchRelease?.invoke(false),
    )

    /** Pushes a snapshot to every nearby watch whenever the local data changes. */
    @OptIn(FlowPreview::class)
    fun start(scope: CoroutineScope) {
        scope.launch {
            combine(repo.tasks, repo.topics, repo.attachments, repo.reminders, session.state) { _ -> Unit }
                .debounce(800)
                .collect { pushToWatches() }
        }
    }

    suspend fun pushToWatches() {
        val nodes = try {
            Wearable.getCapabilityClient(context)
                .getCapability(WearPaths.CAPABILITY_WATCH, CapabilityClient.FILTER_REACHABLE).await()
                .nodes.filter { it.isNearby }
        } catch (e: Exception) {
            return // no Play services or no watch
        }
        if (nodes.isEmpty()) return
        val bytes = snapshot().encode()
        for (node in nodes) send(node.id, bytes)
    }

    /** A message from the watch: apply its actions, answer with a snapshot that confirms them. */
    suspend fun onActions(sourceNodeId: String, data: ByteArray) {
        val message = runCatching { decodeActions(data) }.getOrElse {
            Log.w(TAG, "unreadable message from the watch", it)
            WatchActions()
        }
        val applied = lock.withLock {
            if (session.current == null) return@withLock emptyList()
            applyWatchActions(repo, message.actions, seen().toSet()).also(::remember)
        }
        // "Nach Update suchen" (D-176): ask the server first, so the answer carries the newest version.
        val release = watchRelease?.invoke(message.checkUpdate)
        send(sourceNodeId, snapshot(applied, release).encode())
        onWatchVersion?.invoke(sourceNodeId, message.appVersion, message.checkUpdate)
    }

    /** Gets each watch's app version after a sync (D-144); [force] after "Nach Update suchen". Must return quickly. */
    var onWatchVersion: ((nodeId: String, version: Long, force: Boolean) -> Unit)? = null

    /** The server's watch app: cached, or asked now when [force] (D-176). Never throws. */
    var watchRelease: (suspend (force: Boolean) -> AppRelease?)? = null

    private suspend fun send(nodeId: String, bytes: ByteArray) {
        try {
            Wearable.getMessageClient(context).sendMessage(nodeId, WearPaths.SNAPSHOT, bytes).await()
        } catch (e: Exception) {
            Log.i(TAG, "watch $nodeId not reachable: ${e.message}")
        }
    }

    private companion object {
        const val KEY_APPLIED = "applied"
    }
}
