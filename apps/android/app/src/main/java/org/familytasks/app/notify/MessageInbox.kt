package org.familytasks.app.notify

// Messages the server keeps for this device instead of pushing them (D-059): change
// notifications, test messages and "dismiss" for notifications that became stale.

import org.familytasks.app.data.Api
import org.familytasks.app.data.Session

class MessageInbox(private val api: Api, private val session: Session, private val notifications: Notifications) {
    /** Fetches, shows and confirms waiting messages. */
    suspend fun fetch() {
        val s = session.current?.takeUnless { it.isLocal } ?: return
        // Registration can fail at login (server briefly unreachable); catch up here.
        if (s.device.pushKind != "poll") session.updateDevice(api.registerPoll(s.device.id))
        var cursor = session.messageCursor
        // Bounded: a few pages at most, the server keeps the rest for the next round.
        repeat(5) {
            val page = api.messages(cursor).messages
            if (page.isEmpty()) {
                session.messageCursor = cursor
                return
            }
            for (m in page) {
                val msg = m.message
                if (msg.type == "dismiss") msg.tags.orEmpty().forEach(notifications::cancel) else notifications.show(msg)
                cursor = maxOf(cursor, m.id)
            }
            session.messageCursor = cursor
        }
    }
}
