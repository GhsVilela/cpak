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

for name in ANDROID_KEYSTORE ANDROID_KEYSTORE_PASSWORD ANDROID_KEY_PASSWORD; do
  if [[ -z "${!name:-}" ]]; then
    echo "Environment variable ${name} is required." >&2
    exit 1
  fi
done

KEY_ALIAS="${ANDROID_KEY_ALIAS:-}"
if [[ -z "${KEY_ALIAS}" ]]; then
  KEYTOOL="${JAVA_HOME:+${JAVA_HOME}/bin/}keytool"
  if ! command -v "${KEYTOOL}" >/dev/null 2>&1; then
    KEYTOOL="keytool"
  fi
  ALIASES="$(LC_ALL=C "${KEYTOOL}" -list -v -keystore "${ANDROID_KEYSTORE}" \
    -storepass "${ANDROID_KEYSTORE_PASSWORD}" 2>/dev/null \
    | sed -n 's/^Alias name: //p')"
  ALIAS_COUNT="$(printf '%s\n' "${ALIASES}" | sed '/^$/d' | wc -l | tr -d ' ')"
  if [[ "${ALIAS_COUNT}" == "1" ]]; then
    KEY_ALIAS="${ALIASES}"
    echo "ANDROID_KEY_ALIAS not set; using the single keystore alias: ${KEY_ALIAS}"
  else
    echo "ANDROID_KEY_ALIAS is required when the keystore does not contain exactly one key (found ${ALIAS_COUNT})." >&2
    exit 1
  fi
fi

BUILD_TOOLS="$(find "${ANDROID_HOME}/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -n 1)"
if [[ -z "${BUILD_TOOLS}" ]]; then
  echo "No Android build-tools found under ${ANDROID_HOME}/build-tools." >&2
  exit 1
fi

ALIGNED_APK="${OUTPUT_APK}.aligned.apk"

"${BUILD_TOOLS}/zipalign" -f 4 "${INPUT_APK}" "${ALIGNED_APK}"
"${BUILD_TOOLS}/apksigner" sign \
  --ks "${ANDROID_KEYSTORE}" \
  --ks-key-alias "${KEY_ALIAS}" \
  --ks-pass "env:ANDROID_KEYSTORE_PASSWORD" \
  --key-pass "env:ANDROID_KEY_PASSWORD" \
  --out "${OUTPUT_APK}" \
  "${ALIGNED_APK}"
"${BUILD_TOOLS}/apksigner" verify "${OUTPUT_APK}"
rm -f "${ALIGNED_APK}"

echo "Signed APK: ${OUTPUT_APK}"
