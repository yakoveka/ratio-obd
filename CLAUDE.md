# Ratio OBD — Agent Guide

Read-only OBD-II telemetry and plain-language diagnostics app for iOS and Android (Expo SDK 58, React Native, TypeScript strict).

v1 is free and fully offline: all data stays in local SQLite on the phone and exports via the native share sheet.

## Commands

```bash
npm test                     # Jest (jest-expo) unit + golden tests
npx tsc --noEmit             # TypeScript strict + noUncheckedIndexedAccess
npx expo start --dev-client  # Start Metro for dev client
npx expo run:ios --device    # Build and install on iPhone
npx expo run:android         # Build and install on Android
```

## Architecture

- `src/core/` — Pure TypeScript. Do not import React, BLE, SQLite, or `services/`. Tested with fakes and anonymized fixtures in `test/fixtures/`.
  - `src/core/elm/` — Read-only command whitelist (`whitelist.ts`) and per-ECU ISO-TP reply parser (`parser.ts`, 11-bit and 29-bit CAN).
  - `src/core/obd/` — PID registry, diagnostics (Modes 01/02/03/06/07/0A), offline SAE J2012 DTC descriptions (`dtc.ts`, `dtcData.json`), Mode 09 vehicle info, session init/probes, tiered polling scheduler, scan runner, glossary, error codes.
  - `src/core/analysis/` — Trip summaries, gear inference, gear fan geometry, trip prints, timelines, health checks, cross-trip trends.
  - `src/core/report/` — Scan report sections and standalone HTML renderer.
  - `src/core/vehicles/` — `generic.ts` (`VehicleProfile` + `GENERIC`), tuned model profiles (e.g. `gp5.ts`), and `registry.ts` (central profile registry + default fallback).
  - `src/core/i18n/` — Typed English (`en.ts`, `glossary.en.ts`) and Russian (`ru.ts`, `glossary.ru.ts`) texts + custom number/plural formatters.
- `src/services/` — Native edges only (BLE transport, SQLite database + migrations, trip lifecycle, trip/scan export).
- `src/hooks/` — Zustand stores bridging `services/` to React screens.
- `src/screens/` & `src/components/` — UI using the Ratio theme (`src/theme.ts`).

## Non-Negotiable Invariants

- **Read-only car communication:** Every command sent to the dongle must pass `validateCommand` in `src/core/elm/whitelist.ts`. Never write to the BLE characteristic from any other code path.
- **No vehicle hardcoding in `core/`:** Keep all model-specific data (protocols, headers, gears, ranges, notes, baselines) inside `src/core/vehicles/`.
- **Pure `src/core/`:** Never import React, `react-native`, `react-native-ble-plx`, `expo-sqlite`, or `src/services/` from `src/core/`.
- **i18n & number formatting:** Put all displayed UI text in both `src/core/i18n/en.ts` and `ru.ts`. Format displayed numbers with `m.num` (`M.num`), not `toFixed` or `toLocaleString`.
- **Units & timestamps:** Store OBD-II values in SI units (`°C`, `km/h`, `RPM` float) and timestamps in UTC ISO 8601.
- **Non-blocking JS thread:** Keep all BLE and SQLite operations async.
- **Append-only SQLite migrations:** Never edit a shipped entry in `MIGRATIONS` (`src/services/storage/Database.ts`).
- **No personal data in repo:** Never commit real VINs/chassis numbers, personal signing IDs (`appleTeamId`), or unredacted personal drive logs.
