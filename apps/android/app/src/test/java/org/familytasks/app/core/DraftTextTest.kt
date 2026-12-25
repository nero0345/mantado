package org.familytasks.app.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** What happens to typed text when the saved value changes underneath (D-207). */
class DraftTextTest {
    @Test
    fun savingDoesNotEatTheSpaceBeforeTheNextWord() {
        val draft = DraftText("")
        draft.text = "Milch "
        assertEquals("Milch ", draft.take())
        draft.onStored("Milch")
        assertEquals("Milch ", draft.text)
        assertNull("nothing new to save", draft.take())
        draft.text = "Milch holen"
        assertEquals("Milch holen", draft.take())
    }

    @Test
    fun typingGoesOnWhileAnEarlierVersionIsSaved() {
        val draft = DraftText("")
        draft.text = "Mil"
        draft.take()
        draft.text = "Milch"
        draft.onStored("Mil")
        assertEquals("Milch", draft.text)
        assertEquals("Milch", draft.take())
    }

    @Test
    fun aChangeFromElsewhereShowsOnlyWithoutUnsavedText() {
        val draft = DraftText("alt")
        draft.onStored("von anderswo")
        assertEquals("von anderswo", draft.text)
        assertFalse(draft.unsaved)
        draft.text = "meins"
        draft.onStored("noch etwas")
        assertEquals("meins", draft.text)
        assertTrue(draft.unsaved)
    }

    @Test
    fun leavingRightAfterTypingStillHasSomethingToSave() {
        val draft = DraftText("a")
        draft.text = "ab"
        assertEquals("ab", draft.take())
        assertNull(draft.take())
    }
}
