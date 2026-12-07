package com.example

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ExitPasswordManagerTest {

    private lateinit var context: Context

    @Before
    fun setup() {
        context = ApplicationProvider.getApplicationContext()
        context.getSharedPreferences("exambro_security_prefs", Context.MODE_PRIVATE)
            .edit()
            .clear()
            .commit()
    }

    @Test
    fun defaultExitPasswordIsEnabledAndVerifiesDefaultPin() {
        assertTrue(ExitPasswordManager.isExitPasswordEnabled(context))
        assertTrue(ExitPasswordManager.verifyExitPassword(context, "123456"))
        assertTrue(ExitPasswordManager.verifyExitPassword(context, " 123456 "))
        assertFalse(ExitPasswordManager.verifyExitPassword(context, ""))
        assertFalse(ExitPasswordManager.verifyExitPassword(context, "654321"))
    }

    @Test
    fun updateExitPasswordValidatesCurrentAndNewPasswords() {
        assertEquals(
            ExitPasswordUpdateResult.WrongCurrentPassword,
            ExitPasswordManager.updateExitPassword(context, "wrong", "998877", "998877")
        )
        assertEquals(
            ExitPasswordUpdateResult.NewPasswordTooShort,
            ExitPasswordManager.updateExitPassword(context, "123456", "123", "123")
        )
        assertEquals(
            ExitPasswordUpdateResult.PasswordMismatch,
            ExitPasswordManager.updateExitPassword(context, "123456", "998877", "998800")
        )

        assertEquals(
            ExitPasswordUpdateResult.Success,
            ExitPasswordManager.updateExitPassword(context, "123456", "mts2026", "mts2026")
        )
        assertFalse(ExitPasswordManager.verifyExitPassword(context, "123456"))
        assertTrue(ExitPasswordManager.verifyExitPassword(context, "mts2026"))
    }

    @Test
    fun toggleExitPasswordEnabledRequiresValidPassword() {
        assertFalse(ExitPasswordManager.setExitPasswordEnabled(context, "wrong", false))
        assertTrue(ExitPasswordManager.isExitPasswordEnabled(context))

        assertTrue(ExitPasswordManager.setExitPasswordEnabled(context, "123456", false))
        assertFalse(ExitPasswordManager.isExitPasswordEnabled(context))
    }

    @Test
    fun verifyExamExitInputUsesCapturedGoogleFormPasswordWhenPresent() {
        assertTrue(ExitPasswordManager.verifyExamExitInput(context, "VII-1", "VII-1"))
        assertTrue(ExitPasswordManager.verifyExamExitInput(context, " VII-1 ", "VII-1"))
        assertFalse(ExitPasswordManager.verifyExamExitInput(context, "123456", "VII-1"))
        assertFalse(ExitPasswordManager.verifyExamExitInput(context, "vii-1", "VII-1"))
        assertFalse(ExitPasswordManager.verifyExamExitInput(context, "", "VII-1"))
    }

    @Test
    fun verifyExamExitInputFallsBackToProctorPasswordWhenFormHasNoPassword() {
        assertTrue(ExitPasswordManager.verifyExamExitInput(context, "123456", ""))
        assertTrue(ExitPasswordManager.verifyExamExitInput(context, "123456", null))
        assertFalse(ExitPasswordManager.verifyExamExitInput(context, "VII-1", ""))
    }

    @Test
    fun exitPasswordIsSkippedWhenNoFormDataHasBeenFilled() {
        assertFalse(ExitPasswordManager.shouldRequireExitPassword(context, hasFilledFormData = false, capturedFormPassword = ""))
        assertTrue(ExitPasswordManager.verifyExamExitInput(context, "", "", hasFilledFormData = false))

        assertTrue(ExitPasswordManager.shouldRequireExitPassword(context, hasFilledFormData = true, capturedFormPassword = ""))
        assertFalse(ExitPasswordManager.verifyExamExitInput(context, "", "", hasFilledFormData = true))
        assertTrue(ExitPasswordManager.verifyExamExitInput(context, "123456", "", hasFilledFormData = true))

        assertTrue(ExitPasswordManager.shouldRequireExitPassword(context, hasFilledFormData = false, capturedFormPassword = "VII-1"))
    }
}
