package org.familytasks.app.core

// Fractional indexing (port of the npm package fractional-indexing 4, base 62), as used by
// packages/shared/src/sort.ts. Moving an item changes only that item's key.

private const val DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
private val INT_DIGITS = DIGITS.substring(10)
private const val ZERO = '0'

private fun digit(c: Char): Int = DIGITS.indexOf(c)
private fun intDigit(c: Char): Int = INT_DIGITS.indexOf(c)

private fun midpoint(a: String, b: String?): String {
    if (b != null && a >= b) throw IllegalArgumentException("$a >= $b")
    if (a.lastOrNull() == ZERO || (b != null && b.lastOrNull() == ZERO)) throw IllegalArgumentException("trailing zero")
    if (b != null) {
        var n = 0
        while ((a.getOrNull(n) ?: ZERO) == b[n]) n++
        if (n > 0) return b.substring(0, n) + midpoint(a.substring(n), b.substring(n))
    }
    val digitA = if (a.isNotEmpty()) digit(a[0]) else 0
    val digitB = if (b != null) digit(b[0]) else DIGITS.length
    return if (digitB - digitA > 1) {
        DIGITS[Math.floor(0.5 * (digitA + digitB) + 0.5).toInt()].toString()
    } else if (b != null && b.length > 1) {
        b.substring(0, 1)
    } else {
        DIGITS[digitA] + midpoint(if (a.isEmpty()) "" else a.substring(1), null)
    }
}

private fun integerLength(head: Char): Int {
    val i = intDigit(head)
    if (i < 0) throw IllegalArgumentException("invalid order key head: $head")
    val half = INT_DIGITS.length / 2
    return if (i < half) half - i + 1 else i - half + 2
}

private fun validateInteger(int: String) {
    if (int.length != integerLength(int[0])) throw IllegalArgumentException("invalid integer part of order key: $int")
}

private fun integerPart(key: String): String {
    val len = integerLength(key[0])
    if (len > key.length) throw IllegalArgumentException("invalid order key: $key")
    return key.substring(0, len)
}

private val SMALLEST_INTEGER = INT_DIGITS[0] + ZERO.toString().repeat(INT_DIGITS.length / 2)

private fun validateOrderKey(key: String) {
    if (key.isEmpty() || key == SMALLEST_INTEGER) throw IllegalArgumentException("invalid order key: $key")
    val i = integerPart(key)
    val f = key.substring(i.length)
    if (f.lastOrNull() == ZERO) throw IllegalArgumentException("invalid order key: $key")
}

private fun incrementInteger(x: String): String? {
    validateInteger(x)
    val head = x[0]
    var trailing = ""
    for (i in x.length - 1 downTo 1) {
        val d = digit(x[i]) + 1
        if (d == DIGITS.length) trailing = ZERO + trailing
        else return head + x.substring(1, i) + DIGITS[d] + trailing
    }
    val headIndex = intDigit(head)
    if (headIndex == INT_DIGITS.length - 1) return null
    val h = INT_DIGITS[headIndex + 1]
    val delta = integerLength(h) - integerLength(head)
    return h + when {
        delta > 0 -> trailing + ZERO
        delta < 0 -> trailing.substring(1)
        else -> trailing
    }
}

private fun decrementInteger(x: String): String? {
    validateInteger(x)
    val head = x[0]
    val last = DIGITS.last()
    var trailing = ""
    for (i in x.length - 1 downTo 1) {
        val d = digit(x[i]) - 1
        if (d == -1) trailing = last + trailing
        else return head + x.substring(1, i) + DIGITS[d] + trailing
    }
    val headIndex = intDigit(head)
    if (headIndex == 0) return null
    val h = INT_DIGITS[headIndex - 1]
    val delta = integerLength(h) - integerLength(head)
    return h + when {
        delta > 0 -> trailing + last
        delta < 0 -> trailing.substring(1)
        else -> trailing
    }
}

fun generateKeyBetween(a0: String?, b0: String?): String {
    var a = a0
    var b = b0
    a?.let(::validateOrderKey)
    b?.let(::validateOrderKey)
    if (a != null && b != null && a > b) {
        val t = a
        a = b
        b = t
    }
    if (a == null) {
        if (b == null) return INT_DIGITS[INT_DIGITS.length / 2].toString() + ZERO
        val ib = integerPart(b)
        val fb = b.substring(ib.length)
        if (ib == SMALLEST_INTEGER) return ib + midpoint("", fb)
        if (ib < b) return ib
        return decrementInteger(ib) ?: throw IllegalArgumentException("cannot decrement any more")
    }
    if (b == null) {
        val ia = integerPart(a)
        val fa = a.substring(ia.length)
        return incrementInteger(ia) ?: (ia + midpoint(fa, null))
    }
    val ia = integerPart(a)
    val fa = a.substring(ia.length)
    val ib = integerPart(b)
    val fb = b.substring(ib.length)
    if (ia == ib) return ia + midpoint(fa, fb)
    val i = incrementInteger(ia) ?: throw IllegalArgumentException("cannot increment any more")
    if (i < b) return i
    return ia + midpoint(fa, null)
}

private fun safeKey(fn: () -> String): String =
    try {
        fn()
    } catch (_: IllegalArgumentException) {
        generateKeyBetween(null, null)
    } catch (_: IndexOutOfBoundsException) {
        generateKeyBetween(null, null)
    }

/** Key between two keys (null or empty = open end); same rules as sortKeyBetween in TypeScript. */
fun sortKeyBetween(before: String?, after: String?): String {
    val a = before?.ifEmpty { null }
    val b = after?.ifEmpty { null }
    if (a != null && b != null && a >= b) return safeKey { generateKeyBetween(a, null) }
    return safeKey { generateKeyBetween(a, b) }
}

/** Key placing an item after all given keys. */
fun sortKeyAfterAll(keys: Iterable<String>): String {
    var max: String? = null
    for (k in keys) if (k.isNotEmpty() && (max == null || k > max)) max = k
    return safeKey { generateKeyBetween(max, null) }
}
