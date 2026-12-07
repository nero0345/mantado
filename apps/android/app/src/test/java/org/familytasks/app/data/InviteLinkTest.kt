package org.familytasks.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class InviteLinkTest {
    @Test
    fun wholeLinkGivesServerAndCode() {
        assertEquals(InviteInput("https://mantado.example.de", "inv_abc-DEF_123"), InviteLink.parse("https://mantado.example.de/#invite=inv_abc-DEF_123"))
        assertEquals(InviteInput("http://192.168.1.5:3000", "inv_x"), InviteLink.parse("  http://192.168.1.5:3000/#invite=inv_x \n"))
    }

    @Test
    fun sharedTextAndEncodedCode() {
        assertEquals(
            InviteInput("https://m.example.org/sub", "inv_a+b"),
            InviteLink.parse("Einladung zu Mantado: https://m.example.org/sub/#invite=inv_a%2Bb danke"),
        )
    }

    @Test
    fun bareCodeKeepsServerOpen() {
        assertEquals(InviteInput(null, "inv_abc"), InviteLink.parse(" inv_abc "))
        assertEquals(InviteInput(null, "inv_abc"), InviteLink.parse("#invite=inv_abc"))
    }

    @Test
    fun rejectsEmptyAndProse() {
        assertNull(InviteLink.parse(""))
        assertNull(InviteLink.parse("https://m.example.org/#invite="))
        assertNull(InviteLink.parse("hier ist kein code"))
    }
}
