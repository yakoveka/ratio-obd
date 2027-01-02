# Ratio OBD

Read-only OBD-II telemetry, trip logging, and plain-language diagnostics app for iOS and Android (Expo / React Native).

## Features

- **Read-only by construction:** Every ELM327 command passes a strict read-only whitelist (`src/core/elm/whitelist.ts`) before it can be written over BLE. Nothing is ever written to the vehicle.
- **Generic OBD-II core + vehicle profiles:** Standard OBD-II works on any CAN vehicle (11-bit and 29-bit). Model-specific knowledge (gear steps, multi-ECU headers, ranges, glossary notes) lives in data-only profile files (`src/core/vehicles/`).
- **Live dashboard & Gear Fan:** Speed, RPM, inferred gear / electric state, coolant, 12V, and tap-to-explain sensor glossary.
- **Trip logging & replay:** Local SQLite storage, trip summaries, synchronized engine/electric and 12V timeline charts, interactive replay, and folder export (`readings.csv`, `raw.log`, `supported.json`, `diagnostics.json`).
- **Health checks & trends:** Plain-language checks with explicit basis (`Standard`, `Measured`, `Hypothesis`) and cross-trip trend charts.
- **One-tap scan report:** Fault codes with bundled offline SAE J2012 descriptions, readiness monitors, distance since clear, key sensor snapshot, and Mode 09 vehicle info, shareable as a standalone HTML file.
- **Built-in demo data:** Load bundled synthetic sample trips and a sample scan report from empty states or Settings to explore Trips replay, Gear Fan, Health checks, Trends, and Scan without an adapter, and clear them in one tap without touching real trips.
- **Bilingual:** English and Russian (`src/core/i18n/`).
- **Free v1:** Fully offline, no account, no cloud sync, no paywall.

## Store & Privacy

- **App Store (iOS):** [Ratio OBD on the App Store](https://apps.apple.com/app/ratio-obd/id6854102942)
- **Support page:** `https://yakoveka.github.io/ratio-obd/` (`docs/index.html`)
- **Privacy Policy:** `https://yakoveka.github.io/ratio-obd/privacy` (`docs/privacy/index.html`)
- **Release runbook & store copy:** `docs/store/release-checklist.md`, `docs/store/metadata.md`

## Requirements

- A genuine BLE ELM327 adapter (e.g. Vgate iCar Pro 2S BLE). Cheap ELM327 clones often return corrupt PID data and are not recommended.
- Node.js 22+ (tests use built-in `node:sqlite`).
- Xcode (for local iOS builds) / Android Studio (for Android builds). Uses native BLE and SQLite modules, so Expo Go is not supported.

## Commands

```bash
npm install
npm test                         # Jest unit and golden-fixture tests
npx tsc --noEmit                 # TypeScript strict check
npx expo prebuild --platform ios # Generate native iOS project
npx expo run:ios --device        # Build and install on iPhone
npx expo run:android --device    # Build and install on Android
```
