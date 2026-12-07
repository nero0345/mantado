package org.familytasks.app.sync

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import org.familytasks.app.app

/** Background sync: upload the outbox, download changes, fetch messages, replan reminders. */
class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext.app
        if (app.session.current == null) return Result.success()
        return if (app.sync.syncNow() || runAttemptCount >= 3) Result.success() else Result.retry()
    }

    override suspend fun getForegroundInfo() = applicationContext.app.notifications.syncForegroundInfo()

    companion object {
        const val PERIODIC = "sync-periodic"
        const val ONCE = "sync-once"
    }
}
