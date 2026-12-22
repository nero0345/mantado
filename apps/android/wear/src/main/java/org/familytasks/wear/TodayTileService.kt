package org.familytasks.wear

// Tile "Mantado heute" (concept: "Kachel mit den heutigen Aufgaben", D-084, redesigned in D-145):
// a ring along the edge fills with what is done today, the next open tasks sit on dark cards with
// the topic colour, overdue in red, and the round microphone starts dictation right away. When
// everything is done, the manta rests there instead.

import android.content.Context
import androidx.concurrent.futures.CallbackToFutureAdapter
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ColorBuilders.argb
import androidx.wear.protolayout.DeviceParametersBuilders.DeviceParameters
import androidx.wear.protolayout.DimensionBuilders.dp
import androidx.wear.protolayout.DimensionBuilders.expand
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.ModifiersBuilders
import androidx.wear.protolayout.ModifiersBuilders.Clickable
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders
import androidx.wear.protolayout.layout.column
import androidx.wear.protolayout.material3.ButtonColors
import androidx.wear.protolayout.material3.ColorScheme
import androidx.wear.protolayout.material3.MaterialScope
import androidx.wear.protolayout.material3.ProgressIndicatorColors
import androidx.wear.protolayout.material3.Typography
import androidx.wear.protolayout.material3.button
import androidx.wear.protolayout.material3.circularProgressIndicator
import androidx.wear.protolayout.material3.icon
import androidx.wear.protolayout.material3.iconEdgeButton
import androidx.wear.protolayout.material3.materialScope
import androidx.wear.protolayout.material3.primaryLayout
import androidx.wear.protolayout.material3.text
import androidx.wear.protolayout.modifiers.clickable
import androidx.wear.protolayout.modifiers.contentDescription
import androidx.wear.protolayout.types.LayoutColor
import androidx.wear.protolayout.types.layoutString
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.ListenableFuture
import java.time.LocalDate
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.familytasks.wearlink.progress
import org.familytasks.wearlink.Colors
import org.familytasks.wearlink.tr

private const val RESOURCES_VERSION = "2"
private const val RES_MIC = "mic"
private const val RES_MANTA = "manta"
/** Tasks listed on the tile; more do not fit on a round screen next to title and button. */
const val TILE_TASKS = 2
private const val STALE_MS = 15 * 60 * 1000L

/** The colours of the watch app (MainActivity.WatchTheme) instead of the library's purple. */
private val TileColors = ColorScheme(
    primary = LayoutColor(0xFFA9CDE3.toInt()),
    onPrimary = LayoutColor(0xFF13202C.toInt()),
    primaryContainer = LayoutColor(0xFF22384D.toInt()),
    onPrimaryContainer = LayoutColor(0xFFC6DEEC.toInt()),
    surfaceContainer = LayoutColor(0xFF1A2632.toInt()),
    onSurface = LayoutColor(0xFFE6EEF4.toInt()),
    onSurfaceVariant = LayoutColor(0xFF9DB0BF.toInt()),
    outlineVariant = LayoutColor(0xFF2E4254.toInt()),
    error = LayoutColor(0xFFFF8A80.toInt()),
)

data class TileTask(val title: String, val meta: String?, val overdue: Boolean = false, val color: String? = null)

/** What the tile shows, separate from the layout so it can be tested. */
data class TileContent(
    val tasks: List<TileTask>,
    val more: Int,
    /** Instead of tasks: no list, not signed in, no phone. */
    val message: String?,
    val done: Int = 0,
    val total: Int = 0,
) {
    /** Today's list is there and nothing is open: the manta's moment. */
    val restful: Boolean get() = message == null && tasks.isEmpty()
}

fun tileContent(state: WatchState, today: String): TileContent {
    val s = state.shown
    if (s == null || !s.loggedIn) return TileContent(emptyList(), 0, statusLine(state) ?: tr("Öffne Mantado auf dem Handy."))
    val open = s.tasks.filter { !it.done }
    if (open.isEmpty() && s.today != today) return TileContent(emptyList(), 0, tr("Noch keine Liste für heute. Handy in der Nähe?"))
    val tasks = open.take(TILE_TASKS).map { TileTask(it.title, watchMeta(it, s.today), isOverdue(it, s.today), it.topicColor?.let(Colors::darkVariant)) }
    val progress = s.progress()
    return TileContent(tasks, (open.size - TILE_TASKS).coerceAtLeast(0), null, done = progress.done, total = progress.total)
}

/** "#RRGGBB" as ARGB, or null. */
fun tileColor(hex: String?): Int? =
    hex?.removePrefix("#")?.takeIf { it.length == 6 }?.toLongOrNull(16)?.let { (0xFF000000 or it).toInt() }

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
        val layout = primaryLayout(
            titleSlot = { text(tr("Heute").layoutString) },
            mainSlot = { main(content, open) },
            bottomSlot = {
                iconEdgeButton(
                    onClick = clickable(launch(capture = true), "capture"),
                    modifier = androidx.wear.protolayout.modifiers.LayoutModifier.contentDescription(tr("Neue Aufgabe diktieren")),
                ) { icon(RES_MIC) }
            },
        )
        if (content.total == 0) return@materialScope layout
        // The ring along the edge, open at the bottom where the button sits; drawn last, the layout
        // has a background of its own.
        val ring = circularProgressIndicator(
            // Exactly 1 draws as an empty ring with a dot; just below it is full.
            staticProgress = (content.done.toFloat() / content.total).coerceAtMost(0.999f),
            startAngleDegrees = -140f,
            endAngleDegrees = 140f,
            strokeWidth = 4f,
            colors = ProgressIndicatorColors(colorScheme.primary, colorScheme.outlineVariant),
            // expand() leaves it at its small default size, so the screen size it is.
            size = dp(device.screenWidthDp.toFloat()),
        )
        LayoutElementBuilders.Box.Builder().setWidth(expand()).setHeight(expand()).addContent(layout).addContent(ring).build()
    }
}

private fun MaterialScope.main(content: TileContent, open: Clickable): LayoutElement {
    if (content.message != null) return text(content.message.layoutString, maxLines = 3, typography = Typography.BODY_MEDIUM, color = colorScheme.onSurface)
    if (content.restful) {
        val manta = LayoutElementBuilders.Image.Builder().setResourceId(RES_MANTA).setWidth(dp(64f)).setHeight(dp(64f)).build()
        val title = if (content.done > 0) tr("Alles geschafft") else tr("Für heute ist nichts offen.")
        val rows = mutableListOf<LayoutElement>(manta, text(title.layoutString, typography = Typography.TITLE_MEDIUM, maxLines = 2, color = colorScheme.onSurface))
        if (content.done > 0) rows += text(tr("Zeit zum Ausruhen.").layoutString, typography = Typography.BODY_SMALL, color = colorScheme.onSurfaceVariant)
        return column(*rows.toTypedArray())
    }
    val cards = content.tasks.map { task ->
        button(
            onClick = open,
            labelContent = { text(task.title.layoutString, maxLines = 1) },
            secondaryLabelContent = task.meta?.let { meta ->
                { text(meta.layoutString, maxLines = 1, color = if (task.overdue) colorScheme.error else colorScheme.onSurfaceVariant) }
            },
            iconContent = { dot(tileColor(task.color) ?: colorScheme.primary.staticArgb) },
            width = expand(),
            colors = ButtonColors(
                containerColor = colorScheme.surfaceContainer,
                iconColor = colorScheme.primary,
                labelColor = colorScheme.onSurface,
                secondaryLabelColor = colorScheme.onSurfaceVariant,
            ),
        )
    }
    val more = if (content.more > 0) {
        listOf(text(tr("+{n} weitere", "n" to content.more).layoutString, typography = Typography.LABEL_SMALL, color = colorScheme.onSurfaceVariant))
    } else emptyList()
    // A small gap between the cards, so they do not stick together.
    val gap = LayoutElementBuilders.Spacer.Builder().setHeight(dp(4f)).build()
    val spaced = cards.flatMapIndexed { i, card -> if (i == 0) listOf(card) else listOf(gap, card) }
    return column(*(spaced + more).toTypedArray(), width = expand())
}

/** The topic's colour as a small dot in front of the title. */
private fun dot(color: Int): LayoutElement = LayoutElementBuilders.Box.Builder()
    .setWidth(dp(10f)).setHeight(dp(10f))
    .setModifiers(
        ModifiersBuilders.Modifiers.Builder().setBackground(
            ModifiersBuilders.Background.Builder().setColor(argb(color))
                .setCorner(ModifiersBuilders.Corner.Builder().setRadius(dp(5f)).build()).build(),
        ).build(),
    ).build()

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
        done(
            ResourceBuilders.Resources.Builder().setVersion(RESOURCES_VERSION)
                .addIdToImageMapping(RES_MIC, image(R.drawable.ic_mic))
                .addIdToImageMapping(RES_MANTA, image(R.drawable.ic_launcher_foreground))
                .build(),
        )

    private fun image(id: Int) = ResourceBuilders.ImageResource.Builder()
        .setAndroidResourceByResId(ResourceBuilders.AndroidImageResourceByResId.Builder().setResourceId(id).build())
        .build()

    private fun <T> done(value: T): ListenableFuture<T> = CallbackToFutureAdapter.getFuture { it.set(value); "tile" }
}
