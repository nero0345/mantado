package org.familytasks.app.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.familytasks.app.app
import org.familytasks.app.data.ApiException
import org.familytasks.app.data.InviteLink
import org.familytasks.app.data.LocalNetwork
import org.familytasks.app.data.NetworkException
import org.familytasks.wearlink.tr

private enum class Mode { LOGIN, INVITE, LOCAL }

@Composable
fun LoginScreen() {
    Scaffold(topBar = { WaveHeader("Mantado", tr("Teilen. Erinnern. Abhaken.")) { HeaderLogo() } }) { padding -> LoginForm(Modifier.padding(padding), connect = false) {} }
}

/** The white manta of the app icon, on the blue of the header. */
@Composable
private fun HeaderLogo() = androidx.compose.foundation.Image(
    androidx.compose.ui.res.painterResource(org.familytasks.app.R.drawable.ic_launcher_foreground), null,
    // The drawing keeps the margin of an adaptive icon; most of it is cropped.
    Modifier.size(56.dp).graphicsLayer { scaleX = 1.5f; scaleY = 1.5f },
)

/**
 * A local account (D-113) connects to a server: same form, but on success its data moves into
 * the server account instead of starting empty.
 */
@Composable
fun ConnectScreen(onConnected: () -> Unit) {
    Column {
        TopSpacer()
        LoginForm(Modifier, connect = true, onConnected)
    }
}

@Composable
private fun LoginForm(modifier: Modifier, connect: Boolean, onDone: () -> Unit) {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    var server by remember { mutableStateOf(app.session.lastServerUrl ?: "https://") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    // Invitation (D-110): the pasted link fills in the server; display name and a new password are needed.
    var mode by remember { mutableStateOf(Mode.LOGIN) }
    val inviting = mode == Mode.INVITE
    var invite by remember { mutableStateOf("") }
    var displayName by remember { mutableStateOf("") }
    val parsed = InviteLink.parse(invite)
    // Second factor (D-193): asked for once the server says the account has one.
    var askCode by remember { mutableStateOf(false) }
    var code by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    // Sign-in link from the web app (D-153): server and user name are filled in, the password is not.
    val link by app.loginLink.collectAsState()
    LaunchedEffect(link) {
        val l = link ?: return@LaunchedEffect
        server = l.server
        l.username?.let { username = it }
        if (mode != Mode.LOGIN) mode = Mode.LOGIN
        error = null
        app.loginLink.value = null
    }
    val insecure = server.startsWith("http://")
    var submit: (Boolean) -> Unit = {}
    // Android 17+: a server in the home network needs the "local network" permission.
    val askLocal = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { submit(false) }

    submit = { mayAsk ->
        if (mayAsk && LocalNetwork.needed(context, server)) {
            askLocal.launch(LocalNetwork.PERMISSION)
        } else {
            busy = true
            error = null
            scope.launch {
                try {
                    if (inviting) app.register(server, parsed!!.code, username, displayName, password)
                    else app.login(server, username, password, code.trim().takeIf { askCode && it.isNotEmpty() })
                    onDone()
                } catch (e: ApiException) {
                    if (e.code == "code_required") askCode = true
                    if (e.code == "code_invalid") code = ""
                    error = when {
                        e.code == "code_required" -> null
                        e.code == "code_invalid" -> tr("Der Code stimmt nicht oder ist abgelaufen. Nimm den nächsten, den die App anzeigt.")
                        e.status == 401 -> tr("Benutzername oder Passwort stimmt nicht.")
                        e.status == 429 -> tr("Zu viele Versuche. Bitte kurz warten.")
                        e.status == 0 -> tr("Bitte eine Server-Adresse eingeben.")
                        inviting && e.status == 404 -> tr("Die Einladung ist ungültig oder abgelaufen. Bitte um einen neuen Link.")
                        inviting && e.status == 409 -> tr("Dieser Benutzername ist schon vergeben.")
                        inviting && e.status == 400 -> tr("Bitte prüfe die Eingaben: Benutzername 2 bis 32 Zeichen (Buchstaben, Ziffern, . _ -), Passwort mindestens {n} Zeichen.", "n" to MIN_PASSWORD)
                        inviting -> tr("Konto anlegen fehlgeschlagen: {message}", "message" to e.message)
                        else -> tr("Anmeldung fehlgeschlagen: {message}", "message" to e.message)
                    }
                } catch (e: NetworkException) {
                    android.util.Log.w("Mantado", "login failed", e)
                    error = if (LocalNetwork.applies && !LocalNetwork.granted(context)) {
                        tr("Server nicht erreichbar. Liegt er im Heimnetz, braucht Mantado die Berechtigung für Geräte im lokalen Netzwerk (App-Info › Berechtigungen).")
                    } else {
                        tr("Server nicht erreichbar. Stimmt die Adresse?")
                    }
                } catch (e: IllegalArgumentException) {
                    error = tr("Die Server-Adresse ist ungültig.")
                } finally {
                    busy = false
                }
            }
        }
    }

    Column(
        modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            when {
                mode == Mode.LOCAL -> tr("Mantado läuft dann nur auf diesem Handy und deiner Uhr, ohne Server. Später kannst du ein Server-Konto verbinden und alles übertragen.")
                connect && inviting -> tr("Lege dein Server-Konto mit der Einladung an. Deine Aufgaben, Projekte und Anhänge werden danach übertragen.")
                connect -> tr("Melde dich mit deinem Server-Konto an. Deine Aufgaben, Projekte und Anhänge werden danach übertragen.")
                inviting -> tr("Lege dein Konto mit der Einladung an.")
                else -> tr("Melde dich mit deinem Konto an.")
            },
            style = MaterialTheme.typography.bodyLarge,
        )
        if (mode == Mode.LOCAL) {
            LocalStart()
            TextButton(onClick = { mode = Mode.LOGIN; error = null }, Modifier.fillMaxWidth()) { Text(tr("Zurück zur Anmeldung")) }
            return@Column
        }
        if (inviting) OutlinedTextField(
            invite,
            { invite = it; InviteLink.parse(it)?.server?.let { url -> server = url } },
            Modifier.fillMaxWidth(), label = { Text(tr("Einladungslink oder Code")) }, singleLine = true,
            isError = invite.isNotBlank() && parsed == null,
            supportingText = { Text(tr("Den Link aus der Einladung hier einfügen, die Server-Adresse wird dann übernommen.")) },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Next),
        )
        OutlinedTextField(
            server, { server = it }, Modifier.fillMaxWidth(), label = { Text(tr("Server-Adresse")) }, singleLine = true,
            trailingIcon = { HelpHint(Help.SERVER_ADDRESS) },
            supportingText = {
                Text(color = if (insecure) LocalExtraColors.current.warning else MaterialTheme.colorScheme.onSurfaceVariant, text = if (insecure) tr("Ohne HTTPS geht das Passwort unverschlüsselt durchs Netz. Nur im Heimnetz oder zum Testen verwenden.") else tr("z. B. https://mantado.example.de"))
            },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Next),
        )
        OutlinedTextField(username, { username = it; askCode = false; code = "" }, Modifier.fillMaxWidth(), label = { Text(tr("Benutzername")) }, singleLine = true,
            isError = inviting && username.isNotEmpty() && !USERNAME.matches(username.trim()),
            supportingText = if (inviting) { { Text(tr("2 bis 32 Zeichen: Buchstaben, Ziffern, . _ -")) } } else null,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next))
        if (inviting) OutlinedTextField(displayName, { displayName = it.take(60) }, Modifier.fillMaxWidth(), label = { Text(tr("Anzeigename")) }, singleLine = true,
            supportingText = { Text(tr("So sehen dich die anderen, z. B. Mama")) },
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next))
        OutlinedTextField(password, { password = it }, Modifier.fillMaxWidth(), label = { Text(if (inviting) tr("Neues Passwort") else tr("Passwort")) }, singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            supportingText = if (inviting) { { Text(tr("Mindestens {n} Zeichen", "n" to MIN_PASSWORD)) } } else null,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done))
        if (!inviting && askCode) OutlinedTextField(code, { code = it.take(40) }, Modifier.fillMaxWidth(), label = { Text(tr("Code aus der Authenticator-App")) }, singleLine = true,
            supportingText = { Text(tr("Ohne Handy geht auch einer deiner Wiederherstellungscodes.")) },
            keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Done))
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        Button(
            onClick = { submit(true) },
            enabled = !busy && server.length > 8 && if (inviting) {
                parsed != null && USERNAME.matches(username.trim()) && displayName.isNotBlank() && password.length >= MIN_PASSWORD
            } else {
                username.isNotBlank() && password.isNotEmpty() && (!askCode || code.trim().length >= 6)
            },
            modifier = Modifier.fillMaxWidth(),
        ) {
            if (busy) CircularProgressIndicator(Modifier.padding(2.dp), strokeWidth = 2.dp)
            else Text(when { inviting -> tr("Konto anlegen"); connect -> tr("Anmelden und übertragen"); else -> tr("Anmelden") })
        }
        TextButton(onClick = { mode = if (inviting) Mode.LOGIN else Mode.INVITE; error = null }, Modifier.fillMaxWidth()) {
            Text(if (inviting) tr("Zurück zur Anmeldung") else tr("Ich habe eine Einladung"))
        }
        if (!connect && !inviting) TextButton(onClick = { mode = Mode.LOCAL; error = null }, Modifier.fillMaxWidth()) { Text(tr("Ohne Server nutzen")) }
    }
}

/** Local account (D-113): a name is all it needs; or a backup brings everything back. */
@Composable
private fun LocalStart() {
    val app = LocalContext.current.app
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    OutlinedTextField(
        name, { name = it.take(60) }, Modifier.fillMaxWidth(), label = { Text(tr("Dein Name")) }, singleLine = true,
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
    )
    Button(
        onClick = { busy = true; scope.launch { app.startLocal(name) } },
        enabled = !busy && name.isNotBlank(),
        modifier = Modifier.fillMaxWidth(),
    ) { Text(tr("Loslegen")) }
    RestoreButton()
}
