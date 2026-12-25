package org.familytasks.app.ui

// One view model for the whole app: all local records as state, plus actions.

import kotlinx.coroutines.flow.update
import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.time.LocalDate
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.familytasks.app.app
import org.familytasks.app.core.Attachment
import org.familytasks.app.core.Comment
import org.familytasks.app.core.Label
import org.familytasks.app.core.Me
import org.familytasks.app.core.Reminder
import org.familytasks.app.core.SyncUser
import org.familytasks.app.core.Task
import org.familytasks.app.core.Topic
import org.familytasks.app.data.FileKind
import org.familytasks.app.data.PendingFileRow
import org.familytasks.wearlink.tr

data class AppData(
    val loaded: Boolean = false,
    val tasks: List<Task> = emptyList(),
    val topics: List<Topic> = emptyList(),
    val labels: List<Label> = emptyList(),
    val users: List<SyncUser> = emptyList(),
    val reminders: Map<String, Reminder> = emptyMap(),
    val today: String = LocalDate.now().toString(),
    val attachments: List<Attachment> = emptyList(),
    val pendingFiles: List<PendingFileRow> = emptyList(),
    val comments: List<Comment> = emptyList(),
) {
    val tasksById by lazy { tasks.associateBy { it.id } }
    val topicsById by lazy { topics.filter { it.deletedAt == null }.associateBy { it.id } }
    /** Projects outside the archive, in their order, and the tasks without the archived ones (D-211). */
    val activeTopics by lazy { topics.filter { it.deletedAt == null && !it.archived }.sortedBy { it.sortKey } }
    val activeTasks by lazy { org.familytasks.app.core.withoutArchived(tasks, topics) }
    val usersById by lazy { users.associateBy { it.id } }
    val labelsById by lazy { labels.filter { it.deletedAt == null }.associateBy { it.id } }

    /** Attachments per task, including queued uploads, without queued deletions. */
    val fileCounts: Map<String, Int> by lazy {
        val deleting = pendingFiles.filter { it.kind == FileKind.DELETE }.map { it.id }.toSet()
        (attachments.filter { it.deletedAt == null && it.id !in deleting }.map { it.taskId } +
            pendingFiles.filter { it.kind == FileKind.UPLOAD }.map { it.taskId }).groupingBy { it }.eachCount()
    }

    /** Comments per task (D-123), oldest first. */
    val commentsByTask: Map<String, List<Comment>> by lazy {
        comments.filter { it.deletedAt == null }.sortedBy { it.createdAt }.groupBy { it.taskId }
    }

    fun userName(id: String?): String = id?.let { usersById[it]?.displayName } ?: "?"
}

class AppViewModel(application: Application) : AndroidViewModel(application) {
    val app = application.app
    val repo = app.repo

    /** Today, refreshed every minute (the day changes at midnight while the app is open). */
    private val today = flow {
        while (true) {
            emit(LocalDate.now().toString())
            delay(60_000)
        }
    }

    private val files = combine(repo.attachments, app.files.pending, repo.comments, ::Triple)

    // Tasks waiting for "Rückgängig" to run out are gone already (D-154).
    private val visibleTasks = combine(repo.tasks, app.pendingDeletes.hidden) { tasks, hidden ->
        org.familytasks.app.data.withoutHidden(tasks, hidden, { it.id }, { it.parentId })
    }

    val data: StateFlow<AppData> = combine(visibleTasks, repo.topics, repo.labels, repo.users, combine(repo.reminders, today, files, ::Triple)) { tasks, topics, labels, users, (reminders, day, f) ->
        AppData(
            true, tasks.filter { it.deletedAt == null }, topics, labels.filter { it.deletedAt == null }, users,
            reminders.associateBy { it.id }, day, f.first, f.second, f.third,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), AppData())

    val session = app.session.state
    val syncStatus = app.sync.status
    val pending = repo.pendingChanges.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    val me: Me? get() = app.session.current?.me

    /** Tasks picked with a long press (D-163); only in memory, gone on another screen. */
    val selection = kotlinx.coroutines.flow.MutableStateFlow<Set<String>>(emptySet())
    fun toggleSelected(id: String) = selection.update { if (id in it) it - id else it + id }
    fun clearSelection() { selection.value = emptySet() }

    fun launch(block: suspend () -> Unit) {
        viewModelScope.launch { block() }
    }

    /** A short message with "Rückgängig" or another [action], shown by AppRoot. */
    class Notice(val message: String, val action: String = tr("Rückgängig"), val run: suspend () -> Unit)
    val notices = kotlinx.coroutines.flow.MutableSharedFlow<Notice>(extraBufferCapacity = 4)

    fun postpone(task: Task, target: org.familytasks.app.core.PostponeTarget) = launch {
        if (target != org.familytasks.app.core.PostponeTarget.Skip) return@launch repo.postpone(task, target)
        val skipped = repo.skip(task.id) ?: return@launch
        notices.emit(Notice(tr("Übersprungen, nächster Termin: {date}", "date" to org.familytasks.app.core.describeDay(skipped.date, LocalDate.now().toString())), run = skipped.undo))
    }

    fun archive(topic: Topic, archived: Boolean) = launch {
        val set: suspend (Boolean) -> Unit = { repo.updateTopic(topic.id, mapOf("archived" to org.familytasks.app.data.field(it))) }
        set(archived)
        if (archived) notices.emit(Notice(tr("„{name}“ ist im Archiv", "name" to topic.name)) { set(false) })
    }

    /** The templates (D-217) as last seen; null until the first list arrived. */
    val templates = app.templates.templates.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    fun syncNow() = launch { app.sync.syncNow() }
}
