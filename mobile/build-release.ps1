$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    function Find-JavaHome {
        if ($env:JAVA_HOME -and (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin\java.exe'))) {
            return $env:JAVA_HOME
        }
        $candidates = @(
            (Get-ChildItem -LiteralPath '.tools/jdk' -Directory -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName),
            "$env:ProgramFiles\Android\Android Studio\jbr",
            "$env:LOCALAPPDATA\Programs\Android Studio\jbr",
            (Get-ChildItem -Path "$env:ProgramFiles\Eclipse Adoptium\jdk-*" -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -ExpandProperty FullName),
            (Get-ChildItem -Path "$env:ProgramFiles\Microsoft\jdk-*" -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -ExpandProperty FullName),
            (Get-ChildItem -Path "$env:ProgramFiles\Java\jdk-*" -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -ExpandProperty FullName)
        ) | ForEach-Object { $_ } | Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $_ 'bin\java.exe')) }
        if ($candidates) { return @($candidates)[0] }
        $javaCmd = Get-Command java.exe -ErrorAction SilentlyContinue
        if ($javaCmd) {
            return Split-Path (Split-Path $javaCmd.Source -Parent) -Parent
        }
        return $null
    }

    function Find-AndroidHome {
        $candidates = @(
            $env:ANDROID_HOME,
            $env:ANDROID_SDK_ROOT,
            (Join-Path $env:LOCALAPPDATA 'Android\Sdk'),
            '.tools\android-sdk',
            'C:\Android\Sdk',
            'D:\Android\Sdk'
        ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
        if ($candidates) { return @($candidates)[0] }
        return $null
    }

    $env:JAVA_HOME = Find-JavaHome
    if (-not $env:JAVA_HOME) {
        throw 'JDK 21 not found. Install Android Studio or JDK 21 (Eclipse Temurin), or run: $env:JAVA_HOME = "C:\path\to\jdk-21"'
    }
    $env:ANDROID_HOME = Find-AndroidHome
    if (-not $env:ANDROID_HOME) {
        throw 'Android SDK not found. Install Android Studio (SDK 36), or run: $env:ANDROID_HOME = "C:\path\to\Android\Sdk"'
    }
    Write-Output "Using JAVA_HOME=$env:JAVA_HOME"
    Write-Output "Using ANDROID_HOME=$env:ANDROID_HOME"

    if (-not (Test-Path -LiteralPath 'node_modules')) {
        & npm.cmd install --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }
    }

    New-Item -ItemType Directory -Force '.signing' | Out-Null
    $env:SORAIX_KEYSTORE = Join-Path $PSScriptRoot '.signing/soraix-release.jks'
    $passwordFile = Join-Path $PSScriptRoot '.signing/password.dpapi'
    if (-not (Test-Path -LiteralPath $passwordFile)) {
        if (Test-Path -LiteralPath $env:SORAIX_KEYSTORE) { throw 'Existing signing key has no password file. Restore it; do not replace the key.' }
        $randomBytes = New-Object byte[] 32
        $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        $rng.GetBytes($randomBytes)
        $rng.Dispose()
        $secret = ConvertTo-SecureString ([Convert]::ToBase64String($randomBytes)) -AsPlainText -Force
        $secret | ConvertFrom-SecureString | Set-Content -LiteralPath $passwordFile
    }
    $protectedSecret = Get-Content -LiteralPath $passwordFile | ConvertTo-SecureString
    $env:SORAIX_SIGNING_PASSWORD = [System.Net.NetworkCredential]::new('', $protectedSecret).Password
    if (-not (Test-Path -LiteralPath $env:SORAIX_KEYSTORE)) {
        $keytool = Join-Path $env:JAVA_HOME 'bin\keytool.exe'
        & $keytool -genkeypair -keystore $env:SORAIX_KEYSTORE -storepass:env SORAIX_SIGNING_PASSWORD -keypass:env SORAIX_SIGNING_PASSWORD -alias soraix -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=SoraiX' -storetype PKCS12
        if ($LASTEXITCODE -ne 0) { throw 'Signing key creation failed.' }
    }
    & npx.cmd cap sync android
    if ($LASTEXITCODE -ne 0) { throw 'Capacitor sync failed.' }
    & ./android/gradlew.bat -p android assembleRelease lintRelease --no-daemon
    if ($LASTEXITCODE -ne 0) { throw 'Release build or lint failed.' }
    New-Item -ItemType Directory -Force artifacts | Out-Null
    Copy-Item -LiteralPath 'android/app/build/outputs/apk/release/app-release.apk' -Destination 'artifacts/SoraiX.apk'
    Write-Output 'APK ready: mobile/artifacts/SoraiX.apk'
} finally {
    $env:SORAIX_SIGNING_PASSWORD = $null
    $env:SORAIX_KEYSTORE = $null
    Pop-Location
}
