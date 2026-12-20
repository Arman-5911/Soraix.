#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [[ -z "${JAVA_HOME:-}" ]]; then
  echo "Set JAVA_HOME to a JDK 21 installation first." >&2
  exit 1
fi
if [[ -z "${ANDROID_HOME:-}" ]]; then
  echo "Set ANDROID_HOME to your Android SDK installation first." >&2
  exit 1
fi

if [[ ! -d node_modules ]]; then
  npm install --no-audit --no-fund
fi

npx cap sync android
./android/gradlew -p android assembleDebug --no-daemon

mkdir -p artifacts
cp android/app/build/outputs/apk/debug/app-debug.apk artifacts/SoraiX-debug.apk
echo "APK ready: mobile/artifacts/SoraiX-debug.apk"
