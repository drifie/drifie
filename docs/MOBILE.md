# drifie on iPhone and iPad

One web codebase (React + Vite) runs everywhere (the app now ships iOS only - Android is not built):

- **Browser / PWA** — open the site, or "Add to Home Screen" on
  iPhone/iPad. Icon, name (`drifie`) and splash come from
  `public/manifest.webmanifest` + `public/icon*`. The web app is
  responsive: sidebar on iPad/desktop, a floating Liquid Glass tab bar
  on phones, safe-area insets for notched screens.
- **Native app (Capacitor)** — `capacitor.config.ts` wraps the built
  web app (`dist/`) into the iOS shell. The native `ios/` project is
  kept in the repo and synced by CI.

## Get a build without a Mac

`.github/workflows/build-mobile.yml` runs on every push to `main`
(or manually from the Actions tab) and produces downloadable artifacts:

- `drifie-iOS-IPA` — an **unsigned** `drifie.ipa` built on a macOS
  runner. Sign it at install time with your usual sideload flow
  (AltStore, Sideloadly, or your own certificate) and install it from
  Windows with AltStore/Sideloadly — or any USB IPA installer; the
  installer only transfers the file, signing is what iOS checks.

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
npm run mobile:ios    # rebuild web + sync into ios/
```

- **iOS locally** needs a Mac with Xcode (open `ios/App` and run) —
  iOS binaries cannot be compiled on Windows.

## Icon

`drifie` icon: pure black background, vinyl disc with groove rings, a
red centre label, deep red glow + drop shadow, and the small `drifie`
wordmark under the disc. Sources: `public/icon.svg` (vector) and the
generated PNGs `icon-512.png`, `icon-192.png`, `apple-touch-icon.png`.
