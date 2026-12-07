package org.familytasks.app.core

// Hybrid Logical Clock, same format and rules as packages/shared/src/hlc.ts:
// <wall ms, 15 digits>-<counter, 4 chars base36>-<node id>. Strings compare in causal order.

private const val WALL_DIGITS = 15
private const val COUNTER_CHARS = 4
private const val MAX_COUNTER = 36 * 36 * 36 * 36 - 1
private val HLC_PATTERN = Regex("^\\d{15}-[0-9a-z]{4}-[0-9a-z]{1,32}$")

data class HlcParts(val wall: Long, val counter: Int, val node: String)

fun formatHlc(p: HlcParts): String =
    "${p.wall.toString().padStart(WALL_DIGITS, '0')}-${p.counter.toString(36).padStart(COUNTER_CHARS, '0')}-${p.node}"

fun isValidHlc(value: String?): Boolean = value != null && HLC_PATTERN.matches(value)

fun parseHlc(value: String): HlcParts {
    require(isValidHlc(value)) { "Invalid HLC: $value" }
    val (wall, counter, node) = value.split('-')
    return HlcParts(wall.toLong(), counter.toInt(36), node)
}

/** Node ids must match [0-9a-z]{1,32}; strips everything else from e.g. a UUID. */
fun toNodeId(raw: String): String {
    val cleaned = raw.lowercase().filter { it in '0'..'9' || it in 'a'..'z' }.take(16)
    require(cleaned.isNotEmpty()) { "Empty HLC node id" }
    return cleaned
}

class HybridLogicalClock(node: String, private val physicalNow: () -> Long = System::currentTimeMillis, last: String? = null) {
    val node: String = toNodeId(node)
    private var wall = 0L
    private var counter = 0

    init {
        if (last != null && isValidHlc(last)) {
            val p = parseHlc(last)
            wall = p.wall
            counter = p.counter
        }
    }

    /** Timestamp for a local event. */
    @Synchronized
    fun now(): String {
        val pt = physicalNow()
        if (pt > wall) {
            wall = pt
            counter = 0
        } else {
            bump()
        }
        return current()
    }

    /** Merge a timestamp received from another node. */
    @Synchronized
    fun receive(remote: String) {
        if (!isValidHlc(remote)) return
        val r = parseHlc(remote)
        val pt = physicalNow()
        when {
            pt > wall && pt > r.wall -> {
                wall = pt
                counter = 0
            }
            r.wall > wall -> {
                wall = r.wall
                counter = r.counter
                bump()
            }
            r.wall == wall -> {
                counter = maxOf(counter, r.counter)
                bump()
            }
            else -> bump()
        }
    }

    @Synchronized
    fun current(): String = formatHlc(HlcParts(wall, counter, node))

    private fun bump() {
        if (counter >= MAX_COUNTER) {
            wall += 1
            counter = 0
        } else {
            counter += 1
        }
    }
}
