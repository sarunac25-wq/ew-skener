#!/usr/bin/env bash
# Pravi ew-skener.apk bez Gradle-a: aapt2 -> javac -> d8 -> zipalign -> apksigner.
# Treba: JDK 17+ (java, javac), Android SDK platform 35 i build-tools 35.0.1.
#   SDK=~/android-sdk KS=~/ews-release.p12 KS_PASS=... ./build.sh
# Ključ (KS) se NE čuva u ovom javnom repou. Nova verzija aplikacije mora biti potpisana istim ključem,
# inače Android odbija da je instalira preko stare (tada: prenesi podešavanja kodom, deinstaliraj, instaliraj).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SDK="${SDK:-$HOME/android-sdk}"
PLAT="${PLAT:-$SDK/platforms/android-35}"
BT="${BT:-$SDK/build-tools/35.0.1}"
KS="${KS:?KS=putanja do keystore fajla}"
: "${KS_PASS:?KS_PASS=lozinka keystore-a}"
export KS_PASS
VCODE="$(sed -n 's/^code=//p' "$HERE/version.properties")"
VNAME="$(sed -n 's/^name=//p' "$HERE/version.properties")"
OUT="${OUT:-$HERE/../ew-skener.apk}"
B="$(mktemp -d)"
trap 'rm -rf "$B"' EXIT
mkdir -p "$B/gen" "$B/cls" "$B/dex"

"$BT/aapt2" compile --dir "$HERE/res" -o "$B/res.zip"
"$BT/aapt2" link -o "$B/base.apk" -I "$PLAT/android.jar" --manifest "$HERE/AndroidManifest.xml" \
  --java "$B/gen" --min-sdk-version 26 --target-sdk-version 35 \
  --version-code "$VCODE" --version-name "$VNAME" "$B/res.zip"
javac -source 8 -target 8 -encoding UTF-8 -Xlint:-options -Xlint:deprecation \
  -bootclasspath "$PLAT/android.jar:$BT/core-lambda-stubs.jar" -d "$B/cls" $(find "$HERE/src" "$B/gen" -name '*.java')
"$BT/d8" --release --min-api 26 --lib "$PLAT/android.jar" --output "$B/dex" $(find "$B/cls" -name '*.class')
cp "$B/base.apk" "$B/unaligned.apk"
(cd "$B/dex" && zip -q -X "$B/unaligned.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$B/unaligned.apk" "$B/aligned.apk"
"$BT/apksigner" sign --ks "$KS" --ks-pass env:KS_PASS --ks-key-alias ews \
  --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true --v4-signing-enabled false \
  --out "$OUT" "$B/aligned.apk"
"$BT/apksigner" verify --verbose "$OUT" | head -8
printf '{"code": %s, "v": "%s", "url": "ew-skener.apk"}\n' "$VCODE" "$VNAME" > "$HERE/../apk.json"
echo "OK: $OUT ($(du -k "$OUT" | cut -f1) KB), verzija $VNAME ($VCODE)"
