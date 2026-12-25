package org.familytasks.app.ui

// Clickable links and highlighted mentions (D-202, D-204), and "Ort" in the maps app.

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Spacer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import org.familytasks.app.core.RichText
import org.familytasks.app.core.SyncUser
import org.familytasks.app.core.TextPart
import org.familytasks.wearlink.tr

private fun Context.view(uri: Uri, missing: String) {
    runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri.normalizeScheme()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        .onFailure { Toast.makeText(this, missing, Toast.LENGTH_SHORT).show() }
}

private fun Context.openLink(href: String) = view(Uri.parse(href), tr("Der Link ließ sich nicht öffnen."))

@Composable
fun RichTextView(text: String, users: List<SyncUser>, me: String, style: TextStyle) {
    val context = LocalContext.current
    val primary = MaterialTheme.colorScheme.primary
    val mine = MaterialTheme.colorScheme.primaryContainer
    val onMine = MaterialTheme.colorScheme.onPrimaryContainer
    val shown = remember(text, users, me, primary, mine) {
        buildAnnotatedString {
            for (part in RichText.parse(text, users)) when (part) {
                is TextPart.Plain -> append(part.text)
                is TextPart.Mention -> withStyle(
                    if (me in part.userIds) SpanStyle(color = onMine, background = mine, fontWeight = FontWeight.SemiBold) else SpanStyle(color = primary, fontWeight = FontWeight.SemiBold),
                ) { append(part.text) }
                is TextPart.Link -> withLink(
                    LinkAnnotation.Url(part.href, TextLinkStyles(SpanStyle(color = primary, textDecoration = TextDecoration.Underline))) { context.openLink(part.href) },
                ) { append(part.text) }
            }
        }
    }
    Text(shown, style = style)
}

/** The links of a note, below its text field: inside the field they could not be tapped. */
@Composable
fun NoteLinks(text: String) {
    val context = LocalContext.current
    val links = remember(text) { RichText.links(text) }
    if (links.isNotEmpty()) Column(Modifier.padding(horizontal = 8.dp)) {
        links.forEach { link -> LinkButton(Icons.AutoMirrored.Outlined.OpenInNew, link.text) { context.openLink(link.href) } }
    }
}

/** "Ort" in the maps app of the phone; the address of an online meeting opens as a link. */
@Composable
fun PlaceLink(place: String) {
    val context = LocalContext.current
    val link = remember(place) { RichText.links(place).firstOrNull() }
    Column(Modifier.padding(horizontal = 8.dp)) {
        if (link != null) LinkButton(Icons.AutoMirrored.Outlined.OpenInNew, tr("Link öffnen")) { context.openLink(link.href) }
        else LinkButton(Icons.Outlined.Place, tr("In Karten öffnen")) { context.view(mapUri(place), tr("Auf diesem Handy ist keine Karten-App installiert.")) }
    }
}

internal fun mapUri(place: String): Uri = Uri.parse("geo:0,0?q=" + Uri.encode(place.trim().replace(Regex("\\s+"), " ")))

@Composable
private fun LinkButton(icon: ImageVector, text: String, onClick: () -> Unit) {
    TextButton(onClick) {
        Icon(icon, null, Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(text, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
