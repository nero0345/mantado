package org.familytasks.app.data

import java.net.URLDecoder

/** What the invitee pasted: the server address (when it was a whole link) and the invitation code. */
data class InviteInput(val server: String?, val code: String)

/**
 * Reads an invitation as people paste it into the login screen (D-110): the whole link
 * `https://server/#invite=inv_…`, the shared text "Einladung zu Mantado: https://…", or the bare code.
 */
object InviteLink {
    private const val MARK = "#invite="

    fun parse(text: String): InviteInput? {
        val t = text.trim()
        if (t.isEmpty()) return null
        val at = t.indexOf(MARK)
        if (at < 0) return if (t.any { it.isWhitespace() }) null else InviteInput(null, t)
        val raw = t.substring(at + MARK.length).takeWhile { !it.isWhitespace() }
        val code = runCatching { URLDecoder.decode(raw, "UTF-8") }.getOrDefault(raw)
        if (code.isEmpty()) return null
        val start = t.lastIndexOf("http", at)
        val server = if (start >= 0) t.substring(start, at).trimEnd('/').takeIf { it.startsWith("http://") || it.startsWith("https://") } else null
        return InviteInput(server, code)
    }
}
