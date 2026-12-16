#!/bin/bash
# Builds the same unsigned drifie.ipa as codemagic.yaml on any macOS CI.
# Appcircle: Custom Script step  -> bash appcircle-build.sh
# Bitrise:   Script step         -> bash appcircle-build.sh
# The IPA is copied to the service's artifact folder ($AC_OUTPUT_DIR on
# Appcircle, $BITRISE_DEPLOY_DIR on Bitrise).
set -euo pipefail

REPO="${AC_REPOSITORY_DIR:-${AC_REPOSITORY_PATH:-$PWD}}"
cd "$REPO"

# Node 24 (Capacitor 9 needs >= 24): nvm if present, else Homebrew.
if [ -s "$HOME/.nvm/nvm.sh" ]; then
  export NVM_DIR="$HOME/.nvm"
  . "$NVM_DIR/nvm.sh"
  nvm install 24
  nvm use 24
else
  brew install node@24 || true
  export PATH="$(brew --prefix node@24)/bin:$PATH"
fi
node -v

npm ci --prefer-offline --no-audit --no-fund
VITE_API_URL=https://jamify-api.onrender.com npm run build
npx cap sync ios

cd ios/App
xcodebuild -quiet -project App.xcodeproj -scheme App -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath build \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGNING_IDENTITY="" \
  DEBUG_INFORMATION_FORMAT=dwarf COMPILER_INDEX_STORE_ENABLE=NO build
cd ../..

rm -rf Payload drifie.ipa
mkdir -p Payload
cp -R ios/App/build/Build/Products/Release-iphoneos/App.app Payload/
zip -qr drifie.ipa Payload

if [ -n "${BITRISE_DEPLOY_DIR:-}" ]; then
  # Bitrise's deploy step parses every .ipa for a signing profile
  # (embedded.mobileprovision) and fails on our unsigned IPA, so hand it
  # over zipped: download drifie-ipa.zip, extract -> drifie.ipa.
  mkdir -p "$BITRISE_DEPLOY_DIR"
  zip -qj "$BITRISE_DEPLOY_DIR/drifie-ipa.zip" drifie.ipa
else
  OUT="${AC_OUTPUT_DIR:-$PWD/out}"
  mkdir -p "$OUT"
  cp drifie.ipa "$OUT/"
fi
echo "drifie.ipa ready ($(du -h drifie.ipa | cut -f1))"
