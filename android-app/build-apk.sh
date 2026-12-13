#!/usr/bin/env bash
# Builds the signed APK. Run from the android-app folder (the GitHub Action does this).
set -euo pipefail
ICON="../TTD_Website-Draft2/Faculty_Subjects/faculty-preferences-mern/client/public/icon-512.png"
npm install --no-audit --no-fund
[ -d android ] || npx cap add android
npx cap sync android

# CBIT launcher icon
R=android/app/src/main/res
rm -rf "$R"/mipmap-anydpi-v26
for pair in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
  d="${pair%%:*}"; s="${pair##*:}"
  convert "$ICON" -resize "${s}x${s}" "$R/mipmap-$d/ic_launcher.png"
  cp "$R/mipmap-$d/ic_launcher.png" "$R/mipmap-$d/ic_launcher_round.png"
  cp "$R/mipmap-$d/ic_launcher.png" "$R/mipmap-$d/ic_launcher_foreground.png"
done

# Release signing. For updates that install over the old app, keep the same key every time: store the key file
# (base64) in the GitHub repo secret ANDROID_KEYSTORE_B64 and its password in ANDROID_KEYSTORE_PASS (alias "esutra").
# Without them a new key is made for this run - the APK installs fine, but a later APK needs the old app removed first.
KS="$PWD/esutra.keystore"
if [ -n "${ANDROID_KEYSTORE_B64:-}" ] && [ -n "${ANDROID_KEYSTORE_PASS:-}" ]; then
  echo "$ANDROID_KEYSTORE_B64" | base64 -d > "$KS"; PASS="$ANDROID_KEYSTORE_PASS"
else
  PASS="$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')"
  keytool -genkeypair -keystore "$KS" -alias esutra -keyalg RSA -keysize 2048 -validity 12000 -storepass "$PASS" -keypass "$PASS" -dname "CN=CBIT eSutra, OU=IT, O=CBIT, L=Hyderabad, C=IN" >/dev/null 2>&1
fi
cat >> android/app/build.gradle <<GRADLE

android {
    signingConfigs {
        release {
            storeFile file("$KS")
            storePassword "$PASS"
            keyAlias "esutra"
            keyPassword "$PASS"
        }
    }
    buildTypes {
        release { signingConfig signingConfigs.release }
    }
}
GRADLE
(cd android && chmod +x gradlew && ./gradlew assembleRelease --no-daemon)
mkdir -p out && cp android/app/build/outputs/apk/release/*.apk out/CBIT-eSutra.apk
ls -l out
