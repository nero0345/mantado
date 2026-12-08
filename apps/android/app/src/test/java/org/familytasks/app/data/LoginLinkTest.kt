package org.familytasks.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Sign-in links from the web app (D-153). */
class LoginLinkTest {
    @Test
    fun readsServerAndUser() {
        assertEquals(
            LoginLink("https://mantado.example.org", "anna"),
            LoginLinks.parse("mantado://login?server=https%3A%2F%2Fmantado.example.org%2F&user=anna"),
        )
        assertEquals(LoginLink("http://192.168.1.5:3000/mantado", null), LoginLinks.parse("mantado://login?server=http%3A%2F%2F192.168.1.5%3A3000%2Fmantado"))
    }

    @Test
    fun refusesAnythingElse() {
        assertNull(LoginLinks.parse(null))
        assertNull(LoginLinks.parse("mantado://login"))
        assertNull(LoginLinks.parse("mantado://other?server=https%3A%2F%2Fx.org"))
        assertNull(LoginLinks.parse("https://login?server=https%3A%2F%2Fx.org"))
        assertNull(LoginLinks.parse("mantado://login?server=javascript%3Aalert(1)"))
        assertNull(LoginLinks.parse("mantado://login?server=file%3A%2F%2F%2Fdata"))
        assertNull(LoginLinks.parse("mantado://login?server=%ZZ"))
    }

    @Test
    fun dropsAnOddUserName() {
        assertNull(LoginLinks.parse("mantado://login?server=https%3A%2F%2Fx.org&user=")?.username)
        assertNull(LoginLinks.parse("mantado://login?server=https%3A%2F%2Fx.org&user=${"a".repeat(40)}")?.username)
    }
}
