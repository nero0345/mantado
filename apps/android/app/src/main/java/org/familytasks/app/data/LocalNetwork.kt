package org.familytasks.app.data

// Android 17 (API 37) blocks connections to the local network (private IP addresses, .local
// names) unless the app holds ACCESS_LOCAL_NETWORK. A Mantado server at home is such an address.

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import java.net.URI

object LocalNetwork {
    const val PERMISSION = "android.permission.ACCESS_LOCAL_NETWORK"

    val applies: Boolean get() = Build.VERSION.SDK_INT >= 37

    fun granted(context: Context): Boolean =
        !applies || ContextCompat.checkSelfPermission(context, PERMISSION) == PackageManager.PERMISSION_GRANTED

    /** True when the permission is missing and the server address looks like one in the local network. */
    fun needed(context: Context, serverUrl: String?): Boolean =
        applies && !granted(context) && serverUrl != null && isLocalAddress(serverUrl)

    /** Only by the address itself; a public name that resolves to a home IP is not recognised. */
    fun isLocalAddress(url: String): Boolean {
        val host = runCatching { URI(url.trim()).host }.getOrNull()?.lowercase()?.trim('[', ']') ?: return false
        if (host == "localhost" || '.' !in host && ':' !in host) return true
        if (LOCAL_SUFFIXES.any { host.endsWith(it) }) return true
        val v4 = host.split('.').mapNotNull { it.toIntOrNull() }
        if (v4.size == 4 && host.count { it == '.' } == 3) {
            val (a, b) = v4
            return a == 10 || a == 127 || (a == 172 && b in 16..31) || (a == 192 && b == 168) || (a == 169 && b == 254)
        }
        if (':' in host) return host == "::1" || host.startsWith("fe8") || host.startsWith("fe9") ||
            host.startsWith("fea") || host.startsWith("feb") || host.startsWith("fc") || host.startsWith("fd")
        return false
    }

    private val LOCAL_SUFFIXES = listOf(".local", ".lan", ".home", ".home.arpa", ".internal", ".fritz.box", ".localdomain")
}
