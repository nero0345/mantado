package org.familytasks.app.sync

// Drives the sync client: debounced after local edits, every minute and on server hints (event
// stream) while the app is in the foreground, and every 15 minutes in the background
// (WorkManager, SyncWorker). After each sync it fetches waiting messages (D-059) and replans
// the local reminders.

import android.content.Context
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.io.IOException
import java.time.Instant
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Request
import okhttp3.Response
import org.familytasks.app.core.ChangeResult
import org.familytasks.app.data.Api
import org.familytasks.app.data.ApiException
import org.familytasks.app.data.NetworkException
import org.familytasks.app.data.Session
import org.familytasks.app.data.SyncClient
import org.familytasks.app.notify.MessageInbox
import org.familytasks.app.notify.ReminderScheduler

data class SyncStatus(
    val state: State = State.IDLE,
    val lastSyncAt: Instant? = null,
    val error: String? = null,
) {
    enum class State { IDLE, SYNCING, OFFLINE, ERROR }
}

class SyncManager(
    private val context: Context,
    private val scope: CoroutineScope,
    val client: SyncClient,
    private val api: Api,
    private val session: Session,
    private val inbox: MessageInbox,
    private val reminders: ReminderScheduler,
) {
    private val _status = MutableStateFlow(SyncStatus())
    val status: StateFlow<SyncStatus> = _status
    private val _problems = MutableStateFlow<List<ChangeResult>>(emptyList())
    val problems: StateFlow<List<ChangeResult>> = _problems
    /** Called when the server no longer accepts this device (revoked, logged out elsewhere). */
    var onRevoked: () -> Unit = {}

    private var debounce: Job? = null
    private var foreground: Job? = null
    private var events: Job? = null
    private val lock = Mutex()

    /** Extra work after a successful sync (attachment queue). */
    var afterSync: suspend () -> Unit = {}

    fun onAppStart() {
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) = startForeground()
            override fun onStop(owner: LifecycleOwner) = stopForeground()
        })
        if (session.current?.isLocal == false) schedulePeriodic()
        scope.launch { reminders.replan() }
    }

    /** Sync soon; bursts of local edits become one request. Also replans reminders right away. */
    fun schedule(delayMs: Long = 400) {
        scope.launch { reminders.replan() }
        debounce?.cancel()
        debounce = scope.launch {
            delay(delayMs)
            syncNow()
        }
    }

    /**
     * Runs [block] when no sync is running and none can start: a late answer must not put the data
     * of an account back after signing out (D-201).
     */
    suspend fun <T> withoutSync(block: suspend () -> T): T {
        stopForeground()
        debounce?.cancel()
        return lock.withLock { block() }
    }

    /** One sync plus message fetch. Returns false when offline or failed. */
    suspend fun syncNow(): Boolean = lock.withLock {
        val s = session.current ?: return false
        // Local account (D-113): nothing to exchange, only the reminders follow the data.
        if (s.isLocal) {
            reminders.replan()
            reminders.closeStale()
            return true
        }
        _status.value = _status.value.copy(state = SyncStatus.State.SYNCING, error = null)
        try {
            val summary = client.sync()
            if (summary.problems.isNotEmpty()) {
                // The reason stays in the log, so a refused change can be traced later (adb logcat -s Mantado).
                summary.problems.forEach {
                    android.util.Log.w("Mantado", "change ${it.opId} ${it.status}: ${it.reason} ${it.message.orEmpty()} ${it.rejectedFields.orEmpty()}")
                }
                _problems.value = summary.problems
            }
            refreshDevice()
            inbox.fetch()
            // Uploads wait for their task to reach the server, so they run after the sync.
            afterSync()
            _status.value = SyncStatus(SyncStatus.State.IDLE, Instant.now(), null)
            true
        } catch (e: NetworkException) {
            android.util.Log.i("Mantado", "sync offline: ${e.message}")
            _status.value = _status.value.copy(state = SyncStatus.State.OFFLINE)
            false
        } catch (e: ApiException) {
            android.util.Log.w("Mantado", "sync failed: ${e.status} ${e.code} ${e.message}")
            if (e.status == 401) {
                onRevoked()
            } else if (e.status >= 502) {
                _status.value = _status.value.copy(state = SyncStatus.State.OFFLINE)
            } else {
                _status.value = _status.value.copy(state = SyncStatus.State.ERROR, error = e.message)
            }
            false
        } catch (e: CancellationException) {
            _status.value = _status.value.copy(state = SyncStatus.State.IDLE)
            throw e
        } catch (e: Exception) {
            // Whatever it was: the next sync tries again, the app goes on (D-207).
            android.util.Log.e("Mantado", "sync failed", e)
            _status.value = _status.value.copy(state = SyncStatus.State.ERROR, error = e.javaClass.simpleName)
            false
        } finally {
            reminders.replan()
            reminders.closeStale()
        }
    }

    /**
     * Another device may have switched this one's notifications or quiet hours (D-188): take the
     * server's values over; the reminders are replanned right after the sync. A failure is not a
     * sync problem, the next sync tries again.
     */
    private suspend fun refreshDevice() {
        val s = session.current?.takeUnless { it.isLocal } ?: return
        val server = runCatching { api.devices() }.getOrNull()?.firstOrNull { it.id == s.device.id && it.revokedAt == null } ?: return
        if (differs(s.device, server)) session.updateDevice(server)
    }

    fun clearProblems() {
        _problems.value = emptyList()
    }

    // ------------------------------------------------------------------ foreground

    private fun startForeground() {
        if (session.current?.isLocal != false) return
        foreground?.cancel()
        foreground = scope.launch {
            while (isActive) {
                syncNow()
                delay(60_000)
            }
        }
        events?.cancel()
        events = scope.launch { listen() }
    }

    private fun stopForeground() {
        foreground?.cancel()
        events?.cancel()
        foreground = null
        events = null
    }

    fun restartForeground() {
        if (ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED)) startForeground()
    }

    /** Server-sent events: "sync" means something changed for me (or a message is waiting). */
    private suspend fun listen() {
        var retryMs = 2_000L
        while (scope.isActive && session.current?.isLocal == false) {
            val ok = run {
                try {
                    val token = session.current?.token ?: return@run false
                    val request = Request.Builder().url(api.url("/events"))
                        .header("Authorization", "Bearer $token")
                        .header("Accept", "text/event-stream")
                        .build()
                    val http = api.http.newBuilder().readTimeout(0, TimeUnit.SECONDS).build()
                    http.newCall(request).executeCancellable { res ->
                        if (res.code == 401) return@executeCancellable false
                        if (!res.isSuccessful) throw IOException("events ${res.code}")
                        retryMs = 2_000L
                        val source = res.body.source()
                        var event = ""
                        while (!source.exhausted()) {
                            val line = source.readUtf8Line() ?: break
                            when {
                                line.startsWith("event:") -> event = line.substringAfter(':').trim()
                                line.isEmpty() -> {
                                    if (event == "sync") scope.launch { syncNow() }
                                    event = ""
                                }
                            }
                        }
                        true
                    }
                } catch (_: IOException) {
                    true
                }
            }
            if (!ok) return
            delay(retryMs)
            retryMs = (retryMs * 2).coerceAtMost(60_000)
        }
    }

    // ------------------------------------------------------------------ background

    fun schedulePeriodic() {
        val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        val request = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES).setConstraints(constraints).build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(SyncWorker.PERIODIC, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    /** Sync from a receiver (notification action) even if the app is not running. */
    fun enqueueOnce() {
        if (session.current?.isLocal != false) return
        val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        val request = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(constraints)
            .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(SyncWorker.ONCE, ExistingWorkPolicy.REPLACE, request)
    }

    fun cancelBackground() {
        WorkManager.getInstance(context).cancelUniqueWork(SyncWorker.PERIODIC)
        WorkManager.getInstance(context).cancelUniqueWork(SyncWorker.ONCE)
    }
}

/**
 * Runs the call and [read]s its response on the IO dispatcher. Both block, and cancelling a
 * coroutine does not interrupt that: the call itself is cancelled then, which closes the
 * connection. Otherwise every switch to the background left an open stream behind (D-199).
 */
internal suspend fun <T> Call.executeCancellable(read: (Response) -> T): T = coroutineScope {
    val guard = launch(Dispatchers.IO, start = CoroutineStart.UNDISPATCHED) {
        try {
            awaitCancellation()
        } finally {
            this@executeCancellable.cancel()
        }
    }
    try {
        withContext(Dispatchers.IO) { execute().use(read) }
    } catch (e: IOException) {
        ensureActive() // "Socket closed" by the guard is the cancellation, not a network problem
        throw e
    } finally {
        guard.cancel()
    }
}

/** Whether the server has other notification settings for the device than this phone. */
internal fun differs(mine: org.familytasks.app.core.Device, server: org.familytasks.app.core.Device): Boolean =
    mine.notificationsEnabled != server.notificationsEnabled || mine.quietStart != server.quietStart ||
        mine.quietEnd != server.quietEnd || mine.notifyDays != server.notifyDays
