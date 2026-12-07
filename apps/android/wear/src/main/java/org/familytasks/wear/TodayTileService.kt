package org.familytasks.wear

// Tile "Mantado heute" (concept: "Kachel mit den heutigen Aufgaben", D-084): the next open tasks
// of today, how many more there are, and a button that starts dictation right away.

import android.content.Context
import androidx.concurrent.futures.CallbackToFutureAdapter
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.DeviceParametersBuilders.DeviceParameters
import androidx.wear.protolayout.DimensionBuilders.expand
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.ModifiersBuilders.Clickable
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders
import androidx.wear.protolayout.layout.column
import androidx.wear.protolayout.material3.ColorScheme
import androidx.wear.protolayout.material3.MaterialScope
import androidx.wear.protolayout.material3.button
import androidx.wear.protolayout.material3.materialScope
import androidx.wear.protolayout.material3.primaryLayout
import androidx.wear.protolayout.material3.text
import androidx.wear.protolayout.material3.textEdgeButton
import androidx.wear.protolayout.modifiers.clickable
import androidx.wear.protolayout.types.LayoutColor
import androidx.wear.protolayout.types.layoutString
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.ListenableFuture
import java.time.LocalDate
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.familytasks.wearlink.tr

private const val RESOURCES_VERSION = "1"
/** Tasks listed on the tile; more do not fit on a round screen next to title and button. */
const val TILE_TASKS = 2
private const val STALE_MS = 15 * 60 * 1000L

/** The Mantado accent blue (MainActivity.WatchTheme) instead of the library's default purple. */
private val TileColors = ColorScheme(
    primary = LayoutColor(0xFFA9CDE3.toInt()),
    onPrimary = LayoutColor(0xFF13202C.toInt()),
    primaryContainer = LayoutColor(0xFF22384D.toInt()),
    onPrimaryContainer = LayoutColor(0xFFC6DEEC.toInt()),
)

/** What the tile shows, separate from the layout so it can be tested. */
data class TileContent(val tasks: List<Pair<String, String?>>, val more: Int, val message: String?)

fun tileContent(state: WatchState, today: String): TileContent {
    val s = state.shown
    if (s == null || !s.loggedIn) return TileContent(emptyList(), 0, statusLine(state) ?: tr("Öffne Mantado auf dem Handy."))
    val open = s.tasks.filter { !it.done }
    if (open.isEmpty()) {
        val message = if (s.today != today) tr("Noch keine Liste für heute. Handy in der Nähe?") else tr("Für heute ist nichts offen.")
        return TileContent(emptyList(), 0, message)
    }
    return TileContent(open.take(TILE_TASKS).map { it.title to watchMeta(it, s.today) }, (open.size - TILE_TASKS).coerceAtLeast(0), null)
}

fun todayTileLayout(context: Context, device: DeviceParameters, content: TileContent): LayoutElement {
    fun launch(capture: Boolean): ActionBuilders.LaunchAction {
        val activity = ActionBuilders.AndroidActivity.Builder()
            .setPackageName(context.packageName)
            .setClassName(MainActivity::class.java.name)
        if (capture) activity.addKeyToExtraMapping(MainActivity.EXTRA_CAPTURE, ActionBuilders.AndroidBooleanExtra.Builder().setValue(true).build())
        return ActionBuilders.LaunchAction.Builder().setAndroidActivity(activity.build()).build()
    }
    val open: Clickable = clickable(launch(capture = false), "open")
    return materialScope(context, device, allowDynamicTheme = false, defaultColorScheme = TileColors) {
        primaryLayout(
            titleSlot = { text(tr("Heute").layoutString) },
            mainSlot = { main(content, open) },
            bottomSlot = {
                textEdgeButton(onClick = clickable(launch(capture = true), "capture"), labelContent = { text(tr("Diktat").layoutString) })
            },
        )
    }
}

private fun MaterialScope.main(content: TileContent, open: Clickable): LayoutElement {
    if (content.message != null) return text(content.message.layoutString, maxLines = 3)
    val rows = content.tasks.map { (title, meta) ->
        button(
            onClick = open,
            labelContent = { text(title.layoutString, maxLines = 1) },
            secondaryLabelContent = meta?.let { { text(it.layoutString, maxLines = 1) } },
            width = expand(),
        )
    }
    val more = if (content.more > 0) listOf(text(tr("+{n} weitere", "n" to content.more).layoutString)) else emptyList()
    return column(*(rows + more).toTypedArray(), width = expand())
}

class TodayTileService : TileService() {
    override fun onTileRequest(request: RequestBuilders.TileRequest): ListenableFuture<TileBuilders.Tile> {
        val store = WatchStore.get(this)
        val state = store.state.value
        val today = LocalDate.now().toString()
        // An old list: ask the phone; its answer refreshes the tile again.
        if (state.snapshot?.today != today || System.currentTimeMillis() - state.receivedAt > STALE_MS) {
            WatchReminders.scope.launch { withTimeoutOrNull(10_000) { PhoneLink.sync(this@TodayTileService) } }
        }
        val layout = todayTileLayout(this, request.deviceConfiguration, tileContent(state, today))
        val tile = TileBuilders.Tile.Builder()
            .setResourcesVersion(RESOURCES_VERSION)
            .setFreshnessIntervalMillis(STALE_MS)
            .setTileTimeline(TimelineBuilders.Timeline.fromLayoutElement(layout))
            .build()
        return done(tile)
    }

    override fun onTileResourcesRequest(request: RequestBuilders.ResourcesRequest): ListenableFuture<ResourceBuilders.Resources> =
        done(ResourceBuilders.Resources.Builder().setVersion(RESOURCES_VERSION).build())

    private fun <T> done(value: T): ListenableFuture<T> = CallbackToFutureAdapter.getFuture { it.set(value); "tile" }
}
