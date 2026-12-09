package org.familytasks.wear

import androidx.test.core.app.ApplicationProvider
import androidx.wear.protolayout.DeviceParametersBuilders
import java.time.ZoneId
import java.time.ZonedDateTime
import org.familytasks.wearlink.WatchAction
import org.familytasks.wearlink.WatchReminder
import org.familytasks.wearlink.WatchSnapshot
import org.familytasks.wearlink.WatchTask
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "de")
class WatchTest {
    private val context = ApplicationProvider.getApplicationContext<android.content.Context>()
    private val zone = ZoneId.of("Europe/Berlin")
    private val at1432 = ZonedDateTime.of(2026, 11, 21, 14, 32, 0, 0, zone).toInstant().toEpochMilli()

    private val snapshot = WatchSnapshot(
        createdAt = 1,
        today = "2026-11-21",
        tasks = listOf(
            WatchTask("old", "Steuer", "2026-11-18"),
            WatchTask("mow", "Rasen mähen", "2026-11-21", dueTime = "10:00", topic = "Garten", subtasksDone = 1, subtasksTotal = 3, attachments = 2),
            WatchTask("milk", "Milch", "2026-11-21"),
            WatchTask("bread", "Brot", "2026-11-21", done = true),
        ),
        reminders = listOf(WatchReminder("reminder:mow:1", "mow", "Rasen mähen", 5_000, "10:00")),
    )

    @Test
    fun metaLineIsShort() {
        val today = snapshot.today
        assertEquals("Überfällig, Mi 18.11.", watchMeta(snapshot.tasks[0], today))
        assertEquals("10:00 · Garten · 1/3 · 2 Anhänge", watchMeta(snapshot.tasks[1], today))
        assertNull(watchMeta(snapshot.tasks[2], today))
        assertEquals("1 Anhang", watchMeta(WatchTask("x", "X", today, attachments = 1), today))
    }

    @Test
    fun capturedStatusFollowsThePhone() {
        assertEquals("Wird übertragen …", capturedStatus(null))
        assertEquals("In der Inbox", capturedStatus(true))
        assertEquals("Wartet aufs Handy", capturedStatus(false))
    }

    @Test
    fun statusLineExplainsWhatIsMissing() {
        fun state(s: WatchSnapshot?, pending: List<WatchAction> = emptyList(), reachable: Boolean? = true) =
            WatchState(s, s, pending, at1432, reachable)
        assertEquals("Verbinde mit dem Handy …", statusLine(state(null, reachable = null), zone))
        assertTrue(statusLine(state(null, reachable = false), zone)!!.startsWith("Handy nicht erreichbar"))
        assertEquals("Bitte zuerst auf dem Handy in Mantado anmelden.", statusLine(state(snapshot.copy(loggedIn = false)), zone))
        assertEquals("Bitte Mantado auf der Uhr aktualisieren.", statusLine(state(snapshot.copy(protocol = 99)), zone))
        assertNull(statusLine(state(snapshot), zone))
        val capture = WatchAction.Capture("1", "t", "Brot")
        assertEquals("Handy nicht erreichbar. 1 neue Aufgabe wartet. Stand 14:32", statusLine(state(snapshot, listOf(capture), false), zone))
        assertEquals("2 neue Aufgaben werden übertragen …", statusLine(state(snapshot, listOf(capture, capture.copy(id = "2"))), zone))
        assertEquals("Handy nicht erreichbar. Stand 14:32", statusLine(state(snapshot, reachable = false), zone))
    }

    @Test
    fun storeKeepsTheQueueUntilThePhoneConfirms() {
        val store = WatchStore.get(context)
        store.onSnapshot(snapshot, now = at1432)
        store.setDone("milk", true)
        store.setDone("milk", false) // replaces the first one
        store.setDone("old", true)
        val capture = store.capture("  Brot kaufen ")
        var s = store.state.value
        assertEquals(3, s.pending.size)
        assertEquals("Brot kaufen", capture.title)
        assertEquals(false, s.shown!!.tasks.single { it.id == "milk" }.done)
        assertEquals(true, s.shown!!.tasks.single { it.id == "old" }.done)
        assertEquals(1, s.pendingCaptures)

        // The phone confirms two of three; the third stays queued.
        val confirmed = s.pending.take(2).map { it.id }
        store.onSnapshot(snapshot.copy(applied = confirmed), now = at1432 + 1000)
        s = store.state.value
        assertEquals(1, s.pending.size)
        assertEquals(true, s.phoneReachable)
        assertEquals(at1432 + 1000, s.receivedAt)
    }

    @Test
    fun remindersOnlyForOpenTasksTheSnapshotStillKnows() {
        assertTrue(WatchReminders.stillDue(snapshot, "reminder:mow:1", "mow"))
        assertFalse(WatchReminders.stillDue(snapshot, "reminder:mow:2", "mow"))
        val done = snapshot.copy(tasks = snapshot.tasks.map { if (it.id == "mow") it.copy(done = true) else it })
        assertFalse(WatchReminders.stillDue(done, "reminder:mow:1", "mow"))
        assertFalse(WatchReminders.stillDue(snapshot.copy(loggedIn = false), "reminder:mow:1", "mow"))
        // A reminder for a task that is not in today's list (due tomorrow morning) still counts.
        val tomorrow = snapshot.copy(reminders = listOf(WatchReminder("reminder:t:1", "t", "Arzt", 9_000)))
        assertTrue(WatchReminders.stillDue(tomorrow, "reminder:t:1", "t"))
    }

    @Test
    fun tileShowsTheNextOpenTasks() {
        val state = WatchState(snapshot, snapshot, emptyList(), at1432, true)
        val content = tileContent(state, "2026-11-21")
        assertEquals(listOf("Steuer", "Rasen mähen"), content.tasks.map { it.title })
        assertEquals(listOf(true, false), content.tasks.map { it.overdue })
        assertEquals(1, content.more)
        assertNull(content.message)
        assertEquals(snapshot.tasks.count { it.done } to snapshot.tasks.size, content.done to content.total)
        assertFalse(content.restful)

        // Everything done: the manta rests there (D-145).
        val allDone = snapshot.copy(tasks = snapshot.tasks.map { it.copy(done = true) })
        val resting = tileContent(WatchState(allDone, allDone, emptyList(), 0, true), "2026-11-21")
        assertTrue(resting.restful)
        assertEquals(resting.total, resting.done)
        assertEquals(
            "Noch keine Liste für heute. Handy in der Nähe?",
            tileContent(WatchState(allDone, allDone, emptyList(), 0, true), "2026-11-22").message,
        )
        assertNotNull(tileContent(WatchState(null, null, emptyList(), 0, false), "2026-11-21").message)

        assertEquals(0xFF2E7D32.toInt(), tileColor("#2e7d32"))
        assertNull(tileColor("blue"))
        assertNull(tileColor(null))

        // The layout builds for a round screen, with the ring and the microphone.
        val device = DeviceParametersBuilders.DeviceParameters.Builder()
            .setScreenWidthDp(192).setScreenHeightDp(192).setScreenDensity(2f)
            .setScreenShape(DeviceParametersBuilders.SCREEN_SHAPE_ROUND).build()
        fun proto(c: TileContent) = androidx.wear.protolayout.LayoutElementBuilders.Layout.fromLayoutElement(todayTileLayout(context, device, c)).toByteArray().decodeToString()
        val list = proto(content)
        assertTrue(list.contains("Rasen mähen") && list.contains("+1 weitere") && list.contains("mic") && list.contains("Neue Aufgabe diktieren"))
        val rest = proto(resting)
        assertTrue(rest.contains("Alles geschafft") && rest.contains("manta"))
    }

    @Test
    fun infoScreenSaysWhatTheUpdateCheckFound() {
        // D-176: the phone reports the newest watch app the server offers.
        val newer = snapshot.copy(watchAppCode = 100031, watchAppName = "0.10.3")
        val none = UpdateState.None
        assertEquals("Version 0.10.3 kommt vom Handy …", updateCheckText(UpdateCheck.ANSWERED, 100021, newer, none))
        assertEquals("Du hast die neueste Version.", updateCheckText(UpdateCheck.ANSWERED, 100031, newer, none))
        assertEquals("Das Handy kennt keine Uhr-App auf dem Server.", updateCheckText(UpdateCheck.ANSWERED, 100031, snapshot, none))
        // Before asking, an unknown version says nothing.
        assertNull(updateCheckText(null, 100031, snapshot, none))
        assertEquals("Frage beim Handy nach …", updateCheckText(UpdateCheck.ASKING, 100021, newer, none))
        assertEquals("Ohne Handy in der Nähe geht das nicht.", updateCheckText(UpdateCheck.NO_PHONE, 100021, newer, none))
        // A received update has its own card.
        assertNull(updateCheckText(UpdateCheck.ANSWERED, 100021, newer, UpdateState.Ready("0.10.3")))
    }

    @Test
    fun infoScreenShowsThePhoneLink() {
        val s = WatchState(snapshot, snapshot, emptyList(), at1432, true)
        assertEquals("Mit dem Handy verbunden. Liste von 14:32 Uhr.", phoneText(s, zone))
        assertEquals("Handy nicht erreichbar.", phoneText(WatchState(null, null, emptyList(), 0, false), zone))
    }
}
