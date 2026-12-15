# drifie on iPhone, iPad and Android

One web codebase (React + Vite) runs everywhere:

- **Browser / PWA** — open the site, or "Add to Home Screen" on
  iPhone/iPad/Android. Icon, name (`drifie`) and splash come from
  `public/manifest.webmanifest` + `public/icon*`. The web app is
  responsive: sidebar on iPad/desktop, a floating Liquid Glass tab bar
  on phones, safe-area insets for notched screens.
- **Native app (Capacitor)** — `capacitor.config.ts` wraps the built
  web app (`dist/`) into iOS and Android shells. Native `ios/` and
  `android/` folders are generated on demand (they are gitignored) or
  by CI.

## Get a build without a Mac

`.github/workflows/build-mobile.yml` runs on every push to `main`
(or manually from the Actions tab) and produces downloadable artifacts:

- `drifie-iOS-IPA` — an **unsigned** `drifie.ipa` built on a macOS
  runner. Sign it at install time with your usual sideload flow
  (AltStore, Sideloadly, or your own certificate) and install it from
  Windows with AltStore/Sideloadly — or any USB IPA installer; the
  installer only transfers the file, signing is what iOS checks.
- `drifie-Android-APK` — a debug APK you can install directly on
  Android.

### Backend URL (important)

The phone app talks to the Jamify server for search, streaming and jam
rooms. `localhost` on a phone is the phone itself, so native builds
must bake in the deployed backend URL at build time:

- Repo variable: Settings → Secrets and variables → Actions →
  Variables → `VITE_API_URL` = your backend URL
  (e.g. `https://jamify-api.onrender.com`).
  The workflow falls back to that Render URL when the variable is unset.
- `VITE_PUBLIC_URL` (optional) is used for shared jam links.

## Build locally

Prerequisites: Node 22+, `npm install`, then:

```bash
npm run build
npx cap add ios       # once, creates ios/
npx cap add android   # once, creates android/
npm run mobile:ios    # rebuild web + sync into ios/
npm run mobile:android
```

- **iOS locally** needs a Mac with Xcode (open `ios/App` and run) —
  iOS binaries cannot be compiled on Windows.
- **Android locally** needs the Android SDK + JDK 17
  (open `android/` in Android Studio, or
  `cd android && ./gradlew assembleDebug`).

## Icon

`drifie` icon: pure black background, vinyl disc with groove rings, a
red centre label, deep red glow + drop shadow, and the small `drifie`
wordmark under the disc. Sources: `public/icon.svg` (vector) and the
generated PNGs `icon-512.png`, `icon-192.png`, `apple-touch-icon.png`.
