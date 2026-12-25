package org.familytasks.app

// App lock (D-205): with the switch on, Mantado asks for fingerprint, face or the phone's own screen
// lock when it is opened. It guards the windows with the tasks in them (MainActivity, QuickActivity);
// widgets, notifications, the watch and "Teilen → Mantado" work as before. Nothing gets encrypted by it.

import android.app.Activity
import android.app.KeyguardManager
import android.content.SharedPreferences
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import android.view.WindowManager
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.familytasks.wearlink.tr

/**
 * Whether the app is locked. [deviceSecure]: the phone has a screen lock; without one there is
 * nothing to ask for, and removing it takes the PIN anyway. [clock]: time since boot, in ms.
 */
class AppLock(private val prefs: SharedPreferences, private val deviceSecure: () -> Boolean, private val clock: () -> Long) {
    private val _enabled = MutableStateFlow(prefs.getBoolean(KEY, false))
    val enabled: StateFlow<Boolean> = _enabled

    // A new process always starts locked.
    private val _locked = MutableStateFlow(_enabled.value && deviceSecure())
    val locked: StateFlow<Boolean> = _locked

    private var visible = 0
    private var leftAt: Long? = null

    fun setEnabled(on: Boolean) {
        prefs.edit().putBoolean(KEY, on).apply()
        _enabled.value = on
        _locked.value = false
    }

    /** A guarded window comes to the front. */
    fun onStart() {
        // The screen lock was removed in the meantime: nothing left to ask for.
        if (!deviceSecure()) _locked.value = false
        if (visible++ > 0) return
        val away = leftAt?.let { clock() - it } ?: return
        if (_enabled.value && away >= GRACE_MS && deviceSecure()) _locked.value = true
    }

    fun onStop() {
        visible = (visible - 1).coerceAtLeast(0)
        if (visible == 0) leftAt = clock()
    }

    fun unlock() {
        _locked.value = false
    }

    companion object {
        /** A short look at another app, the camera or a file picker does not lock. */
        const val GRACE_MS = 60_000L
        private const val KEY = "app_lock"
    }
}

fun Activity.isDeviceSecure(): Boolean = getSystemService(KeyguardManager::class.java).isDeviceSecure

/** Fingerprint, face or the phone's PIN, pattern or password. [onResult] gets true once it was right. */
fun Activity.confirmOwner(title: String, onResult: (Boolean) -> Unit) {
    val builder = BiometricPrompt.Builder(this).setTitle(title)
    if (Build.VERSION.SDK_INT >= 30) {
        builder.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL)
    } else {
        @Suppress("DEPRECATION")
        builder.setDeviceCredentialAllowed(true)
    }
    val callback = object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) = onResult(true)
        override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) = onResult(false)
    }
    runCatching { builder.build().authenticate(CancellationSignal(), mainExecutor, callback) }.onFailure { onResult(false) }
}

/** With the lock on, the overview of recent apps does not show the tasks either. */
fun Activity.hideFromRecents(hide: Boolean) {
    if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(!hide)
    else if (hide) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
}
