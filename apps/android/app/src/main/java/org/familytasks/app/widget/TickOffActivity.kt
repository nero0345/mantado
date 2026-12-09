package org.familytasks.app.widget

// The circle in the widget "Heute" (D-122, D-181): ticks a task off. A tap on the circle starts this
// invisible activity, the same way a tap on the title opens the task. Glance's own checkbox reports
// the tap through the checked-change response of the list, and some launchers (OnePlus) show the
// tick but never deliver it.

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import kotlinx.coroutines.launch
import org.familytasks.app.MantadoApp
import org.familytasks.app.core.TaskStatus
import org.familytasks.app.data.Repository

class TickOffActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val id = intent?.getStringExtra(EXTRA_TASK_ID)
        if (savedInstanceState == null && id != null) {
            val app = application as MantadoApp
            // The app's scope outlives this activity, which is gone at once.
            app.scope.launch { if (tickOff(app.repo, id)) app.sync.enqueueOnce() }
        }
        finish()
        @Suppress("DEPRECATION") overridePendingTransition(0, 0)
    }

    companion object {
        const val EXTRA_TASK_ID = "task_id"

        /** One intent per task: the data keeps them apart, as the launcher may reuse equal ones. */
        fun intent(context: Context, taskId: String): Intent =
            Intent(context, TickOffActivity::class.java)
                .setData(Uri.parse("mantado://tick/$taskId"))
                .putExtra(EXTRA_TASK_ID, taskId)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION or Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS)

        /** Ticks the task off unless it is gone or already done; true if something changed. */
        suspend fun tickOff(repo: Repository, taskId: String): Boolean {
            val task = repo.task(taskId)?.takeIf { !it.isDone && it.deletedAt == null } ?: return false
            repo.setStatus(task, TaskStatus.DONE)
            return true
        }
    }
}
