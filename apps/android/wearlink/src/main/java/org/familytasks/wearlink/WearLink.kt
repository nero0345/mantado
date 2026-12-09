package org.familytasks.wearlink

// What phone and watch tell each other (D-080). The watch never talks to the server: the phone
// sends it a snapshot of "Heute", the watch sends back what was ticked off or dictated.
// Everything travels as JSON through the Wear OS MessageClient, only to nearby nodes.

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

object WearPaths {
    /** Phone -> watch: WatchSnapshot. */
    const val SNAPSHOT = "/mantado/snapshot"

    /** Watch -> phone: WatchActions (possibly empty, then it only asks for a fresh snapshot). */
    const val ACTIONS = "/mantado/actions"

    /** Phone -> watch: a newer watch APK through the ChannelClient (D-144). */
    const val UPDATE = "/mantado/update"

    /** Capabilities declared in res/values/wear.xml of each app. */
    const val CAPABILITY_PHONE = "mantado_phone"
    const val CAPABILITY_WATCH = "mantado_watch"
}

/** Protocol version; a watch that gets a newer snapshot asks to update the app. */
const val WEAR_PROTOCOL = 1

/** At most this many tasks go to the watch (message size, and nobody scrolls further on a watch). */
const val WATCH_MAX_TASKS = 40

@Serializable
data class WatchTask(
    val id: String,
    val title: String,
    /** YYYY-MM-DD; before WatchSnapshot.today means overdue. */
    val dueDate: String,
    /** HH:MM or null for all-day. */
    val dueTime: String? = null,
    val done: Boolean = false,
    val priority: Int = 0,
    val topic: String? = null,
    /** #RRGGBB of the topic. */
    val topicColor: String? = null,
    /** Symbol key of the topic (D-166), shown with the drawing the phone uses; older phones send none. */
    val topicIcon: String? = null,
    val subtasksDone: Int = 0,
    val subtasksTotal: Int = 0,
    /** Only the number: the watch never loads attachments (concept). */
    val attachments: Int = 0,
)

/** A reminder the watch shows itself when the phone is not connected at that moment. */
@Serializable
data class WatchReminder(val key: String, val taskId: String, val title: String, val fireAt: Long, val dueTime: String? = null)

@Serializable
data class WatchSnapshot(
    val protocol: Int = WEAR_PROTOCOL,
    /** Phone clock, epoch ms. */
    val createdAt: Long,
    /** Household date the list was built for. */
    val today: String,
    /** No account on the phone: the watch asks to log in there. */
    val loggedIn: Boolean = true,
    val userName: String? = null,
    /** Overdue first, then today (open before done), as on the phone's start page. */
    val tasks: List<WatchTask> = emptyList(),
    /** Reminders of the next 24 hours. */
    val reminders: List<WatchReminder> = emptyList(),
    /** Changes on the phone not yet at the server. */
    val unsynced: Int = 0,
    /**
     * Overdue tasks ticked off today. They leave [tasks] but count towards the day's progress, as
     * on the phone (D-168), so the ring fills when an overdue task is done. 0 from older phones.
     */
    val doneEarlier: Int = 0,
    /**
     * Newest watch app the phone knows the server offers (D-176), for the watch's info screen;
     * 0 and null when the phone knows none (no server, no watch app there, or an older phone).
     */
    val watchAppCode: Long = 0,
    val watchAppName: String? = null,
    /** Action ids the phone has applied; the watch drops them from its queue. */
    val applied: List<String> = emptyList(),
)

@Serializable
sealed class WatchAction {
    /** Unique per action; the phone applies each id once. */
    abstract val id: String

    @Serializable
    @SerialName("done")
    data class SetDone(override val id: String, val taskId: String, val done: Boolean) : WatchAction()

    /** New task in the inbox. The watch chooses taskId, so a resend creates nothing twice. */
    @Serializable
    @SerialName("capture")
    data class Capture(override val id: String, val taskId: String, val title: String) : WatchAction()
}

@Serializable
data class WatchActions(
    val protocol: Int = WEAR_PROTOCOL,
    val actions: List<WatchAction> = emptyList(),
    /** versionCode of the watch app (D-144); 0 from older watches, which cannot update themselves. */
    val appVersion: Long = 0,
    /** "Nach Update suchen" on the watch (D-176): the phone asks the server now and sends a newer app again. */
    val checkUpdate: Boolean = false,
)

val WearJson = Json {
    ignoreUnknownKeys = true
    encodeDefaults = true
    classDiscriminator = "type"
}

fun WatchSnapshot.encode(): ByteArray = WearJson.encodeToString(WatchSnapshot.serializer(), this).toByteArray()
fun WatchActions.encode(): ByteArray = WearJson.encodeToString(WatchActions.serializer(), this).toByteArray()
fun decodeSnapshot(bytes: ByteArray): WatchSnapshot = WearJson.decodeFromString(WatchSnapshot.serializer(), bytes.decodeToString())
fun decodeActions(bytes: ByteArray): WatchActions = WearJson.decodeFromString(WatchActions.serializer(), bytes.decodeToString())

/**
 * The snapshot as the watch shows it: actions the phone has not confirmed yet are applied on top,
 * so a ticked task stays ticked while the phone is away.
 */
fun WatchSnapshot.withPending(pending: List<WatchAction>): WatchSnapshot {
    if (pending.isEmpty()) return this
    val done = mutableMapOf<String, Boolean>()
    for (a in pending) if (a is WatchAction.SetDone) done[a.taskId] = a.done
    if (done.isEmpty()) return this
    val tasks = tasks.map { t -> done[t.id]?.let { t.copy(done = it) } ?: t }
    return copy(tasks = orderForWatch(tasks, today))
}

/**
 * Overdue first, then today's open, then today's done; stable otherwise. An overdue task ticked
 * on the watch stays where it is, so it can be unticked again.
 */
fun orderForWatch(tasks: List<WatchTask>, today: String): List<WatchTask> =
    tasks.sortedWith(compareBy { if (it.dueDate < today) 0 else if (!it.done) 1 else 2 })

/**
 * Progress of the day as the watch shows it (ring on tile and complication): open = what is in
 * the list and not done; done = ticked in the list plus overdue tasks done today (D-175).
 */
data class WatchProgress(val open: Int, val done: Int) {
    val total: Int get() = open + done
}

fun WatchSnapshot.progress(): WatchProgress {
    val open = tasks.count { !it.done }
    return WatchProgress(open = open, done = tasks.size - open + doneEarlier)
}

/** Drops actions the phone has confirmed. */
fun List<WatchAction>.without(applied: Collection<String>): List<WatchAction> {
    if (applied.isEmpty()) return this
    val ids = applied.toSet()
    return filter { it.id !in ids }
}
