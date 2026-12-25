package org.familytasks.app.data

// REST client for /api/v1 (packages/api-spec/openapi.yaml).

import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.familytasks.app.core.Attachment
import org.familytasks.app.core.AttachmentUsage
import org.familytasks.app.core.Device
import org.familytasks.app.core.Invite
import org.familytasks.app.core.OpenInvite
import org.familytasks.app.core.LoginResponse
import org.familytasks.app.core.Me
import org.familytasks.app.core.PushMessages
import org.familytasks.app.core.SyncRequest
import org.familytasks.app.core.SyncResponse
import org.familytasks.app.core.SyncUser
import org.familytasks.app.core.Template
import org.familytasks.app.core.TemplateInput
import org.familytasks.app.core.TrashEntry
import org.familytasks.app.core.WireJson
import org.familytasks.wearlink.tr

/** The server answered with an error. */
class ApiException(val status: Int, val code: String, message: String) : Exception(message)

/** No connection (or the server is not reachable). */
class NetworkException(cause: Throwable) : Exception(cause.message, cause)

private val JSON_TYPE = "application/json".toMediaType()

class Api(private val baseUrl: () -> String?, private val token: () -> String?, client: OkHttpClient? = null) {
    val http: OkHttpClient = client ?: OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    /** Normalised base URL: https://host[:port] without trailing slash. */
    fun url(path: String): String {
        val base = baseUrl()?.trimEnd('/') ?: throw ApiException(0, "no_server", tr("Kein Server eingestellt"))
        return "$base/api/v1$path"
    }

    suspend fun request(method: String, path: String, body: String? = null, auth: Boolean = true): String = withContext(Dispatchers.IO) {
        val requestBody = body?.toRequestBody(JSON_TYPE) ?: if (method == "GET" || method == "DELETE") null else "".toRequestBody(null)
        execute(method, path, requestBody, auth).text()
    }

    /** The connection can also break while the answer is being read. */
    private fun Response.text(): String = try {
        use { it.body.string() }
    } catch (e: IOException) {
        throw NetworkException(e)
    }

    /** A hotel or guest Wi-Fi answers with its sign-in page instead of the server: like no connection. */
    private inline fun <reified T> decode(text: String): T = try {
        WireJson.decodeFromString<T>(text)
    } catch (_: IllegalArgumentException) {
        throw NetworkException(IOException("answer is not from a Mantado server"))
    }

    /** Sends the request; returns the open response on 2xx, otherwise throws ApiException. */
    private fun execute(method: String, path: String, body: RequestBody?, auth: Boolean = true): Response {
        val builder = Request.Builder().url(url(path)).header("Accept", "application/json")
        if (auth) token()?.let { builder.header("Authorization", "Bearer $it") }
        builder.method(method, body)
        val res: Response = try {
            http.newCall(builder.build()).execute()
        } catch (e: IOException) {
            throw NetworkException(e)
        }
        if (res.isSuccessful) return res
        res.use {
            val text = runCatching { it.body.string() }.getOrDefault("")
            val error = runCatching { Json.parseToJsonElement(text).jsonObject["error"]?.jsonObject }.getOrNull()
            throw ApiException(
                it.code,
                error?.get("code")?.jsonPrimitive?.content ?: "http_${it.code}",
                error?.get("message")?.jsonPrimitive?.content ?: "HTTP ${it.code}",
            )
        }
    }

    // ---------------------------------------------------------------- attachments

    /** Multipart upload; the client-chosen id makes retries idempotent. */
    suspend fun uploadAttachment(taskId: String, id: String, file: File, fileName: String, mimeType: String): Attachment =
        withContext(Dispatchers.IO) {
            val body = MultipartBody.Builder().setType(MultipartBody.FORM)
                .addFormDataPart("id", id)
                .addFormDataPart("file", fileName, file.asRequestBody(mimeType.toMediaTypeOrNull()))
                .build()
            val text = execute("POST", "/tasks/$taskId/attachments", body).text()
            decode(text)
        }

    /** New profile photo (D-167); the server crops it to a square. */
    suspend fun uploadAvatar(file: File, mimeType: String): Me =
        withContext(Dispatchers.IO) {
            val body = MultipartBody.Builder().setType(MultipartBody.FORM)
                .addFormDataPart("file", "avatar", file.asRequestBody(mimeType.toMediaTypeOrNull()))
                .build()
            val text = execute("PUT", "/me/avatar", body).text()
            decode(text)
        }

    suspend fun deleteAvatar(): Me = decode(request("DELETE", "/me/avatar"))

    suspend fun deleteAttachment(id: String) {
        request("DELETE", "/attachments/$id")
    }

    /** Streams a file (download or preview) into [target], via a temp file so a broken transfer leaves nothing behind. */
    suspend fun downloadTo(path: String, target: File, onProgress: ((Long) -> Unit)? = null) = withContext(Dispatchers.IO) {
        target.parentFile?.mkdirs()
        val tmp = File(target.parentFile, "${target.name}.part")
        try {
            execute("GET", path, null).use { res ->
                tmp.outputStream().use { out ->
                    val input = res.body.byteStream()
                    val buffer = ByteArray(64 * 1024)
                    var done = 0L
                    while (true) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        out.write(buffer, 0, n)
                        done += n
                        onProgress?.invoke(done)
                    }
                }
            }
        } catch (e: IOException) {
            tmp.delete()
            throw NetworkException(e)
        }
        if (!tmp.renameTo(target)) {
            tmp.delete()
            throw NetworkException(IOException("cannot store ${target.name}"))
        }
    }

    /** [code]: second factor (D-193), only for accounts that have one. */
    suspend fun login(username: String, password: String, deviceName: String, code: String? = null): LoginResponse {
        val body = buildJsonObject {
            put("username", username)
            put("password", password)
            put("device_name", deviceName)
            put("platform", "android")
            code?.let { put("code", it) }
        }
        return decode(request("POST", "/auth/login", body.toString(), auth = false))
    }

    /** Creates the account of an invited person and logs this device in (no token needed). */
    suspend fun acceptInvite(code: String, username: String, displayName: String, password: String, deviceName: String): LoginResponse {
        val body = buildJsonObject {
            put("code", code)
            put("username", username)
            put("display_name", displayName)
            put("password", password)
            put("device_name", deviceName)
            put("platform", "android")
        }
        return decode(request("POST", "/auth/invite/accept", body.toString(), auth = false))
    }

    suspend fun logout() {
        request("POST", "/auth/logout")
    }

    suspend fun me(): Me = decode(request("GET", "/me"))

    suspend fun updateMe(patch: JsonObject): Me = decode(request("PATCH", "/me", patch.toString()))

    suspend fun devices(): List<Device> = decode(request("GET", "/devices"))

    suspend fun updateDevice(id: String, patch: JsonObject): Device =
        decode(request("PATCH", "/devices/$id", patch.toString()))

    /** No push service: this device fetches its messages (D-059). */
    suspend fun registerPoll(id: String): Device =
        decode(request("PUT", "/devices/$id/push", """{"kind":"poll"}"""))

    /** What happened to a task (D-165), newest first, as text in this device's language. */
    suspend fun taskHistory(id: String): TaskHistory = decode(request("GET", "/tasks/$id/history"))

    suspend fun testPush(id: String) {
        request("POST", "/devices/$id/push/test")
    }

    suspend fun attachmentUsage(): AttachmentUsage = decode(request("GET", "/attachments/usage"))

    /** The version the server runs (GET /health); null if it does not say. */
    suspend fun serverVersion(): String? =
        (WireJson.parseToJsonElement(request("GET", "/health", auth = false)) as? kotlinx.serialization.json.JsonObject)
            ?.get("version")?.let { it as? kotlinx.serialization.json.JsonPrimitive }?.takeIf { it.isString }?.content

    suspend fun messages(after: Long): PushMessages = decode(request("GET", "/push/messages?after=$after"))

    suspend fun changePassword(current: String, new: String) {
        val body = buildJsonObject {
            put("current_password", current)
            put("new_password", new)
            put("revoke_other_devices", true)
        }
        request("POST", "/me/password", body.toString())
    }

    // "Zuletzt gelöscht" (D-216)

    suspend fun trash(): List<TrashEntry> = decode(request("GET", "/trash"))

    suspend fun restoreFromTrash(entry: TrashEntry) {
        request("POST", "/trash/restore", buildJsonObject { put("entity", entry.entity); put("id", entry.id) }.toString())
    }

    // Templates (D-217)

    suspend fun templates(): List<Template> = decode(request("GET", "/templates"))

    suspend fun putTemplate(id: String, template: TemplateInput): Template =
        decode(request("PUT", "/templates/$id", WireJson.encodeToString(TemplateInput.serializer(), template)))

    suspend fun deleteTemplate(id: String) {
        request("DELETE", "/templates/$id")
    }

    // Second factor (D-193)

    suspend fun twoFactor(): TwoFactorStatus = decode(request("GET", "/me/2fa"))

    suspend fun setupTwoFactor(password: String): TwoFactorSetup =
        decode(request("POST", "/me/2fa/setup", buildJsonObject { put("password", password) }.toString()))

    suspend fun enableTwoFactor(code: String): TwoFactorEnabled =
        decode(request("POST", "/me/2fa/enable", buildJsonObject { put("code", code) }.toString()))

    suspend fun disableTwoFactor(password: String, code: String) {
        request("POST", "/me/2fa/disable", buildJsonObject { put("password", password); put("code", code) }.toString())
    }

    // Access keys for other programs (D-192); [revokeDevice] withdraws one

    suspend fun accessKeys(): List<AccessKey> = decode(request("GET", "/me/keys"))

    /** The answer is the only place with the key itself ([AccessKey.token]). */
    suspend fun createAccessKey(name: String, password: String, readOnly: Boolean): AccessKey =
        decode(request("POST", "/me/keys", buildJsonObject { put("name", name); put("password", password); put("read_only", readOnly) }.toString()))

    /** When the server was last backed up (D-191, admins). */
    suspend fun backupStatus(): BackupStatus = decode(request("GET", "/backup"))

    /** "Alles löschen" (D-178, admins): tasks, projects and shopping lists of everyone. */
    suspend fun wipe(password: String): org.familytasks.app.core.WipeResult =
        decode(request("POST", "/wipe", buildJsonObject { put("password", password) }.toString()))

    suspend fun revokeDevice(id: String) {
        request("POST", "/devices/$id/revoke")
    }

    // ---------------------------------------------------------------- admin

    suspend fun users(): List<SyncUser> = decode(request("GET", "/users"))

    suspend fun createUser(username: String, displayName: String, password: String): SyncUser {
        val body = buildJsonObject {
            put("username", username)
            put("display_name", displayName)
            put("password", password)
        }
        return decode(request("POST", "/users", body.toString()))
    }

    suspend fun updateUser(id: String, patch: JsonObject): SyncUser =
        decode(request("PATCH", "/users/$id", patch.toString()))

    /** Sets a new password for someone who forgot theirs; [ownPassword] confirms it (D-201). */
    suspend fun resetPassword(id: String, newPassword: String, ownPassword: String) {
        request("POST", "/users/$id/password", buildJsonObject { put("new_password", newPassword); put("current_password", ownPassword) }.toString())
    }

    suspend fun createInvite(): Invite = decode(request("POST", "/invites", "{}"))

    /** Invitations still open (admin only), oldest first. */
    suspend fun invites(): List<OpenInvite> = decode(request("GET", "/invites"))

    suspend fun deleteInvite(id: String) {
        request("DELETE", "/invites/$id")
    }

    suspend fun sync(body: SyncRequest): SyncResponse =
        decode(request("POST", "/sync", WireJson.encodeToString(SyncRequest.serializer(), body)))
}

@kotlinx.serialization.Serializable
data class HistoryEntry(val id: Long, val actorId: String, val at: String, val kind: String, val text: String)

@kotlinx.serialization.Serializable
data class TaskHistory(val entries: List<HistoryEntry>)

@kotlinx.serialization.Serializable
data class TwoFactorStatus(val enabled: Boolean, val recoveryCodesLeft: Int)

@kotlinx.serialization.Serializable
data class TwoFactorSetup(val secret: String, val otpauthUrl: String)

@kotlinx.serialization.Serializable
data class TwoFactorEnabled(val recoveryCodes: List<String>)

@kotlinx.serialization.Serializable
data class AccessKey(val id: String, val name: String, val readOnly: Boolean, val lastUsedAt: String?, val token: String? = null)

@kotlinx.serialization.Serializable
data class BackupStatus(val lastAt: String?, val sizeBytes: Long?, val warnAfterDays: Int, val overdue: Boolean, val scriptOutdated: Boolean = false)
