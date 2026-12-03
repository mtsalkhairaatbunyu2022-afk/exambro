package com.example

import android.speech.tts.TextToSpeech
import android.speech.tts.Voice

data class MaleVoiceSelection(
    val voice: Voice?,
    val pitch: Float,
    val speechRate: Float
)

object TtsVoiceHelper {
    const val NATIVE_MALE_PITCH = 0.94f
    const val SHIFTED_MALE_PITCH = 0.68f
    const val MALE_SPEECH_RATE = 0.98f

    fun isMaleVoiceDescriptor(name: String, features: Set<String>? = null): Boolean {
        val lower = name.lowercase()
        if (lower.contains("female") || lower.contains("wanita") || lower.contains("perempuan")) {
            return false
        }
        if (
            lower.contains("ide-local") ||
            lower.contains("dfz-local") ||
            lower.contains("-ide-") ||
            lower.contains("-dfz-") ||
            lower.contains("male") ||
            lower.contains("pria") ||
            lower.contains("laki")
        ) {
            return true
        }
        return features?.any { feat ->
            val f = feat.lowercase()
            !f.contains("female") && (f.contains("male") || f.contains("pria"))
        } == true
    }

    fun selectMaleIndonesianVoice(voices: Collection<Voice>?): MaleVoiceSelection {
        if (voices.isNullOrEmpty()) {
            return MaleVoiceSelection(
                voice = null,
                pitch = SHIFTED_MALE_PITCH,
                speechRate = MALE_SPEECH_RATE
            )
        }

        val localIdVoices = voices.filter { v ->
            (v.locale.language.equals("id", ignoreCase = true) ||
                v.locale.language.equals("in", ignoreCase = true)) &&
                !v.isNetworkConnectionRequired &&
                v.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) != true
        }

        val nativeMale = localIdVoices.firstOrNull { v ->
            isMaleVoiceDescriptor(v.name, v.features)
        }
        if (nativeMale != null) {
            return MaleVoiceSelection(
                voice = nativeMale,
                pitch = NATIVE_MALE_PITCH,
                speechRate = MALE_SPEECH_RATE
            )
        }

        val uniformFallback = localIdVoices.firstOrNull { v ->
            v.name.contains("idd-local", ignoreCase = true) ||
                v.name.contains("idc-local", ignoreCase = true)
        }
        return MaleVoiceSelection(
            voice = uniformFallback,
            pitch = SHIFTED_MALE_PITCH,
            speechRate = MALE_SPEECH_RATE
        )
    }
}
