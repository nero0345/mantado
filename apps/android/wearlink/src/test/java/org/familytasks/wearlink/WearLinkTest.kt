package org.familytasks.wearlink

import org.junit.Assert.assertEquals
import org.junit.Test

class WearLinkTest {
    private val snapshot = WatchSnapshot(
        createdAt = 1_000,
        today = "2026-11-21",
        userName = "Anna",
        tasks = listOf(
            WatchTask("a", "Steuer", "2026-11-19"),
            WatchTask("b", "Rasen mähen", "2026-11-21", dueTime = "10:00", topic = "Garten", topicColor = "#2e7d32", attachments = 2),
            WatchTask("c", "Milch", "2026-11-21"),
            WatchTask("d", "Bäcker", "2026-11-21", done = true),
        ),
        reminders = listOf(WatchReminder("reminder:b:1", "b", "Rasen mähen", 5_000, "10:00")),
        applied = listOf("x"),
    )

    @Test
    fun roundTripsThroughJson() {
        assertEquals(snapshot, decodeSnapshot(snapshot.encode()))
        val actions = WatchActions(actions = listOf(WatchAction.SetDone("1", "b", true), WatchAction.Capture("2", "n", "Brot kaufen")))
        assertEquals(actions, decodeActions(actions.encode()))
        // Type tags are part of the contract between two separately installed apps.
        val json = actions.encode().decodeToString()
        assertEquals(true, json.contains("\"type\":\"done\"") && json.contains("\"type\":\"capture\""))
    }

    @Test
    fun ignoresFieldsFromNewerVersions() {
        val json = """{"protocol":2,"createdAt":1,"today":"2026-11-21","future":true,"tasks":[{"id":"a","title":"A","dueDate":"2026-11-21","colour":"x"}]}"""
        val parsed = decodeSnapshot(json.toByteArray())
        assertEquals(2, parsed.protocol)
        assertEquals("A", parsed.tasks.single().title)
    }

    @Test
    fun watchReportsItsAppVersion() {
        // D-144: the phone hands a newer watch APK only to watches that say which version they run.
        val actions = WatchActions(appVersion = 90071)
        assertEquals(90071L, decodeActions(actions.encode()).appVersion)
        // Watches without self-update send no version: 0 means "do not send an APK".
        assertEquals(0L, decodeActions("""{"protocol":1,"actions":[]}""".toByteArray()).appVersion)
    }

    @Test
    fun pendingActionsAreShownUntilThePhoneConfirmsThem() {
        val pending = listOf(
            WatchAction.SetDone("1", "c", true),
            WatchAction.SetDone("2", "d", false),
            WatchAction.SetDone("3", "a", true),
            WatchAction.Capture("4", "n", "Brot"),
        )
        val shown = snapshot.withPending(pending)
        // Overdue stays on top (also when ticked), open before done.
        assertEquals(listOf("a", "b", "d", "c"), shown.tasks.map { it.id })
        assertEquals(listOf(true, false, false, true), shown.tasks.map { it.done })
        // A later action on the same task wins.
        val toggledBack = snapshot.withPending(pending + WatchAction.SetDone("5", "c", false))
        assertEquals(false, toggledBack.tasks.single { it.id == "c" }.done)

        assertEquals(listOf("2", "4"), pending.without(listOf("1", "3", "zzz")).map { it.id })
        assertEquals(snapshot, snapshot.withPending(emptyList()))
    }
}
