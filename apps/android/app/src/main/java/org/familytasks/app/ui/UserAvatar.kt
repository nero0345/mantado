package org.familytasks.app.ui

// Profile photos (D-167): a user's picture from /users/{id}/avatar?v=<version>, or their initials
// on a colour of their own. Pictures are stored in the cache folder per version, so they also
// show offline; a new version replaces the old file.

import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.familytasks.app.MantadoApp
import org.familytasks.app.core.AVATAR_UNKNOWN

object Avatars {
    private val memory = LruCache<String, ImageBitmap>(48)

    private fun dir(app: MantadoApp) = File(app.cacheDir, "avatars")

    /** Signing out: the faces belong to the account, too. */
    fun clear(app: MantadoApp) {
        memory.evictAll()
        dir(app).deleteRecursively()
    }

    /** The picture, from memory, the cache folder or the server; null without connection or photo. */
    suspend fun load(app: MantadoApp, id: String, version: String): ImageBitmap? = withContext(Dispatchers.IO) {
        val key = "$id-$version"
        memory.get(key)?.let { return@withContext it }
        val file = File(dir(app), "$key.webp")
        if (!file.exists()) {
            runCatching { app.api.downloadTo("/users/$id/avatar?v=$version", file) }.onFailure { return@withContext null }
            dir(app).listFiles { f -> f.name.startsWith("$id-") && f.name != file.name }?.forEach { it.delete() }
        }
        BitmapFactory.decodeFile(file.path)?.asImageBitmap()?.also { memory.put(key, it) }
    }
}

fun initialsOf(name: String): String =
    name.split(' ', '-').filter { it.isNotBlank() }.take(2).joinToString("") { it.take(1).uppercase() }.ifEmpty { "?" }

@Composable
fun UserAvatar(id: String, name: String, version: String?, size: Dp = 28.dp, modifier: Modifier = Modifier) {
    val app = LocalContext.current.applicationContext as MantadoApp
    val usable = version?.takeIf { it != AVATAR_UNKNOWN }
    val picture by produceState<ImageBitmap?>(null, id, usable) { value = usable?.let { Avatars.load(app, id, it) } }
    val shape = modifier.size(size).clip(CircleShape)
    picture?.let {
        Image(it, name, shape, contentScale = ContentScale.Crop)
        return
    }
    Box(shape.background(parseHexColor(colorForId(id))), contentAlignment = Alignment.Center) {
        Text(initialsOf(name), color = Color.White, fontSize = (size.value * 0.4f).sp, style = MaterialTheme.typography.labelSmall)
    }
}

/** Members of a shared project as overlapping faces (D-167). */
@Composable
fun AvatarStack(users: List<Triple<String, String, String?>>, size: Dp = 26.dp, max: Int = 6) {
    val ring = MaterialTheme.colorScheme.surface
    Row(horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy((-8).dp)) {
        users.take(max).forEach { (id, name, version) ->
            UserAvatar(id, name, version, size, Modifier.border(2.dp, ring, CircleShape))
        }
    }
}
