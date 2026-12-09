package org.familytasks.wearlink

// Project and label colours on dark schemes (D-171), as darkVariant in packages/shared/src/colors.ts:
// mixed with white in 5 % steps until the relative luminance reaches MIN_LUMINANCE. Here for the
// phone app and the watch, whose screen is always dark.

import kotlin.math.pow

object Colors {
    const val MIN_LUMINANCE = 0.2

    private fun parse(hex: String): IntArray? {
        val m = Regex("^#?([0-9a-fA-F]{6})$").find(hex.trim()) ?: return null
        val n = m.groupValues[1].toInt(16)
        return intArrayOf((n shr 16) and 255, (n shr 8) and 255, n and 255)
    }

    private fun channel(c: Int): Double {
        val s = c / 255.0
        return if (s <= 0.04045) s / 12.92 else ((s + 0.055) / 1.055).pow(2.4)
    }

    fun relativeLuminance(hex: String): Double {
        val rgb = parse(hex) ?: return 0.0
        return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2])
    }

    fun darkVariant(hex: String): String {
        val rgb = parse(hex) ?: return hex
        for (step in 0..20) {
            val out = "#" + rgb.joinToString("") { c ->
                // Math.round in JavaScript rounds .5 up, like floor(x + 0.5).
                kotlin.math.floor(c + (255 - c) * step / 20.0 + 0.5).toInt().toString(16).padStart(2, '0')
            }.uppercase()
            if (relativeLuminance(out) >= MIN_LUMINANCE) return if (step == 0) hex else out
        }
        return "#FFFFFF"
    }
}
