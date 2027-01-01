#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
FRONTEND_DIR="$ROOT_DIR/frontend"
KEYSTORE_DIR="$HOME/.daypulse-keystore"
KEYSTORE_PATH="$KEYSTORE_DIR/daypulse-release.jks"
KEY_ALIAS="daypulse"
KEY_PASS="${DAYPULSE_KEYSTORE_PASS:-daypulse2027release}"

export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/build-tools/36.0.0:$ANDROID_HOME/platform-tools:$PATH"

CLOUD_URL="${CLOUD_URL:-}"
if [ -n "$CLOUD_URL" ]; then
  export NEXT_PUBLIC_DEFAULT_MAC_URL="$CLOUD_URL"
  echo "[Release APK] Baking published cloud URL: $CLOUD_URL"
else
  LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
  if [ -n "$LAN_IP" ]; then
    export NEXT_PUBLIC_DEFAULT_MAC_URL="http://$LAN_IP:3000"
    echo "[Release APK] No CLOUD_URL provided — using MacBook LAN URL: http://$LAN_IP:3000"
  fi
fi

# 1. Ensure local signing keystore exists outside repo
mkdir -p "$KEYSTORE_DIR"
if [ ! -f "$KEYSTORE_PATH" ]; then
  echo "[Release APK] Generating personal Android signing keystore at $KEYSTORE_PATH ..."
  keytool -genkeypair -v \
    -keystore "$KEYSTORE_PATH" \
    -storepass "$KEY_PASS" \
    -keypass "$KEY_PASS" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=DayPulse Studio, OU=Personal, O=Surya, L=India, C=IN"
fi

# 2. Static export + Capacitor Android sync
cd "$FRONTEND_DIR"
npm run cap:sync

# 3. Assemble unsigned release APK, zipalign & sign with apksigner
cd "$FRONTEND_DIR/android"
./gradlew assembleRelease

UNSIGNED_APK="$FRONTEND_DIR/android/app/build/outputs/apk/release/app-release-unsigned.apk"
ALIGNED_APK="$FRONTEND_DIR/android/app/build/outputs/apk/release/app-release-aligned.apk"
FINAL_APK="$ROOT_DIR/DayPulse-Studio-release.apk"

zipalign -f -p 4 "$UNSIGNED_APK" "$ALIGNED_APK"
apksigner sign \
  --ks "$KEYSTORE_PATH" \
  --ks-pass "pass:$KEY_PASS" \
  --ks-key-alias "$KEY_ALIAS" \
  --key-pass "pass:$KEY_PASS" \
  --out "$FINAL_APK" \
  "$ALIGNED_APK"

apksigner verify "$FINAL_APK"

echo "================================================================="
echo " Signed Release APK ready for GitHub Releases:"
echo " -> $FINAL_APK"
echo "================================================================="
