package com.example

import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.Locale

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class TtsVoiceHelperTest {

    @Test
    fun isMaleVoiceDescriptorMatchesMaleAndRejectsFemale() {
        assertTrue(TtsVoiceHelper.isMaleVoiceDescriptor("id-id-x-ide-local"))
        assertTrue(TtsVoiceHelper.isMaleVoiceDescriptor("id-id-x-dfz-local"))
        assertTrue(TtsVoiceHelper.isMaleVoiceDescriptor("ind-male-voice"))
        assertFalse(TtsVoiceHelper.isMaleVoiceDescriptor("id-id-x-idd-local"))
        assertFalse(TtsVoiceHelper.isMaleVoiceDescriptor("id-id-x-idc-local"))
        assertFalse(TtsVoiceHelper.isMaleVoiceDescriptor("ind-female-voice"))
    }

    @Test
    fun selectMaleIndonesianVoicePrefersInstalledLocalMaleVoice() {
        val localeId = Locale.Builder().setLanguage("id").setRegion("ID").build()
        val femaleVoice = Voice("id-id-x-idd-local", localeId, Voice.QUALITY_HIGH, Voice.LATENCY_NORMAL, false, emptySet())
        val maleVoice = Voice("id-id-x-ide-local", localeId, Voice.QUALITY_HIGH, Voice.LATENCY_NORMAL, false, emptySet())

        val selection = TtsVoiceHelper.selectMaleIndonesianVoice(listOf(femaleVoice, maleVoice))
        assertEquals(maleVoice, selection.voice)
        assertEquals(TtsVoiceHelper.NATIVE_MALE_PITCH, selection.pitch, 0.001f)
        assertEquals(TtsVoiceHelper.MALE_SPEECH_RATE, selection.speechRate, 0.001f)
    }

    @Test
    fun selectMaleIndonesianVoiceIgnoresNotInstalledAndNetworkVoicesAndShiftsPitchOnFallback() {
        val localeId = Locale.Builder().setLanguage("id").setRegion("ID").build()
        val notInstalledMale = Voice(
            "id-id-x-ide-local",
            localeId,
            Voice.QUALITY_HIGH,
            Voice.LATENCY_NORMAL,
            false,
            setOf(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)
        )
        val networkMale = Voice("id-id-x-dfz-network", localeId, Voice.QUALITY_HIGH, Voice.LATENCY_NORMAL, true, emptySet())
        val localFemale = Voice("id-id-x-idd-local", localeId, Voice.QUALITY_HIGH, Voice.LATENCY_NORMAL, false, emptySet())

        val selection = TtsVoiceHelper.selectMaleIndonesianVoice(listOf(notInstalledMale, networkMale, localFemale))
        assertEquals(localFemale, selection.voice)
        assertEquals(TtsVoiceHelper.SHIFTED_MALE_PITCH, selection.pitch, 0.001f)

        val emptySelection = TtsVoiceHelper.selectMaleIndonesianVoice(emptyList())
        assertNull(emptySelection.voice)
        assertEquals(TtsVoiceHelper.SHIFTED_MALE_PITCH, emptySelection.pitch, 0.001f)
    }
}
