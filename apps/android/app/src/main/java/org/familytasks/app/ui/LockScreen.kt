package org.familytasks.app.ui

// The lock in front of the app (D-205, AppLock.kt).

import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.LifecycleResumeEffect
import org.familytasks.app.app
import org.familytasks.app.confirmOwner
import org.familytasks.app.hideFromRecents
import org.familytasks.app.isDeviceSecure
import org.familytasks.wearlink.tr

/**
 * Shows [content] only while the app is unlocked. After a start it is not even built before that.
 * Locked again later, it stays as it was behind the lock, so half-typed text and a running upload
 * survive; the lock is a window of its own, above dialogs that were open.
 */
@Composable
fun AppLockGate(content: @Composable () -> Unit) {
    val activity = LocalActivity.current ?: return content()
    val lock = activity.app.lock
    val locked by lock.locked.collectAsState()
    val enabled by lock.enabled.collectAsState()
    val session by activity.app.session.state.collectAsState()
    LaunchedEffect(enabled) { activity.hideFromRecents(enabled) }
    // Signed out there is nothing to guard.
    val closed = locked && session != null
    var opened by remember { mutableStateOf(!closed) }
    if (!closed) opened = true
    if (opened) content()
    if (closed) {
        // Covers the content in its own window too, wherever the dialog's window does not reach.
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {}
        Dialog(
            onDismissRequest = { activity.moveTaskToBack(true) },
            properties = DialogProperties(dismissOnClickOutside = false, usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
        ) { LockScreen(lock::unlock) }
    }
}

@Composable
private fun LockScreen(onUnlocked: () -> Unit) {
    val activity = LocalActivity.current ?: return
    var asked by remember { mutableStateOf(false) }
    fun ask() = activity.confirmOwner(tr("Mantado entsperren")) { if (it) onUnlocked() }
    LifecycleResumeEffect(Unit) {
        // Asks by itself once; after "Abbrechen" there is the button.
        if (!asked) {
            asked = true
            ask()
        }
        onPauseOrDispose { }
    }
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically), horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(Icons.Outlined.Lock, null, Modifier.size(48.dp), tint = MaterialTheme.colorScheme.primary)
            Text(tr("Mantado ist gesperrt"), style = MaterialTheme.typography.titleLarge)
            Button(onClick = ::ask) { Text(tr("Entsperren")) }
        }
    }
}

/** Settings › App-Sperre. */
@Composable
fun AppLockScreen() {
    val activity = LocalActivity.current ?: return
    val lock = activity.app.lock
    val enabled by lock.enabled.collectAsState()
    var secure by remember { mutableStateOf(activity.isDeviceSecure()) }
    LifecycleResumeEffect(Unit) {
        secure = activity.isDeviceSecure()
        onPauseOrDispose { }
    }
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 48.dp)) {
        TopSpacer()
        SectionHeader(tr("App-Sperre"))
        CardGroup {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(tr("Beim Öffnen entsperren"))
                    Text(tr("Mit Fingerabdruck, Gesicht oder der Displaysperre"), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                // Both ways need the owner: switching on shows that unlocking works on this phone.
                Switch(enabled, { on ->
                    activity.confirmOwner(if (on) tr("App-Sperre einschalten") else tr("App-Sperre ausschalten")) { if (it) lock.setEnabled(on) }
                }, enabled = secure)
            }
            if (!secure) Hint(tr("Dafür braucht das Handy eine Displaysperre. Die richtest du in den Android-Einstellungen ein."))
            Hint(tr("Mantado sperrt sich, wenn du länger als eine Minute weg warst. Widgets, Benachrichtigungen und die Uhr zeigen Aufgaben weiterhin an."))
        }
    }
}
