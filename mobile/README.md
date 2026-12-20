# SoraiX Android

## Release 1.6 (version code 7)

- Replaced default white Capacitor launcher icons and splash screens across all Android densities (`mdpi`–`xxxhdpi`, portrait & landscape) with the branded obsidian `#050B18` SoraiX Japanese crest (`空 / ソ`) and dark launch theme.
- Upgraded `AndroidManifest.xml` to use adaptive `@mipmap/ic_launcher` and `@mipmap/ic_launcher_round` icons with `#050B18` adaptive background and Android 12+ splash crest.
- Synced latest WebView mobile lag fixes (scroll background attachment, blend removal, tap-delay removal, overscroll containment, and disabled stacked blur/poster glow) in `MainActivity.java`.
- Upgraded the offline fallback screen (`www/offline.html`) with inline SoraiX crest SVG and safe-area responsive styling.
- Run `powershell -ExecutionPolicy Bypass -File ./build-release.ps1` on Windows to sign with your existing `.signing/soraix-release.jks` key (output: `artifacts/SoraiX.apk`), or `./build-debug.sh` on Linux/macOS to build `artifacts/SoraiX-debug.apk`.
- App label: **SoraiX**. Release debugging and WebView remote debugging are disabled; HTTP/mixed content and Android cloud/device-transfer backup remain disabled.

The internal application ID stays `app.soraix.preview` to preserve the existing identifier; it is not the user-facing name. This release reuses the private signing key instead of the old debug certificate when built with `build-release.ps1`. Android will not update a debug installation with a release-signed APK (or vice versa) in place: export any important local progress first. Do not uninstall automatically. Future release builds must reuse the same release key.

Signing files live in ignored `.signing/`. The password is protected by Windows DPAPI for the current Windows user. Keep a secure backup of the signing key and recoverable credentials: copying only the DPAPI file to another computer/user is not sufficient. Never commit or distribute these files. The build reads passwords from environment variables, not source or command-line arguments, and clears the signing-password variable afterwards.

This APK loads **https://soraix.vercel.app**. Local website edits are not bundled and appear only after website deployment. No claim of complete security or Play Store readiness is made. Physical-device playback/fullscreen testing remains necessary.

Signing reference: https://developer.android.com/studio/publish/app-signing

## Native player and layout support

- Native WebView fullscreen view support, Android Back exits video fullscreen.
- Immersive system bars with swipe-to-reveal, cutout support and no reserved top margin.
- Keyboard insets retained for search and other text fields.
- Explicit hardware acceleration and an app-only lighter rendering stylesheet on
  the exact SoraiX origin. No changes to the website or third-party iframe styles.
- Build/signature checks do not substitute for device tests. No connected phone or
  configured emulator was available when these fixes were made; playback, cutouts,
  rotation and frame rate must still be checked on a phone.

This isolated Capacitor 8 project is a **live-site wrapper**, not a Play Store release.
It opens https://soraix.vercel.app as the top-level WebView (not an iframe), so the
website's API, cookies and localStorage retain their same-origin behavior.
It requires internet and shows the **deployed** website, not un-deployed local edits.
No website source, root dependency or Vercel configuration changes are required.

The `server.url` configuration is intended for preview/live-reload use in Capacitor.
Before a store release, migrate to bundled frontend assets with an explicitly
configured API, review provider support in Android WebView, and review release
signing/distribution. Never commit signing keys. External providers may reject WebViews, show
ads or open links in the browser; their playback is not guaranteed.

## Build

Install Node 22+, JDK 21 and Android SDK 36. Then in `mobile/`:

```powershell
npm ci
npm run sync
$env:JAVA_HOME = 'path-to-jdk-21'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
.\android\gradlew.bat -p android assembleDebug --no-daemon
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk`.
On this Windows workspace, `powershell -ExecutionPolicy Bypass -File ./build-debug.ps1`
also detects the portable JDK in the ignored `.tools/` folder and copies the APK to
`artifacts/SoraiX-debug.apk`. That local JDK is not committed to Git.
`npm run open` opens this project in Android Studio. Install the debug APK on a
test device manually; no device installation or store publishing is automatic.
The preview has a distinct ID, `app.soraix.preview`.

Check catalogue search, reading, Android Back, rotation, fullscreen, SUB/DUB,
external server switching, file upload and offline retry on a physical phone.
Website build command remains `npm run build` from the repository root.

Dependencies are kept in their own lockfile. Current npm audit reports three
moderate findings in the Capacitor CLI's transitive iOS `xcode`/`uuid` tooling;
`npm audit fix` currently does not resolve them. They are not bundled web app code.

Documentation: https://capacitorjs.com/docs/getting-started/environment-setup
and https://capacitorjs.com/docs/config
