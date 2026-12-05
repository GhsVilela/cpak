#!/usr/bin/env bash
set -euo pipefail

# Usage:
#   ANDROID_KEYSTORE=/path/to/cpak.keystore \
#   ANDROID_KEY_ALIAS=cpak \
#   ANDROID_KEYSTORE_PASSWORD=... \
#   ANDROID_KEY_PASSWORD=... \
#   ./scripts/sign-apk.sh app-release-unsigned.apk cpak.apk

INPUT_APK="${1:?input APK is required}"
OUTPUT_APK="${2:?output APK is required}"
ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"

if [[ -z "${ANDROID_HOME}" ]]; then
  echo "ANDROID_HOME or ANDROID_SDK_ROOT must be set." >&2
  exit 1
fi

for name in ANDROID_KEYSTORE ANDROID_KEY_ALIAS ANDROID_KEYSTORE_PASSWORD ANDROID_KEY_PASSWORD; do
  if [[ -z "${!name:-}" ]]; then
    echo "Environment variable ${name} is required." >&2
    exit 1
  fi
done

BUILD_TOOLS="$(find "${ANDROID_HOME}/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -n 1)"
if [[ -z "${BUILD_TOOLS}" ]]; then
  echo "No Android build-tools found under ${ANDROID_HOME}/build-tools." >&2
  exit 1
fi

ALIGNED_APK="${OUTPUT_APK}.aligned.apk"

"${BUILD_TOOLS}/zipalign" -f 4 "${INPUT_APK}" "${ALIGNED_APK}"
"${BUILD_TOOLS}/apksigner" sign \
  --ks "${ANDROID_KEYSTORE}" \
  --ks-key-alias "${ANDROID_KEY_ALIAS}" \
  --ks-pass "env:ANDROID_KEYSTORE_PASSWORD" \
  --key-pass "env:ANDROID_KEY_PASSWORD" \
  --out "${OUTPUT_APK}" \
  "${ALIGNED_APK}"
"${BUILD_TOOLS}/apksigner" verify "${OUTPUT_APK}"
rm -f "${ALIGNED_APK}"

echo "Signed APK: ${OUTPUT_APK}"
