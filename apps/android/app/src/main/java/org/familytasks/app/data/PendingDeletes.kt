package org.familytasks.app.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** A deletion that can still be undone, with the message for the snackbar. */
class UndoableDelete(val ids: List<String>, val message: String) {
    internal var job: Job? = null
}

/**
 * Deleting with "Rückgängig" instead of a question (D-154), like in the web client. Deletion is
 * final (D-017), so it is held back: the tasks leave every list at once ([hidden]) and are only
 * deleted after [UNDO_MS]. Going to the background deletes right away ([flush]).
 */
class PendingDeletes(private val scope: CoroutineScope, private val delete: suspend (String) -> Unit) {
    private val _hidden = MutableStateFlow<Set<String>>(emptySet())
    val hidden: StateFlow<Set<String>> = _hidden
    private val _requests = MutableSharedFlow<UndoableDelete>(extraBufferCapacity = 8)
    /** For the snackbar: one message per deletion. */
    val requests: SharedFlow<UndoableDelete> = _requests
    private val waiting = mutableSetOf<UndoableDelete>()
    private val lock = Mutex()

    fun delete(ids: List<String>, message: String): UndoableDelete? {
        if (ids.isEmpty()) return null
        val d = UndoableDelete(ids, message)
        synchronized(waiting) { waiting += d }
        _hidden.value = _hidden.value + ids
        d.job = scope.launch { delay(UNDO_MS); commit(d) }
        _requests.tryEmit(d)
        return d
    }

    fun undo(d: UndoableDelete) {
        if (!synchronized(waiting) { waiting.remove(d) }) return
        d.job?.cancel()
        _hidden.value = _hidden.value - d.ids.toSet()
    }

    suspend fun flush() {
        synchronized(waiting) { waiting.toList() }.forEach { commit(it) }
    }

    private suspend fun commit(d: UndoableDelete) {
        if (!synchronized(waiting) { waiting.remove(d) }) return
        lock.withLock {
            try {
                d.ids.forEach { delete(it) }
            } finally {
                _hidden.value = _hidden.value - d.ids.toSet()
            }
        }
    }

    companion object {
        const val UNDO_MS = 6_000L
    }
}

/** Leaves out tasks waiting to be deleted and their subtasks. */
fun <T> withoutHidden(tasks: List<T>, hidden: Set<String>, id: (T) -> String, parent: (T) -> String?): List<T> =
    if (hidden.isEmpty()) tasks else tasks.filter { id(it) !in hidden && parent(it)?.let { p -> p in hidden } != true }
