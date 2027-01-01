#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIR="$ROOT_DIR/frontend"

export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"

LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
if [ -n "$LAN_IP" ] && [ -z "${NEXT_PUBLIC_DEFAULT_MAC_URL:-}" ]; then
  export NEXT_PUBLIC_DEFAULT_MAC_URL="http://${LAN_IP}:3000"
  echo "[DayPulse APK] Pre-seeding default MacBook LAN URL: $NEXT_PUBLIC_DEFAULT_MAC_URL"
fi

echo "[DayPulse APK] Exporting static mobile web bundle & syncing Capacitor Android..."
(cd "$FRONTEND_DIR" && npm run cap:sync)

echo "[DayPulse APK] Building Android Debug APK with Gradle..."
(cd "$FRONTEND_DIR/android" && ./gradlew assembleDebug)

APK_SRC="$FRONTEND_DIR/android/app/build/outputs/apk/debug/app-debug.apk"
APK_DST="$ROOT_DIR/DayPulse-Studio-android.apk"
cp "$APK_SRC" "$APK_DST"

echo "================================================================="
echo " Built installable Android APK:"
echo " -> $APK_DST"
echo " Transfer to your Android phone and tap to install."
echo "================================================================="
