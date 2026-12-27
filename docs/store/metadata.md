# Ratio OBD — Store Listing Metadata (v1.0.0)

Ready-to-paste metadata for Apple App Store Connect and Google Play Console.

## Shared URLs & Settings

- **Bundle ID / Package:** `com.yakoveka.ratioobd`
- **Version:** `1.0.0` (iOS build `1`, Android `versionCode` `1`)
- **Price:** Free (no in-app purchases, no ads)
- **Primary Category:** Utilities (Apple) / Auto & Vehicles (Google Play)
- **Age Rating:** 4+ (Apple) / Everyone (Google Play)
- **Support URL:** `https://yakoveka.github.io/ratio-obd/`
- **Privacy Policy URL:** `https://yakoveka.github.io/ratio-obd/privacy`
- **Export Compliance (Apple):** `ITSAppUsesNonExemptEncryption = false` (set in `app.json`)
- **App Privacy (Apple) / Data Safety (Google Play):** Data Not Collected. No data linked to user, no tracking, no third-party analytics/crash/ad SDKs.

---

## English (en-US)

### App Name (≤30 chars)
```
Ratio OBD
```

### Apple Subtitle (≤30 chars)
```
Read-only OBD-II & trip logs
```

### Google Play Short Description (≤80 chars)
```
Read-only OBD-II scanner, trip replay, and plain-language diagnostics. Offline.
```

### Apple Promotional Text (≤170 chars)
```
Inspect your car in plain language with any BLE ELM327 adapter. Strictly read-only, 100% offline, with built-in demo trips to try right away.
```

### Apple Keywords (≤100 chars)
```
obd,obd2,elm327,car,scanner,diagnostics,dtc,telemetry,vgate,trip,logger,hybrid,bluetooth,ble
```

### Full Description (Apple & Google Play, ≤4000 chars)
```
Ratio OBD turns your BLE ELM327 adapter into a calm, read-only dashboard, trip recorder, and plain-language health checker.

BUILT FOR CLARITY, NOT RAW HEX
• Live Dashboard & Gear Fan: See speed, RPM, coolant temperature, 12V system voltage, and inferred gear / electric state at a glance. Tap any sensor to read a plain-language explanation in the built-in glossary.
• Trip Logging & Replay: Every drive is saved locally on your phone. Inspect synchronized engine/electric and 12V timeline charts, scrub through trips with interactive replay, or export raw CSV and diagnostic files via the system share sheet.
• Health Checks & Trends: Track fuel trims, misfire counts, and cold-start warm-up across trips. Every check states whether it is based on an OBD-II standard, measured data, or a hypothesis — no alarmist red warnings without context.
• One-Tap Scan Report: Read stored, pending, and permanent fault codes with offline SAE J2012 descriptions, readiness monitors, distance since codes cleared, and Mode 09 vehicle info. Share the result as a standalone HTML report.
• Generic OBD-II + Tuned Profiles: Works with standard 11-bit and 29-bit CAN vehicles out of the box, plus optional vehicle profiles (including Honda Fit Hybrid GP5) for tuned gear ratios and multi-ECU notes.

READ-ONLY BY CONSTRUCTION
Every command sent to your adapter passes a strict read-only whitelist before it can be written over Bluetooth. Ratio OBD never modifies vehicle settings and never clears fault codes.

100% OFFLINE & PRIVATE
• No account, no cloud sync, no analytics, no ads, no tracking.
• All trip logs and scan reports stay in local SQLite storage on your device.
• Delete any trip or clear all data in one tap.

TRY WITHOUT AN ADAPTER
Open Settings → Demo data to load bundled sample trips and a sample scan report so you can explore Trip Replay, Gear Fan, Health Trends, and Scan Reports before plugging into a car.

HARDWARE REQUIREMENT
Requires a genuine Bluetooth Low Energy (BLE) ELM327 OBD-II adapter (such as Vgate iCar Pro 2S BLE). Unbranded cheap ELM327 clones often return corrupted sensor data and are not recommended.
```

### What's New (v1.0.0)
```
Initial release of Ratio OBD: live read-only OBD-II dashboard, Gear Fan, local trip logging and replay, cross-trip health trends, offline SAE J2012 fault-code scan reports, and built-in demo mode.
```

---

## Russian (ru)

### App Name (≤30 chars)
```
Ratio OBD
```

### Apple Subtitle (≤30 chars)
```
OBD-II диагностика и поездки
```

### Google Play Short Description (≤80 chars)
```
OBD-II сканер только для чтения, запись поездок и понятная диагностика. Офлайн.
```

### Apple Promotional Text (≤170 chars)
```
Понятная диагностика авто через BLE-адаптер ELM327. Только чтение, полностью офлайн, со встроенными демо-поездками для знакомства без адаптера.
```

### Apple Keywords (≤100 chars)
```
obd,obd2,elm327,сканер,диагностика,авто,ошибки,dtc,телеметрия,vgate,поездки,гибрид,bluetooth
```

### Full Description (Apple & Google Play, ≤4000 chars)
```
Ratio OBD превращает BLE-адаптер ELM327 в спокойную приборную панель, журнал поездок и понятную диагностику автомобиля — строго в режиме чтения.

ПОНЯТНО, БЕЗ СЫРОГО HEX
• Панель приборов и веер передач: скорость, обороты, температура охлаждающей жидкости, напряжение 12В и расчётная передача / электрорежим на одном экране. Нажмите на любой датчик, чтобы прочитать объяснение в встроенном глоссарии.
• Запись и повтор поездок: каждая поездка сохраняется локально на телефоне. Просматривайте синхронные графики ДВС/электротяги и 12В, перематывайте поездку в режиме повтора и экспортируйте CSV и журналы через системное меню «Поделиться».
• Проверки состояния и тренды: отслеживайте топливные коррекции, пропуски зажигания и время прогрева между поездками. Каждая проверка явно указывает источник (стандарт, измерения или гипотеза) — без ложной паники.
• Отчёт диагностики в одно касание: активные, ожидающие и постоянные коды неисправностей с офлайн-описаниями SAE J2012, мониторы готовности, пробег после сброса ошибок и данные Mode 09. Отчётом можно поделиться как отдельным HTML-файлом.
• Стандартный OBD-II и профили моделей: работает со стандартными автомобилями CAN (11-бит и 29-бит) и включает профили для конкретных моделей (например, Honda Fit Hybrid GP5).

ТОЛЬКО ЧТЕНИЕ ПО КОНСТРУКЦИИ
Каждая команда, отправляемая в адаптер, проходит строгий белый список команд чтения перед отправкой по Bluetooth. Ratio OBD никогда не меняет настройки автомобиля и не сбрасывает ошибки.

100% ОФЛАЙН И ПРИВАТНО
• Без аккаунтов, облачной синхронизации, аналитики, рекламы и трекеров.
• Все поездки и отчёты хранятся только в локальной базе SQLite на вашем устройстве.
• Удаление отдельных поездок или всех данных — в одно касание.

ДЕМО-РЕЖИМ БЕЗ АДАПТЕРА
Откройте «Настройки» → «Демо-данные», чтобы загрузить примеры поездок и отчёт диагностики и изучить повтор поездок, веер передач, тренды и отчёт сканирования без подключения к автомобилю.

ТРЕБОВАНИЯ К ОБОРУДОВАНИЮ
Требуется качественный BLE-адаптер ELM327 OBD-II (например, Vgate iCar Pro 2S BLE). Дешёвые безымянные клоны ELM327 часто возвращают искажённые данные датчиков и не рекомендуются.
```

### What's New (v1.0.0)
```
Первый релиз Ratio OBD: приборная панель OBD-II только для чтения, веер передач, локальная запись и повтор поездок, тренды состояния, офлайн-описания кодов SAE J2012 и встроенный демо-режим.
```

---

## Apple App Review Notes (paste into App Store Connect)

```
Ratio OBD is a read-only OBD-II diagnostic and trip-logging app that communicates with an external Bluetooth Low Energy (BLE) ELM327 OBD-II adapter plugged into a vehicle's OBD-II port (e.g., Vgate iCar Pro 2S BLE).

1. Testing without hardware (Demo Mode):
The app includes a built-in Demo Mode so you can test all UI screens without a car or BLE adapter:
- Open the Settings tab → Demo data → tap "Load demo data" (or tap "Load demo data" from the empty state on Trips, Health, or Scan).
- Explore Trip History (tap a trip to view charts, interactive Gear Fan replay, and native share export), Health (checks and cross-trip trends), and Scan (offline SAE J2012 DTC descriptions and shareable HTML report).
- Demo data can be cleared anytime from Settings → Demo data → "Clear demo data".

2. Hardware demonstration video:
Because live BLE OBD-II telemetry requires a physical adapter and vehicle, here is an unlisted video demonstrating Ratio OBD connecting to a Vgate iCar Pro 2S BLE adapter in a vehicle and displaying live readings:
<PASTE_UNLISTED_YOUTUBE_URL_HERE>

3. Privacy & safety:
- No account or login is required.
- All data is stored locally in SQLite on the device; zero data is sent to any server.
- All ELM327 commands pass a strict read-only whitelist; the app never writes to vehicle ECUs or clears fault codes.
```
