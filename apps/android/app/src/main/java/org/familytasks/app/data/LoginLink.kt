package org.familytasks.app.data

import java.net.URI
import java.net.URLDecoder

/** Server address and user name from a sign-in link of the web app. */
data class LoginLink(val server: String, val username: String?)

/**
 * `mantado://login?server=https%3A%2F%2Fmantado.example.org&user=anna` (D-153): the web app
 * offers it after an account was created in the phone's browser, so nobody types the server
 * address. Only http(s) addresses are taken; the password is never part of the link.
 */
object LoginLinks {
    const val SCHEME = "mantado"

    fun parse(text: String?): LoginLink? {
        val uri = runCatching { URI(text?.trim() ?: return null) }.getOrNull() ?: return null
        if (!uri.scheme.equals(SCHEME, ignoreCase = true) || uri.host != "login") return null
        val params = (uri.rawQuery ?: return null).split('&').mapNotNull { part ->
            val i = part.indexOf('=')
            if (i <= 0) null
            else part.substring(0, i) to (runCatching { URLDecoder.decode(part.substring(i + 1), "UTF-8") }.getOrNull() ?: return@mapNotNull null)
        }.toMap()
        val server = params["server"]?.trim()?.trimEnd('/') ?: return null
        val parsed = runCatching { URI(server) }.getOrNull() ?: return null
        if (parsed.scheme?.lowercase() !in setOf("http", "https") || parsed.host.isNullOrEmpty()) return null
        val user = params["user"]?.trim()?.takeIf { it.isNotEmpty() && it.length <= 32 }
        return LoginLink(server, user)
    }
}
