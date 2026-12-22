package org.familytasks.app.ui

// Second factor at sign-in (D-193), as in the web client. The authenticator app usually runs on this
// very phone, so instead of a QR code there is a button that hands it the key.

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.familytasks.app.app
import org.familytasks.app.data.ApiException
import org.familytasks.app.data.TwoFactorStatus
import org.familytasks.wearlink.tr

internal fun Context.copySecret(text: String) {
    val clip = ClipData.newPlainText("Mantado", text)
    // Keeps the text out of the preview Android shows after copying.
    clip.description.extras = android.os.PersistableBundle().apply { putBoolean("android.content.extra.IS_SENSITIVE", true) }
    getSystemService(android.content.ClipboardManager::class.java).setPrimaryClip(clip)
}

@Composable
fun TwoFactorScreen() {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    var status by remember { mutableStateOf<TwoFactorStatus?>(null) }
    var failed by remember { mutableStateOf(false) }
    var password by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    // Kept while the user switches to the authenticator app and back.
    var secret by rememberSaveable { mutableStateOf<String?>(null) }
    var otpauth by rememberSaveable { mutableStateOf("") }
    var recovery by rememberSaveable { mutableStateOf<ArrayList<String>?>(null) }
    var busy by remember { mutableStateOf(false) }

    suspend fun load() {
        runCatching { app.api.twoFactor() }.onSuccess { status = it; failed = false }.onFailure { failed = true }
    }
    LaunchedEffect(Unit) { load() }

    fun toast(text: String) = Toast.makeText(context, text, Toast.LENGTH_SHORT).show()
    fun run(action: suspend () -> Unit) {
        busy = true
        scope.launch {
            runCatching { action() }.onFailure {
                toast(
                    when {
                        it is ApiException && it.status == 403 && it.message?.startsWith("code") == true -> tr("Der Code stimmt nicht.")
                        it is ApiException && it.status == 403 -> tr("Das Passwort stimmt nicht.")
                        else -> errorText(it)
                    },
                )
            }
            busy = false
        }
    }

    @Composable
    fun PasswordField() = OutlinedTextField(
        password, { password = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        label = { Text(tr("Zur Bestätigung dein Passwort")) }, singleLine = true, visualTransformation = PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
    )

    @Composable
    fun CodeField(label: String) = OutlinedTextField(
        code, { code = it.take(40) }, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
        label = { Text(label) }, singleLine = true, keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Ascii),
    )

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 48.dp)) {
        TopSpacer()
        val codes = recovery
        val key = secret
        val current = status
        CardGroup {
            when {
                codes != null -> {
                    Hint(tr("Die Anmeldung mit Code ist eingeschaltet. Bewahre diese Codes sicher auf, am besten ausgedruckt oder im Passwortmanager. Mit jedem kommst du einmal ohne dein Handy hinein. Sie werden nur jetzt angezeigt."))
                    SelectionContainer {
                        Text(codes.joinToString("\n"), Modifier.padding(horizontal = 16.dp, vertical = 8.dp), fontFamily = FontFamily.Monospace, style = MaterialTheme.typography.bodyLarge)
                    }
                    OutlinedButton(onClick = { context.copySecret(codes.joinToString("\n")); toast(tr("Codes kopiert")) }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Kopieren")) }
                    Button(onClick = { recovery = null }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Ich habe sie gesichert")) }
                }
                failed -> Hint(tr("Nur mit Verbindung zum Server sichtbar."))
                current == null -> Hint(tr("Lädt …"))
                current.enabled -> {
                    Hint(tr("Eingeschaltet. Bei jeder neuen Anmeldung fragt Mantado nach dem Code aus deiner Authenticator-App."))
                    Hint(tr("Unbenutzte Wiederherstellungscodes: {n}. Neue bekommst du, wenn du aus- und wieder einschaltest.", "n" to current.recoveryCodesLeft))
                    PasswordField()
                    CodeField(tr("Code aus der App oder Wiederherstellungscode"))
                    OutlinedButton(
                        onClick = {
                            run {
                                app.api.disableTwoFactor(password, code.trim())
                                password = ""
                                code = ""
                                toast(tr("Anmeldung mit Code ausgeschaltet"))
                                load()
                            }
                        },
                        Modifier.padding(horizontal = 16.dp), enabled = !busy && password.isNotEmpty() && code.trim().length >= 6,
                    ) { Text(tr("Ausschalten"), color = LocalExtraColors.current.danger) }
                }
                key != null -> {
                    Hint(tr("Übergib den Schlüssel an deine Authenticator-App und gib danach den sechsstelligen Code ein, den sie anzeigt."))
                    Button(
                        onClick = {
                            try {
                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(otpauth)))
                            } catch (_: ActivityNotFoundException) {
                                toast(tr("Keine Authenticator-App gefunden."))
                            }
                        },
                        Modifier.padding(horizontal = 16.dp),
                    ) { Text(tr("In Authenticator-App öffnen")) }
                    SelectionContainer { Text(key.chunked(4).joinToString(" "), Modifier.padding(horizontal = 16.dp, vertical = 8.dp), fontFamily = FontFamily.Monospace) }
                    OutlinedButton(onClick = { context.copySecret(key); toast(tr("Schlüssel kopiert")) }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Kopieren")) }
                    CodeField(tr("Code aus der App"))
                    Button(
                        onClick = {
                            run {
                                recovery = ArrayList(app.api.enableTwoFactor(code.trim()).recoveryCodes)
                                secret = null
                                code = ""
                                load()
                            }
                        },
                        Modifier.padding(horizontal = 16.dp), enabled = !busy && code.trim().length >= 6,
                    ) { Text(tr("Einschalten")) }
                    TextButton(onClick = { secret = null; code = "" }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Abbrechen")) }
                }
                else -> {
                    Hint(tr("Mit dem zweiten Faktor reicht das Passwort allein nicht mehr zum Anmelden. Zusätzlich brauchst du einen Code aus einer Authenticator-App auf deinem Handy, zum Beispiel Aegis, Google Authenticator oder einem Passwortmanager."))
                    Hint(tr("Geräte, die schon angemeldet sind, bleiben es."))
                    PasswordField()
                    Button(
                        onClick = {
                            run {
                                val setup = app.api.setupTwoFactor(password)
                                otpauth = setup.otpauthUrl
                                secret = setup.secret
                                password = ""
                            }
                        },
                        Modifier.padding(16.dp), enabled = !busy && password.isNotEmpty(),
                    ) { Text(tr("Einrichten")) }
                }
            }
        }
    }
}
