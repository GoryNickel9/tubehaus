package app.tubehaus.android

import org.junit.Assert.*
import org.junit.Test

class FrameRangesTest {
    @Test fun readsAtOffsetsReusesChunkAndStopsAtEnd() {
        var calls = 0
        val source = FrameRanges(10) { start, end ->
            calls++
            (start..end).map { it.toByte() }.toByteArray()
        }
        val out = ByteArray(5)
        assertEquals(2, source.readAt(5, out, 1, 2))
        assertEquals(2, source.readAt(8, out, 2, 3))
        assertArrayEquals(byteArrayOf(0, 5, 8, 9, 0), out)
        assertEquals(1, calls)
        assertEquals(-1, source.readAt(10, out, 0, 5))
        assertEquals(5, source.readAt(0, out, 0, 5))
        assertEquals(2, calls)
    }

    @Test fun refusesShortReadsAndExcessiveSeeks() {
        val buf = ByteArray(1)
        var calls = 0
        val short = FrameRanges(10) { _, _ -> calls++; buf }
        repeat(3) { assertEquals(-1, short.readAt(0, buf, 0, 1)) }
        assertEquals(1, calls)
        val source = FrameRanges(32L shl 20) { start, end ->
            assertEquals(512L * 1024, end - start + 1)
            ByteArray(512 * 1024)
        }
        repeat(16) { assertEquals(1, source.readAt(it.toLong() shl 20, buf, 0, 1)) }
        assertEquals(-1, source.readAt(16L shl 20, buf, 0, 1))
    }
}
