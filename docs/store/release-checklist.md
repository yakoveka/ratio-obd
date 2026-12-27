# Ratio OBD — Store Release Checklist (APP-36)

Runbook for the hands-on steps required to ship v1.0.0 to Apple App Store and Google Play Store.

## 1. Publish Privacy Policy & Support site (GitHub Pages)

1. Push the APP-36 commit(s) to `main` on `github.com/yakoveka/ratio-obd`.
2. In GitHub repo **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
   - Note: Free GitHub accounts require the repo to be **public** for GitHub Pages (private repos need GitHub Pro).
3. Wait for the `Deploy GitHub Pages` workflow to finish, then verify both URLs return HTTP 200:
   - `https://yakoveka.github.io/ratio-obd/` (Support URL)
   - `https://yakoveka.github.io/ratio-obd/privacy` (Privacy Policy URL, linked from Settings)

## 2. Record unlisted hardware demo video (for Apple App Review)

Target length: **60–90 seconds**, uncut or lightly trimmed, uploaded as **Unlisted** on YouTube.

Shot list (in car with Vgate iCar Pro 2S BLE + iPhone):
1. **0:00–0:10** Show the Vgate iCar Pro 2S BLE dongle plugged into the car's OBD-II port and turn ignition ON / READY.
2. **0:10–0:25** Open Ratio OBD on the iPhone → Connect tab → tap adapter picker / Connect → show connection established.
3. **0:25–0:45** Switch to Dashboard → show live RPM, coolant temp, 12V voltage, and Gear Fan updating (rev slightly or roll forward safely if parked/clear).
4. **0:45–1:05** Switch to Scan tab → run a read-only scan → show DTC / readiness / vehicle info result.
5. **1:05–1:20** Open Settings → show "Load demo data" (so the reviewer sees where Demo Mode lives).

Paste the unlisted URL into `<PASTE_UNLISTED_YOUTUBE_URL_HERE>` in App Store Connect → App Review Notes (see `docs/store/metadata.md`).

## 3. Capture App Store & Google Play screenshots (EN + RU)

Use Demo Mode on iOS Simulator (6.7" / 6.9" iPhone, e.g. iPhone 16 Pro Max) so screenshots have clean status bars and zero personal data:

1. Launch the app in English, open **Settings → Demo data → Load demo data**.
2. Capture 5–6 screens (`Cmd+S` in Simulator):
   - **Trips** — trip detail with synchronized engine/electric + 12V charts
   - **Trips (Replay)** — Gear Fan + interactive replay scrubber
   - **Health** — plain-language checks + cross-trip trends
   - **Scan** — fault codes / readiness / offline DTC descriptions
   - **Dashboard** — live layout (or Glossary sheet open)
   - **Settings** — vehicle profile selector / read-only & privacy card
3. Switch Simulator language to Russian (**Settings → General → Language & Region**) and repeat the same captures for the `ru` localization.
4. For Google Play, capture phone screenshots on Android Emulator (1080×1920 or 1080×2400) plus a **1024×500 feature graphic**.

## 4. iOS Release Archive & TestFlight (Xcode)

Prerequisite: paid **Apple Developer Program** membership ($99/yr; free Personal Team cannot upload to TestFlight or App Store).

1. Generate a clean native iOS project:
   ```bash
   npx expo prebuild --platform ios --clean
   ```
2. Open `ios/RatioOBD.xcworkspace` in Xcode:
   - Select the `RatioOBD` target → **Signing & Capabilities** → select your paid Apple Developer Team (bundle ID `com.yakoveka.ratioobd`).
   - Confirm **Version** = `1.0.0`, **Build** = `1`.
3. Select **Any iOS Device (arm64)** as destination → **Product → Archive**.
4. Before uploading, verify the Release `.app` inside the `.xcarchive` has zero dev-client remnants:
   ```bash
   # Replace <ARCHIVE_PATH> with the path from Xcode Organizer → Show in Finder
   APP="<ARCHIVE_PATH>/Products/Applications/RatioOBD.app"
   plutil -p "$APP/Info.plist" | rg -i "LocalNetwork|Bonjour|_expo|UIBackgroundModes|ITSAppUsesNonExemptEncryption"
   ```
   Expected: `ITSAppUsesNonExemptEncryption => 0`, and **no** `NSLocalNetworkUsageDescription`, `_expo._tcp`, or `UIBackgroundModes`.
5. In Xcode Organizer → **Distribute App → App Store Connect → Upload**.
6. In App Store Connect:
   - Create app `Ratio OBD` (`com.yakoveka.ratioobd`), paste EN + RU metadata from `docs/store/metadata.md`, upload EN + RU screenshots.
   - Install via TestFlight on your iPhone and do one quick smoke test with the Vgate dongle.
   - Submit for App Review with the App Review Notes + unlisted demo video URL.

## 5. Android Release AAB & Google Play Closed Test

Prerequisite: **Google Play Console** personal developer account ($25 one-time; free apps supported from Georgia).

1. Generate a clean native Android project:
   ```bash
   npx expo prebuild --platform android --clean
   ```
2. Create and safely back up an upload keystore (never commit `.jks` or passwords to git):
   ```bash
   keytool -genkeypair -v -storetype PKCS12 \
     -keystore ratio-obd-upload.jks \
     -alias ratio-obd-upload \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
3. Configure signing in `android/gradle.properties` (local only, gitignored) and `android/app/build.gradle`, then build the Release AAB:
   ```bash
   cd android && ./gradlew bundleRelease
   ```
   Output: `android/app/build/outputs/bundle/release/app-release.aab`.
4. Verify the built manifest has `neverForLocation` and no dev-launcher activity in release.
5. In Google Play Console:
   - Create app `Ratio OBD` (`com.yakoveka.ratioobd`, Free).
   - Paste EN + RU store listing from `docs/store/metadata.md`, set Privacy Policy URL, complete Data Safety ("No data collected") and Content Rating.
   - Upload `app-release.aab` to a **Closed testing** track.
   - Opt in **at least 12 testers** and keep the closed test active for **14 consecutive days** (required for personal Play Console accounts created after Nov 2023).
   - Apply for Production access once the 14-day window completes.
