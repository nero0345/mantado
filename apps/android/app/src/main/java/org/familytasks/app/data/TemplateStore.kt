package org.familytasks.app.data

// Templates (D-217). They live on the server; the last list is kept here, so a template can also be
// started without network. Saving, changing and deleting one needs a connection. Without a server
// (D-113) they stay on this phone and go along when the account moves to one.

import androidx.room.withTransaction
import java.util.UUID
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import org.familytasks.app.core.Template
import org.familytasks.app.core.TemplateInput
import org.familytasks.app.core.WireJson
import org.familytasks.app.core.isoTimestamp

class TemplateStore(private val db: MantadoDatabase, private val api: Api, private val session: () -> SessionState?) {
    private val dao = db.records()
    private val uploading = Mutex()

    /** As last seen, by name; null until the first list arrived. */
    val templates: Flow<List<Template>?> = dao.observeMeta(KEY).map(::read)

    private fun read(json: String?): List<Template>? =
        json?.let { runCatching { WireJson.decodeFromString(ListSerializer(Template.serializer()), it) }.getOrNull() }

    private suspend fun waiting(): Set<String> =
        dao.meta(WAITING)?.let { runCatching { WireJson.decodeFromString(ListSerializer(String.serializer()), it) }.getOrNull() }.orEmpty().toSet()

    private suspend fun setWaiting(ids: Set<String>) =
        dao.setMeta(MetaRow(WAITING, WireJson.encodeToString(ListSerializer(String.serializer()), ids.toList())))

    /** Changes the kept list, unless the account that asked for it is gone meanwhile. */
    private suspend fun keep(asked: SessionState, change: suspend (List<Template>) -> List<Template>) = db.withTransaction {
        if (!sameAccount(asked)) return@withTransaction
        val list = change(read(dao.meta(KEY)).orEmpty()).sortedBy { it.name.lowercase() }
        dao.setMeta(MetaRow(KEY, WireJson.encodeToString(ListSerializer(Template.serializer()), list)))
    }

    private fun sameAccount(asked: SessionState): Boolean = session()?.let { it.serverUrl == asked.serverUrl && it.token == asked.token && it.me.id == asked.me.id } == true

    private fun account(): SessionState = session() ?: error("Not logged in")

    suspend fun refresh() {
        val s = account()
        if (s.isLocal) return keep(s) { it }
        upload()
        val list = api.templates()
        keep(s) { kept ->
            val waiting = waiting()
            list + kept.filter { it.id in waiting && list.none { t -> t.id == it.id } }
        }
    }

    suspend fun save(input: TemplateInput, id: String = UUID.randomUUID().toString()) {
        val s = account()
        val saved = if (s.isLocal) Template(id, s.me.id, input.name, false, input.topicId, input.items, isoTimestamp(System.currentTimeMillis()))
        else api.putTemplate(id, input)
        keep(s) { list ->
            setWaiting(if (s.isLocal) waiting() + id else waiting() - id)
            list.filter { it.id != id } + saved
        }
    }

    suspend fun delete(id: String) {
        val s = account()
        // One that never reached the server is only here.
        if (!s.isLocal) try {
            api.deleteTemplate(id)
        } catch (e: ApiException) {
            if (e.status != 404) throw e
        }
        keep(s) { list ->
            setWaiting(waiting() - id)
            list.filter { it.id != id }
        }
    }

    /** Sends what was made before the account moved to its server; what fails waits for the next time. */
    suspend fun upload() = uploading.withLock {
        val s = session()?.takeUnless { it.isLocal } ?: return@withLock
        for (id in waiting()) {
            val t = read(dao.meta(KEY)).orEmpty().firstOrNull { it.id == id }
            val saved = if (t == null) null else try {
                api.putTemplate(id, TemplateInput(t.name, t.shared, t.topicId, t.items))
            } catch (_: NetworkException) {
                return@withLock
            } catch (_: ApiException) {
                continue // e.g. a server from before D-217
            }
            keep(s) { list ->
                setWaiting(waiting() - id)
                if (saved == null) list else list.filter { it.id != id } + saved
            }
        }
    }

    /** Another account starts without the templates of the last one. */
    suspend fun clear() = db.withTransaction {
        dao.setMeta(MetaRow(KEY, null))
        dao.setMeta(MetaRow(WAITING, null))
    }

    companion object {
        const val KEY = "templates"
        private const val WAITING = "templates_waiting"
    }
}
