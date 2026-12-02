package com.example

import android.content.Context
import android.graphics.Color
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class LogoWatermarkHelperTest {

    @Test
    fun logoWatermarkStripsOuterBlackBackgroundWhilePreservingEmblem() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val bitmap = LogoWatermarkHelper.createTransparentWatermarkBitmap(context)
        assertNotNull(bitmap)

        val bmp = bitmap!!
        assertTrue(bmp.width > 20 && bmp.height > 20)

        // Outer corners should be completely transparent
        assertEquals(0, Color.alpha(bmp.getPixel(0, 0)))
        assertEquals(0, Color.alpha(bmp.getPixel(bmp.width - 1, 0)))
        assertEquals(0, Color.alpha(bmp.getPixel(0, bmp.height - 1)))
        assertEquals(0, Color.alpha(bmp.getPixel(bmp.width - 1, bmp.height - 1)))

        // Center area inside the pentagon emblem should remain opaque
        var opaqueCenterPixels = 0
        val centerX = bmp.width / 2
        val centerY = bmp.height / 2
        for (dy in -5..5) {
            for (dx in -5..5) {
                if (Color.alpha(bmp.getPixel(centerX + dx, centerY + dy)) > 200) {
                    opaqueCenterPixels++
                }
            }
        }
        assertTrue("Expected opaque emblem pixels in center", opaqueCenterPixels > 0)
    }
}
