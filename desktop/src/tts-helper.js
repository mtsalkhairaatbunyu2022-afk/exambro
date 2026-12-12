function sanitizeTtsText(rawText) {
  return String(rawText || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

function isValidWavBuffer(buf) {
  if (!buf || buf.length <= 500) return false;
  const riff =
    buf[0] === 0x52 && // R
    buf[1] === 0x49 && // I
    buf[2] === 0x46 && // F
    buf[3] === 0x46;   // F
  const wave =
    buf[8] === 0x57 && // W
    buf[9] === 0x41 && // A
    buf[10] === 0x56 && // V
    buf[11] === 0x45;   // E
  return riff && wave;
}

function isValidMp3Buffer(buf, contentType = '') {
  const ct = String(contentType || '').toLowerCase();
  if (ct && !ct.includes('audio/') && !ct.includes('application/octet-stream')) {
    return false;
  }
  if (!buf || buf.length < 400) return false;

  // ID3v2 header ("ID3")
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    return true;
  }

  // Scan initial bytes for MPEG audio frame sync (11 set bits: 0xFF 0xE0)
  const scanLimit = Math.min(buf.length - 1, 128);
  for (let i = 0; i < scanLimit; i += 1) {
    if (buf[i] === 0xff && (buf[i + 1] & 0xe0) === 0xe0) {
      return true;
    }
  }
  return false;
}

function getOnlineTtsUrls(text) {
  const encoded = encodeURIComponent(text);
  return [
    `https://translate.google.com/translate_tts?ie=UTF-8&tl=id&client=tw-ob&q=${encoded}`,
    `https://translate.googleapis.com/translate_tts?ie=UTF-8&tl=id&client=gtx&q=${encoded}`
  ];
}

function encodePowerShellCommand(script) {
  return Buffer.from(String(script || ''), 'utf16le').toString('base64');
}

function buildWindowsTtsPowerShellScript({ preferIndonesianOnly = false, outputToWav = true } = {}) {
  const lines = [
    '$wavPath = $env:EXAMBRO_TTS_WAV',
    '$text = $env:EXAMBRO_TTS_TEXT'
  ];

  // Stage 1: Windows 10/11 WinRT OneCore voices (supports Microsoft Andika, Ardi, Gadis id-ID voices!)
  if (outputToWav) {
    lines.push(
      'try {',
      '  Add-Type -AssemblyName System.Runtime.WindowsRuntime -ErrorAction Stop',
      '  $null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime]',
      '  $null = [Windows.Media.SpeechSynthesis.SpeechSynthesisStream, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime]',
      "  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' }) | Select-Object -First 1",
      '  if ($asTask) {',
      '    $winrt = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer',
      '    $allWinRt = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices',
      "    $wIdMale = $allWinRt | Where-Object { ($_.Language -like 'id*' -or $_.Language -like 'in*') -and (\"$($_.Gender)\" -eq 'Male' -or $_.DisplayName -match 'Ardi|Andika') } | Select-Object -First 1",
      "    $wIdAny = $allWinRt | Where-Object { $_.Language -like 'id*' -or $_.Language -like 'in*' } | Select-Object -First 1",
      "    $wAnyMale = $allWinRt | Where-Object { \"$($_.Gender)\" -eq 'Male' } | Select-Object -First 1",
      preferIndonesianOnly
        ? '    $wChosen = if ($wIdMale) { $wIdMale } else { $wIdAny }'
        : '    $wChosen = if ($wIdMale) { $wIdMale } elseif ($wIdAny) { $wIdAny } elseif ($wAnyMale) { $wAnyMale } else { $allWinRt | Select-Object -First 1 }',
      '    if ($wChosen) {',
      '      $winrt.Voice = $wChosen',
      '      $op = $winrt.SynthesizeTextToStreamAsync($text)',
      '      $task = $asTask.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]).Invoke($null, @($op))',
      '      if ($task.Wait(4500)) {',
      '        $winrtStream = $task.Result',
      '        $ioStream = [System.IO.WindowsRuntimeStreamExtensions]::AsStream($winrtStream)',
      '        $fs = [System.IO.File]::Create($wavPath)',
      '        try { $ioStream.CopyTo($fs) } finally { $fs.Close(); $ioStream.Close(); $winrtStream.Dispose(); $winrt.Dispose() }',
      '        if ((Test-Path $wavPath) -and ((Get-Item $wavPath).Length -gt 500)) {',
      "          $isMale = (\"$($wChosen.Gender)\" -eq 'Male') -or ($wChosen.DisplayName -match 'Ardi|Andika')",
      '          if ($isMale) { Write-Output "WINRT:MALE" } else { Write-Output "WINRT:OTHER" }',
      '          exit 0',
      '        }',
      '      }',
      '    }',
      '    $winrt.Dispose()',
      '  }',
      '} catch {}'
    );
  }

  // Stage 2: Legacy .NET System.Speech SAPI5
  lines.push(
    'try {',
    '  Add-Type -AssemblyName System.Speech -ErrorAction Stop',
    '  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
    '  $voices = $s.GetInstalledVoices() | Where-Object { $_.Enabled }',
    "  $idMale = $voices | Where-Object { ($_.VoiceInfo.Culture.Name -like 'id*' -or $_.VoiceInfo.Culture.Name -like 'in*') -and $_.VoiceInfo.Gender -eq 'Male' } | Select-Object -First 1",
    "  $idAny = $voices | Where-Object { $_.VoiceInfo.Culture.Name -like 'id*' -or $_.VoiceInfo.Culture.Name -like 'in*' } | Select-Object -First 1",
    "  $anyMale = $voices | Where-Object { $_.VoiceInfo.Gender -eq 'Male' } | Select-Object -First 1",
    preferIndonesianOnly
      ? '  $chosen = if ($idMale) { $idMale } else { $idAny }; if (-not $chosen) { $s.Dispose(); exit 2 }'
      : '  $chosen = if ($idMale) { $idMale } elseif ($idAny) { $idAny } elseif ($anyMale) { $anyMale } else { $voices | Select-Object -First 1 }',
    '  if ($chosen) { $s.SelectVoice($chosen.VoiceInfo.Name) }',
    '  $s.Rate = 0',
    '  $s.Volume = 100',
    outputToWav
      ? '  $s.SetOutputToWaveFile($wavPath); $s.Speak($text); $s.SetOutputToNull(); $s.Dispose(); if ((Test-Path $wavPath) -and ((Get-Item $wavPath).Length -gt 500)) { if ($chosen -and $chosen.VoiceInfo.Gender -eq "Male") { Write-Output "SAPI:MALE" } else { Write-Output "SAPI:OTHER" }; exit 0 }'
      : '  $s.SetOutputToDefaultAudioDevice(); $s.Speak($text); $s.Dispose(); Write-Output "SAPI:DIRECT"; exit 0',
    '} catch {}'
  );

  // Stage 3: COM SAPI.SpVoice fallback (works even if .NET System.Speech fails)
  if (!preferIndonesianOnly) {
    lines.push(
      'try {',
      '  $sp = New-Object -ComObject SAPI.SpVoice',
      '  $sp.Volume = 100',
      '  $sp.Rate = 0',
      outputToWav
        ? '  $st = New-Object -ComObject SAPI.SpFileStream; $st.Open($wavPath, 3, $false); $sp.AudioOutputStream = $st; $null = $sp.Speak($text); $st.Close(); $sp.AudioOutputStream = $null; if ((Test-Path $wavPath) -and ((Get-Item $wavPath).Length -gt 500)) { Write-Output "COM:WAV"; exit 0 }'
        : '  $null = $sp.Speak($text); Write-Output "COM:DIRECT"; exit 0',
      '} catch {}'
    );
  }

  lines.push(preferIndonesianOnly ? 'exit 2' : 'exit 1');
  return lines.join('\n');
}

module.exports = {
  sanitizeTtsText,
  isValidWavBuffer,
  isValidMp3Buffer,
  getOnlineTtsUrls,
  encodePowerShellCommand,
  buildWindowsTtsPowerShellScript
};
