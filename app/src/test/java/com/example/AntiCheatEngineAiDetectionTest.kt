package com.example

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AntiCheatEngineAiDetectionTest {

    @Test
    fun detectsKnownAndUnknownAiApplications() {
        val aiApps = listOf(
            "com.openai.chatgpt" to "ChatGPT",
            "com.deepseek.chat" to "DeepSeek",
            "ai.x.grok" to "Grok",
            "com.google.android.apps.bard" to "Gemini",
            "com.microsoft.copilot" to "Microsoft Copilot",
            "com.microsoft.bing" to "Bing: Chat with AI & GPT-4",
            "ai.perplexity.app.android" to "Perplexity",
            "com.anthropic.claude" to "Claude",
            "com.ciciai.app" to "Cici",
            "com.larus.wolf" to "Cici",
            "com.luzia.app" to "Luzia",
            "im.monica.app" to "Monica",
            "com.quora.poe" to "Poe",
            "com.aliyun.tongyi" to "Qwen",
            "com.moonshot.kimichat" to "Kimi",
            "com.education.gauthmath" to "Gauth: AI Study Companion",
            "com.questionai.app" to "Question.AI",
            "com.microblink.photomath" to "Photomath",
            "co.brainly" to "Brainly",
            "com.vendor.unknown.wrapper" to "Tanya AI Gratis",
            "com.random.helper" to "SmartAI Tutor",
            "org.custom.llm.client" to "Local Assistant",
            "com.study.homeworksolver" to "AI Homework Solver"
        )

        for ((pkg, label) in aiApps) {
            assertTrue("Expected AI app to be detected: $pkg ($label)", AntiCheatEngine.isAiApplication(pkg, label))
        }
    }

    @Test
    fun doesNotFlagNormalNonAiApplications() {
        val safeApps = listOf(
            "com.whatsapp" to "WhatsApp",
            "com.google.android.gm" to "Gmail",
            "com.android.chrome" to "Chrome",
            "com.example" to "Exambro MTs Bunyu",
            "id.sch.mts.nilai" to "Nilai Siswa",
            "com.canva.editor" to "Desain Grafis",
            "com.sec.android.app.camera" to "Camera",
            "com.google.android.inputmethod.latin" to "Gboard",
            "com.quran.labs.androidquran" to "Al-Quran",
            "com.tokopedia.tkpd" to "Tokopedia",
            "com.sains.pembelajaran" to "Buku Sains",
            "com.walkie.talkie.offline" to "Walkie Talkie",
            "com.keyboard.theme" to "Simple Keyboard"
        )

        for ((pkg, label) in safeApps) {
            assertFalse("Did not expect safe app to be flagged: $pkg ($label)", AntiCheatEngine.isAiApplication(pkg, label))
        }
    }
}
