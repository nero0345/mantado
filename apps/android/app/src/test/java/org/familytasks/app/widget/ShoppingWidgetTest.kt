package org.familytasks.app.widget

import org.familytasks.app.core.Task
import org.familytasks.app.core.Topic
import org.familytasks.app.ui.rotationFields
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** The shopping list widget (D-213). */
@RunWith(RobolectricTestRunner::class)
class ShoppingWidgetTest {
    private fun list(id: String, shopping: Boolean = true, archived: Boolean = false, sorted: Boolean = true) =
        Topic(id = id, name = id, ownerId = "me", createdAt = "", shopping = shopping, archived = archived, shoppingSorted = sorted, sortKey = id)

    private fun item(id: String, title: String, topic: String = "a", status: String = "open") = Task(id = id, title = title, topicId = topic, status = status, sortKey = id, creatorId = "me", createdAt = "")

    @Test
    fun showsTheChosenListOrTheOnlyOne() {
        val a = list("a")
        val topics = listOf(a, list("house", shopping = false), list("old", archived = true))
        assertEquals(a, widgetList(topics, null))
        assertEquals(a, widgetList(topics, "a"))
        // The chosen list was archived: ask again instead of showing another one.
        assertNull(widgetList(topics, "old"))
        assertNull(widgetList(topics + list("b"), null))
    }

    @Test
    fun showsOpenItemsInTheOrderOfTheApp() {
        val items = listOf(item("1", "Milch"), item("2", "Äpfel"), item("3", "Brot", status = "done"), item("4", "Schraube", topic = "b"))
        assertEquals(listOf("Äpfel", "Milch"), widgetItems(items, list("a")).map { it.title })
        assertEquals(listOf("Milch", "Äpfel"), widgetItems(items, list("a", sorted = false)).map { it.title })
    }

    @Test
    fun theFirstTapOnSomeoneElseStartsWithWhoHasTheTask() {
        val task = Task(id = "t", title = "Müll", assigneeId = "me", creatorId = "me", createdAt = "")
        assertEquals("[\"me\",\"ben\"]", rotationFields(task, "ben")!!["rotation_ids"].toString())
        val both = task.copy(rotationIds = listOf("me", "ben", "cleo"))
        val without = rotationFields(both, "me")!!
        assertEquals("[\"ben\",\"cleo\"]", without["rotation_ids"].toString())
        assertEquals("\"ben\"", without["assignee_id"].toString())
    }
}
