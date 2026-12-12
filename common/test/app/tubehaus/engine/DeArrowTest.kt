package app.tubehaus.engine

import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DeArrowTest {
    private val sample = """{"titles":[{"title":"The >iPhone","votes":0,"original":false}],
        "thumbnails":[{"timestamp":0,"locked":true,"votes":-1,"original":false}]}"""

    @Test fun lookupUsesHashAndRetriesTransientFailure() = runBlocking {
        var calls = 0
        val b = DeArrow.lookup("dQw4w9WgXcQ") { prefix ->
            assertEquals("5f6b", prefix)
            if (++calls == 1) error("offline")
            """{"dQw4w9WgXcQ":$sample}"""
        }
        assertEquals(DeArrow.Brand("The iPhone", 0.0), b)
        assertEquals(2, calls)
        assertEquals(b, DeArrow.lookup("dQw4w9WgXcQ") { error("cached") })
    }

    @Test fun cancelledCardDoesNotLoseAnotherCardsResult() = runBlocking {
        val id = "testVideo01"
        val owner = async(start = CoroutineStart.UNDISPATCHED) { DeArrow.lookup(id) { awaitCancellation() } }
        val visible = async(start = CoroutineStart.UNDISPATCHED) { DeArrow.lookup(id) { """{"$id":$sample}""" } }
        owner.cancelAndJoin()
        assertEquals(DeArrow.Brand("The iPhone", 0.0), visible.await())
    }

    @Test fun keepsOriginalWhenSelectedOrMissing() {
        assertNull(DeArrow.pick(parse("""{"titles":[{"original":true,"votes":1},{"title":"other","votes":0}],
            "thumbnails":[{"timestamp":1,"votes":-1}]}""")))
        assertNull(DeArrow.pick(null))
    }
}
