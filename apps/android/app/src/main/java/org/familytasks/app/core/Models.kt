@file:OptIn(ExperimentalSerializationApi::class)

package org.familytasks.app.core

// Wire and domain types, mirroring packages/shared/src/types.ts and the OpenAPI schema.
// Property names are camelCase in Kotlin and snake_case on the wire (JsonNamingStrategy).

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonContentPolymorphicSerializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNamingStrategy
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.jsonObject

val WireJson = Json {
    namingStrategy = JsonNamingStrategy.SnakeCase
    ignoreUnknownKeys = true
    explicitNulls = true
    encodeDefaults = true
}

inline fun <reified T> JsonObject.decode(): T = WireJson.decodeFromJsonElement(this)
inline fun <reified T> T.toJsonObject(): JsonObject = WireJson.encodeToJsonElement(this).jsonObject

object TaskStatus {
    const val OPEN = "open"
    const val IN_PROGRESS = "in_progress"
    const val DONE = "done"
}

@Serializable
data class Task(
    val id: String,
    val title: String,
    val description: String? = null,
    val topicId: String? = null,
    val parentId: String? = null,
    val labelIds: List<String> = emptyList(),
    val dueDate: String? = null,
    val dueTime: String? = null,
    val durationMin: Int? = null,
    val location: String? = null,
    val priority: Int = 0,
    val status: String = TaskStatus.OPEN,
    val doneAt: String? = null,
    val creatorId: String,
    val assigneeId: String? = null,
    val recurrence: String? = null,
    /** Recurring tasks: who takes turns, in this order (D-208); fewer than two = nobody does. */
    val rotationIds: List<String> = emptyList(),
    val seriesId: String? = null,
    val postponeCount: Int = 0,
    /** Dates of a series that were left out (D-209). */
    val skipCount: Int = 0,
    val sortKey: String = "",
    val createdAt: String,
    val deletedAt: String? = null,
    val seq: Long = 0,
    /** full, or assignee (may only change status, date and time). */
    val access: String = "full",
) {
    val isDone: Boolean get() = status == TaskStatus.DONE
}

@Serializable
data class Topic(
    val id: String,
    val name: String,
    val color: String? = null,
    /** Symbol of the project, a key from TopicIcons (D-166); null = the colour dot. */
    val icon: String? = null,
    val ownerId: String,
    val shared: Boolean = false,
    val memberIds: List<String> = emptyList(),
    /** Shown as a shopping list (D-124). */
    val shopping: Boolean = false,
    /** Departments the shopping list remembers, by item name (Shopping.key) (D-157). */
    val shoppingSections: Map<String, String> = emptyMap(),
    /** Grouped by department; false keeps the order items were added, e.g. for a DIY store (D-159). */
    val shoppingSorted: Boolean = true,
    /** Items the list had before, newest first, for suggestions (D-210). */
    val shoppingKnown: List<String> = emptyList(),
    /** Put away by its owner: hidden everywhere but in the archive (D-211). */
    val archived: Boolean = false,
    val sortKey: String = "",
    val createdAt: String,
    val deletedAt: String? = null,
    val seq: Long = 0,
    /** owner or member */
    val access: String = "owner",
)

@Serializable
data class Label(
    val id: String,
    val name: String,
    val color: String? = null,
    val createdAt: String,
    val deletedAt: String? = null,
    val seq: Long = 0,
)

@Serializable
data class SyncUser(
    val id: String,
    val username: String,
    val displayName: String,
    /** Version of the profile photo (D-167), null = initials. */
    val avatar: String? = null,
    val role: String = "user",
    val disabled: Boolean = false,
    val createdAt: String = "",
    val seq: Long = 0,
)

/** Lead time before the task time, or a fixed local date and time (YYYY-MM-DDTHH:MM). */
@Serializable(with = ReminderItemSerializer::class)
sealed interface ReminderItem {
    @Serializable
    data class Offset(val offsetMin: Int) : ReminderItem

    @Serializable
    data class At(val at: String) : ReminderItem
}

object ReminderItemSerializer : JsonContentPolymorphicSerializer<ReminderItem>(ReminderItem::class) {
    override fun selectDeserializer(element: JsonElement): KSerializer<out ReminderItem> =
        if ("at" in element.jsonObject) ReminderItem.At.serializer() else ReminderItem.Offset.serializer()
}

/** My reminders for one task (id = task id). items null = my defaults, [] = none. */
@Serializable
data class Reminder(
    val id: String,
    val items: List<ReminderItem>? = null,
    /** After the last reminder again every so many minutes until the task is done (D-218); null = once. */
    val repeatMin: Int? = null,
    val seq: Long = 0,
)

/** Subtask of a template (D-217); [day]: days from the day the template is about, null = no date. */
@Serializable
data class TemplateSubtask(val title: String, val description: String? = null, val day: Int? = null)

/** Task of a template (D-217). */
@Serializable
data class TemplateItem(
    val title: String,
    val description: String? = null,
    val day: Int? = null,
    val dueTime: String? = null,
    val location: String? = null,
    val priority: Int = 0,
    val labelIds: List<String> = emptyList(),
    val assigneeId: String? = null,
    val subtasks: List<TemplateSubtask> = emptyList(),
)

/** Tasks to create again later (D-217). Not part of the sync: the app fetches them and keeps a copy. */
@Serializable
data class Template(
    val id: String,
    /** Only the owner changes or deletes it. */
    val ownerId: String,
    val name: String,
    /** Everyone on the server may use it. */
    val shared: Boolean = false,
    /** Project the tasks go to unless another one is chosen; null = Inbox, or not visible to me. */
    val topicId: String? = null,
    val items: List<TemplateItem> = emptyList(),
    val updatedAt: String = "",
)

@Serializable
data class TemplateInput(val name: String, val shared: Boolean, val topicId: String?, val items: List<TemplateItem>)

/** Something deleted that the server can still bring back (D-216). */
@Serializable
data class TrashEntry(
    /** task or topic */
    val entity: String,
    val id: String,
    val title: String,
    val deletedAt: String,
    val expiresAt: String,
    /** Project of a task, task of a subtask; null = none. */
    val context: String? = null,
    /** Subtasks or tasks that come back with it. */
    val count: Int = 0,
    val shopping: Boolean = false,
)

@Serializable
data class Me(
    val id: String,
    val username: String,
    val displayName: String,
    val role: String = "user",
    val disabled: Boolean = false,
    val createdAt: String = "",
    val defaultReminderMin: Int? = DEFAULT_LEAD_MIN,
    val alldayReminderTime: String? = DEFAULT_ALLDAY_TIME,
    val alldayReminderDaysBefore: Int = DEFAULT_ALLDAY_DAYS_BEFORE,
    val timezone: String = "Europe/Berlin",
    /** New tasks get me as assignee (D-097); the client applies it when creating. */
    val assignNewTasksToMe: Boolean = false,
    /** Morning summary at this time (D-164), null = off; [SUMMARY_UNKNOWN] from a server without it. */
    val dailySummaryTime: String? = SUMMARY_UNKNOWN,
    /** Version of my profile photo (D-167), null = none; [AVATAR_UNKNOWN] from a server or local account without photos. */
    val avatar: String? = AVATAR_UNKNOWN,
)

const val SUMMARY_UNKNOWN = "unknown"
const val AVATAR_UNKNOWN = "unknown"

@Serializable
data class Device(
    val id: String,
    val userId: String,
    val name: String,
    val platform: String,
    val notificationsEnabled: Boolean = true,
    val pushKind: String? = null,
    val quietStart: String? = null,
    val quietEnd: String? = null,
    val notifyDays: List<Int> = listOf(1, 2, 3, 4, 5, 6, 7),
    val createdAt: String = "",
    val lastSeenAt: String? = null,
    val revokedAt: String? = null,
    val current: Boolean = false,
    /** Language of push texts for this device (D-115). */
    val language: String = "de",
)

@Serializable
data class WipeResult(val tasks: Int = 0, val topics: Int = 0, val comments: Int = 0, val attachments: Int = 0)

@Serializable
data class LoginResponse(val token: String, val user: Me, val device: Device)

// ---------- sync protocol ----------

object Entity {
    const val TASK = "task"
    const val TOPIC = "topic"
    const val LABEL = "label"
    const val REMINDER = "reminder"
    const val USER = "user"
    const val ATTACHMENT = "attachment"
    const val COMMENT = "comment"
}

/** Fields a client may send in a change (packages/shared/src/fields.ts). */
val WRITABLE_FIELDS: Map<String, List<String>> = mapOf(
    Entity.TASK to listOf(
        "title", "description", "topic_id", "parent_id", "label_ids", "due_date", "due_time", "duration_min",
        "location", "priority", "status", "done_at", "assignee_id", "recurrence", "rotation_ids", "sort_key", "deleted_at",
    ),
    Entity.TOPIC to listOf("name", "color", "shared", "member_ids", "shopping", "shopping_sections", "shopping_sorted", "sort_key", "deleted_at"),
    Entity.LABEL to listOf("name", "color", "deleted_at"),
    Entity.REMINDER to listOf("items", "repeat_min"),
    Entity.COMMENT to listOf("task_id", "body", "deleted_at"),
)

/** Fields the assignee may change without full access. */
val TASK_ASSIGNEE_FIELDS = setOf("status", "done_at", "due_date", "due_time", "skip_count")

@Serializable
data class Change(val opId: String, val entity: String, val id: String, val hlc: String, val fields: JsonObject)

@Serializable
data class SyncRequest(val cursor: String?, val changes: List<Change>, val limit: Int = 500)

@Serializable
data class ChangeResult(
    val opId: String,
    val status: String,
    val reason: String? = null,
    val message: String? = null,
    val rejectedFields: List<String>? = null,
    val supersededFields: List<String>? = null,
)

@Serializable
data class SyncItem(val entity: String, val id: String, val seq: Long, val op: String, val data: JsonObject? = null)

@Serializable
data class SyncResponse(
    val cursor: String,
    val reset: Boolean,
    val hasMore: Boolean,
    val items: List<SyncItem>,
    val results: List<ChangeResult>,
    val serverHlc: String,
    val serverTime: String,
)

/** Payload of a notification message (packages/shared/src/notify-text.ts). */
@Serializable
data class NotificationMessage(
    val type: String,
    val tag: String,
    val title: String,
    val body: String,
    val taskId: String? = null,
    val dueDate: String? = null,
    val postponeTitle: String? = null,
    val url: String = "/",
    val actions: Boolean = false,
    val timestamp: Long = 0,
    val tags: List<String>? = null,
    /** A reminder that comes again (D-218): it makes itself heard although it replaces the one before. */
    val repeat: Boolean = false,
)

@Serializable
data class PushMessage(val id: Long, val message: NotificationMessage)

@Serializable
data class PushMessages(val messages: List<PushMessage>)

/** Attachment storage of the household. limitBytes null = no total limit. */
@Serializable
data class AttachmentUsage(val usedBytes: Long, val limitBytes: Long? = null, val maxFileBytes: Long, val count: Int)

/** Invitation code for a new account (admin only). The code is shown once. */
@Serializable
data class Invite(val id: String, val code: String, val role: String = "user", val expiresAt: String)

/** An invitation not yet used, as listed for admins; without the code, the server keeps only its hash. */
@Serializable
data class OpenInvite(val id: String, val role: String = "user", val createdBy: String, val createdAt: String, val expiresAt: String)

/** Comment on a task (D-123); everyone who sees the task writes, only the author changes it. */
@Serializable
data class Comment(
    val id: String,
    val taskId: String,
    val authorId: String,
    val body: String,
    val createdAt: String,
    val editedAt: String? = null,
    val deletedAt: String? = null,
    val seq: Long = 0,
)

const val MAX_COMMENT = 2000

/** Android release offered by the own server (D-125). */
@Serializable
data class AppRelease(
    val platform: String,
    val versionCode: Long,
    val versionName: String,
    val sizeBytes: Long = 0,
    val sha256: String = "",
    /** Path below the API base URL. */
    val url: String,
)

/** File on a task; read-only for clients, the file itself goes through /attachments. */
@Serializable
data class Attachment(
    val id: String,
    val taskId: String,
    val uploaderId: String,
    val fileName: String,
    val mimeType: String,
    val sizeBytes: Long,
    val sha256: String = "",
    val hasPreview: Boolean = false,
    val createdAt: String,
    val deletedAt: String? = null,
    val seq: Long = 0,
)
