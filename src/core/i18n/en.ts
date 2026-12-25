/**
 * Every English text the app shows, except the car facts in the vehicle profile.
 *
 * Texts with values are functions. They get numbers already formatted as strings, except counts and whole limits.
 */

import { faultMessage } from '../obd/fault';
import { numberFormat } from './format';
import { GLOSSARY_EN } from './glossary.en';
import type { Language } from './language';

const ORDINALS: Readonly<Record<number, string>> = { 1: '1st', 2: '2nd', 3: '3rd' };

const COOLANT_NOT_READ = 'Coolant was not read';

const EN_NUM = numberFormat('en');

const formatBytesEn = (bytes: number): string => {
  if (bytes < 1024) return '< 1 KB';
  if (bytes < 1024 * 1024) return `${EN_NUM.grouped(Math.round(bytes / 1024))} KB`;
  return `${EN_NUM.fixed(bytes / (1024 * 1024), 1)} MB`;
};

/** The English texts. */
export const EN = {
  lang: 'en' as Language,

  /** How numbers are written. */
  num: EN_NUM,

  /** Month names as they stand after a day number. */
  months: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],

  /** A unit as `PIDS` and the vehicle profile name it, in the reader's spelling. */
  unit: (unit: string): string => unit,

  gear: {
    none: 'No gear',
    electric: 'Electric',
    ordinal: (gear: number): string => ORDINALS[gear] ?? `${gear}th`,
  },

  /** Where a claim comes from: the same words in the glossary and the health checks. */
  basis: {
    measured: 'On this car',
    textbook: 'Textbook',
    standard: 'Standard',
    hypothesis: 'Hypothesis',
  },

  /** What went wrong with the connection, a scan or the recording. English shows the `raw.log` wording. */
  fault: faultMessage,

  tabs: {
    connect: 'Connect',
    dashboard: 'Dashboard',
    trips: 'Trips',
    health: 'Health',
    scan: 'Scan',
    settings: 'Settings',
  },

  connect: {
    status: {
      connecting: 'Connecting…',
      live: 'Live',
      reconnecting: (count: number): string => `Reconnecting… (${count})`,
      stopped: 'Disconnected',
      error: 'Connection failed',
      idle: 'Not connected',
    },
    recording: 'Recording trip',
    reconnects: (count: number, last: string): string => `${count} reconnect(s), last: ${last}`,
    firstValue: (seconds: string): string => `First value after ${seconds} s`,
    rate: (perSecond: string, gapS: string): string => `${perSecond} rpm readings a second, longest gap ${gapS} s`,
    connect: 'Connect',
    disconnect: 'Disconnect',
    adapter: (name: string): string => `Adapter: ${name}`,
    noAdapter: 'No adapter selected',
    changeAdapter: 'Change',
    chooseAdapter: 'Choose adapter',
    vehicle: (name: string): string => `Vehicle: ${name}`,
    changeVehicle: 'Change',
    supported: (count: number): string => `${count} supported values`,
    readAbove: 'Every value it supports is read from the ECU above',
  },

  adapterPicker: {
    title: 'Choose OBD-II adapter',
    scanning: 'Scanning for Bluetooth devices…',
    scanDone: 'Scan finished.',
    scanAgain: 'Scan again',
    empty: 'No Bluetooth devices found. Check that the adapter is plugged in and ignition is on.',
    obdBadge: 'OBD-II',
    signal: (dbm: string): string => `${dbm} dBm`,
    close: 'Close',
  },

  vehiclePicker: {
    title: 'Choose vehicle profile',
    subtitle: 'Auto-detect works for any OBD-II car. A tuned profile adds measured gears, ranges, and baselines.',
    genericBadge: 'Any OBD-II car',
    tunedBadge: 'Tuned profile',
    busyHint: 'Disconnect and wait for any scan to finish before switching.',
    close: 'Close',
  },

  dashboard: {
    status: {
      idle: 'Not connected. Connect on the Connect tab.',
      connecting: 'Connecting…',
      reconnecting: 'Reconnecting. Showing the last values.',
      stopped: 'Disconnected. Showing the last values.',
      error: 'Connection failed. Try again on the Connect tab.',
    },
    chart: 'Gear chart',
    noData: 'No data',
    engineRunning: 'Engine running',
    engineOff: 'Engine off',
    notRead: 'Not read yet',
    coolant: 'Coolant',
    battery: 'Battery',
    voltage: '12V',
  },

  glossarySheet: {
    missing: 'No explanation yet.',
    normal: 'What is normal',
    noRange: 'No range known yet.',
    outside: 'If it leaves that range',
    close: 'Close',
  },

  glossary: GLOSSARY_EN,

  /** `unit` is empty for a value without one. */
  seenRange: (min: string, max: string, unit: string): string =>
    `Seen on this car: ${min} to ${max}${unit === '' ? '' : ' ' + unit}`,

  trips: {
    title: 'Trips',
    recording: 'Recording…',
    minutes: (count: number): string => `${count} min`,
    subtitle: (duration: string, enginePct: number): string => `${duration}, engine on ${enginePct}%`,
    readings: (count: number): string => `${count} readings`,
    noReadings: 'No readings',
    noSummary: 'No summary yet',
    electric: (pct: number): string => `Electric ${pct}% of the time moving`,
    engineTransitions: (count: number): string => `${count} engine starts and stops`,
    neverWarm: (threshold: string): string => `Coolant never reached ${threshold}`,
    warmup: (target: string, engineMin: string, clockMin: string): string =>
      `${target} after ${engineMin} engine min (${clockMin} total)`,
    noGearPeaks: 'Gear peaks: none',
    gearPeaks: (peaks: readonly string[]): string => `Gear peaks: ${peaks.join(', ')} rpm per km/h`,
    distanceCounter: (distance: string): string => `Distance counter (PID 31): ${distance}`,
    loadingReplay: 'Loading the replay…',
    tooShort: 'Too few readings to replay',
    share: 'Share trip',
    delete: 'Delete trip',
    deleteTitle: 'Delete trip?',
    deleteConfirm: (date: string): string => `Delete the trip from ${date}? This cannot be undone.`,
    cancel: 'Cancel',
    deleteAction: 'Delete',
    loading: 'Loading trips…',
    empty: 'No trips yet. Connect on the Connect tab to record one.',
  },

  replay: {
    hint: 'Play the trip, or drag along the charts to look at one moment.',
    nothingRead: 'nothing was read here',
    coolant: (temp: string): string => `coolant ${temp}`,
    voltage: (volts: string): string => `12V ${volts} V`,
    play: 'Play',
    pause: 'Pause',
    rate: (rate: number): string => `${rate} times speed`,
  },

  tripCharts: {
    states: { engine: 'Engine', electric: 'Electric', stopped: 'Stopped' },
    minutes: (count: number): string => `${count} min`,
    notRead: 'not read',
    voltRange: (min: string, max: string): string => `${min} to ${max} V`,
    voltage: (range: string): string => `12V, ${range}`,
    summary: (states: readonly string[], range: string): string => `Trip over time. ${states.join(', ')}. 12V ${range}.`,
  },

  healthScreen: {
    title: 'Health',
    empty: 'No ended trip yet. Record a trip on the Connect tab.',
    lastTrip: (date: string): string => `Last trip: ${date}`,
    status: { green: 'OK', watch: 'Watch', unknown: 'Unknown' },
    footer:
      'Watch means worth a look, not a fault. No check here raises an alarm: none of these limits is proven for this car yet.',
  },

  trends: {
    title: 'Trends',
    older: 'Older',
    newer: 'Newer',
    olderTrip: 'Older trip',
    newerTrip: 'Newer trip',
    needsTwo: 'Needs two trips to compare',
    chart: (title: string, trips: number): string => `${title}, ${trips} trips`,
    ltft: {
      title: 'Long-term fuel trim',
      notRead: 'Not read, or the engine did not run',
      range: (min: string, max: string): string => `${min} to ${max}%`,
      note: 'Lowest to highest on each trip. Within about ±10% is usual.',
      oil: (limitPct: number): string => `−${limitPct}%: fuel in oil? Unconfirmed`,
    },
    misfires: {
      title: 'Misfire counts',
      notRead: 'Not read',
      byCylinder: (counts: string): string => `${counts} by cylinder`,
      note: 'Lowest to highest cylinder. Read at the start of each trip, so it counts the drive before it.',
    },
    warmup: {
      title: (target: string): string => `Warm-up to ${target}`,
      notCold: 'Not a cold start',
      never: (target: string, start: string): string => `Never reached ${target}, from ${start}`,
      took: (minutes: string, start: string): string => `${minutes} min of engine running, from ${start}`,
      note: (cold: string, target: string): string =>
        `Engine-running minutes, for starts at ${cold} or colder. A ring means the trip ended before ${target}.`,
      baseline: (minutes: string, start: string): string => `${minutes} min from ${start}`,
    },
  },

  /** The eight health checks: labels, verdict lines, and sources that name a standard. */
  health: {
    engineNeverRan: 'The engine did not run on this trip',
    faults: {
      label: 'Warning light and fault codes',
      source: 'SAE J1979: PID 01 and Modes 03/07/0A',
      notRead: 'Faults were not read on this trip',
      kinds: { stored: 'stored', pending: 'pending', permanent: 'permanent' },
      missing: (ecu: string, reported: number, listed: number): string =>
        `${ecu} reports ${reported} stored codes but the code list returned ${listed}`,
      lightOn: 'Warning light on. ',
      codes: (codes: readonly string[]): string => `Codes: ${codes.join('; ')}`,
      noCodes: 'No codes stored',
      scanAgain: (missing: readonly string[]): string => `. ${missing.join('; ')}: scan again`,
      ok: (ecus: readonly string[]): string => `Warning light off, no codes on ${ecus.join(', ')}`,
    },
    readiness: {
      label: 'Readiness monitors',
      source: 'SAE J1979: PID 01',
      notRead: 'Readiness was not read on this trip',
      /** A monitor's name in `Diagnostics`, as shown in the lines below. */
      monitor: (name: string): string => name,
      complete: (counts: readonly string[]): string => `All available monitors complete: ${counts.join(', ')}`,
      incomplete: (monitors: readonly string[]): string =>
        `Not complete: ${monitors.join(', ')}. Normal for a while after codes are cleared or the 12V battery is disconnected`,
    },
    ltft: {
      label: 'Long-term fuel trim',
      source: 'General OBD-II rule: within about ±10% is usual',
      notRead: 'Fuel trim was not read (the engine may not have run)',
      range: (min: string, max: string): string => `${min} to ${max}% on this trip (usual: within ±10%)`,
      oil: '. Below −8%: an unconfirmed idea links that to fuel in the oil',
    },
    warmup: {
      label: 'Warm-up time',
      noBaseline: 'No warm-up baseline for this car',
      notRead: COOLANT_NOT_READ,
      startedWarm: (start: string, coldLimit: string): string =>
        `Started warm (${start}); needs a start below ${coldLimit}`,
      reached: (target: string, minutes: string, usualMinutes: string, usualStart: string): string =>
        `${target} after ${minutes} min of engine running (this car: ${usualMinutes} min from ${usualStart})`,
      never: (target: string, minutes: string): string => `Never reached ${target} in ${minutes} min of engine running`,
      tooShort: (target: string): string => `Trip too short to reach ${target}`,
    },
    coolant: {
      label: 'Warm coolant temperature',
      noRange: 'No coolant range for this car',
      notRead: COOLANT_NOT_READ,
      neverWarm: (peak: string): string => `The engine never got warm (peak ${peak})`,
      above: (peak: string, max: string): string =>
        `Peak ${peak}, above the ${max} this car has shown so far`,
      ok: (peak: string, min: string, max: string, unit: string): string =>
        `Peak ${peak} (this car runs ${min}–${max} ${unit} warm)`,
    },
    voltage: {
      label: '12V behaviour',
      noBaseline: 'No 12V baseline for this car',
      notRead: '12V was not read',
      neverReady:
        'The car was never READY on this trip (run time stayed at 0 s); the 12V converter only charges in READY',
      neverCharged: (volts: string): string => `Never reached ${volts} V; this car shows 14.2–14.5 V whenever it is READY`,
      ok: (low: string, high: string): string => `Held ${low}–${high} V in READY`,
      belowSeen: (low: string, floor: string): string =>
        `Fell to ${low} V in READY, below anything seen on this car (${floor} V)`,
      steppedDown: (low: string): string =>
        `Stepped down to ${low} V mid-trip. Likely the converter easing off once the 12V battery is full; unconfirmed, a fault is not ruled out`,
    },
    misfire: {
      label: 'Misfire counters',
      noBaseline: 'No misfire baseline for this car',
      notRead: 'Misfire counters were not read',
      above: (counts: string, max: number): string =>
        `Last cycle per cylinder: ${counts}; above the ${max} seen on this car`,
      ok: (counts: string, max: number): string => `Last cycle per cylinder: ${counts} (this car: up to ${max})`,
    },
    distance: {
      label: 'Distance since codes cleared',
      source: 'Previous trips on this device',
      notRead: 'Distance since codes cleared was not read',
      value: (ecu: string, distance: string): string => `${ecu} ${distance}`,
      noBaseline: (values: string): string => `${values}; no earlier trip to compare yet`,
      lower: (values: string, previous: string, unit: string): string =>
        `${values}; lower than previous high (${previous} ${unit}): codes were cleared or the computer updated since`,
      ok: (values: string, previous: string, unit: string): string =>
        `${values} (previous high: ${previous} ${unit})`,
    },
  },

  scanScreen: {
    title: 'Scan report',
    intro:
      'Car in READY, dongle plugged in. Reads faults, readiness and key values in a few seconds. Nothing is written to the car.',
    run: 'Run scan',
    scanning: 'Scanning…',
    busy: 'Disconnect on the Connect tab first: the dongle takes one connection.',
    share: 'Share report',
    shareDialog: 'Share scan report',
    footer: (readAt: string): string => `What was read on ${readAt}. Not an assessment of the car's condition.`,
  },

  /** The scan report. It is read without the app, so no text here may point at the app's screens. */
  report: {
    ecu: (ecu: string): string => `ECU ${ecu}`,
    notReported: 'not reported',
    scan: { title: 'Scan', readAt: 'Read at', profile: 'Vehicle profile' },
    ecus: {
      title: 'Control units that answered',
      supported: (count: number): string => `${count} supported values`,
    },
    faults: {
      title: 'Warning light and fault codes',
      none: 'none',
      on: 'on',
      off: 'off',
      incomplete: (codes: string, reported: number): string =>
        `${codes} (the unit reports ${reported}; the list came back incomplete)`,
      line: (light: string, stored: string, pending: string, permanent: string): string =>
        `Warning light ${light} · stored: ${stored} · pending: ${pending} · permanent: ${permanent}`,
      freezeFrame: (code: string): string => `Freeze frame for ${code}`,
    },
    readiness: {
      title: 'Readiness monitors',
      note: 'Clearing codes resets monitors to incomplete. Incomplete monitors together with a short distance since codes cleared suggest a recent clear.',
      /** A monitor's name in `Diagnostics`, as shown in the line below. */
      monitor: (name: string): string => name.replaceAll('_', ' '),
      line: (complete: number, available: number, incomplete: readonly string[]): string =>
        `${complete} of ${available} available monitors complete${
          incomplete.length === 0 ? '' : `; incomplete: ${incomplete.join(', ')}`
        }`,
    },
    distance: {
      title: 'Distance since codes cleared',
      note: 'Each control unit keeps its own counter. A low number means codes were cleared or the unit was reflashed recently.',
      missing: 'Not reported',
    },
    values: {
      title: 'Values at the time of the scan',
      note: 'One reading each, at the time of the scan.',
      label: (label: string, ecu: string): string => `${label} (ECU ${ecu})`,
    },
    battery: {
      title: 'Hybrid battery charge',
      label: 'Battery charge',
      value: 'not read yet',
      note: 'Read with a manufacturer request the app does not send yet. The PID 5B value above is not the charge the car displays.',
    },
    info: {
      title: 'Vehicle information stored in the control units',
      note: 'Stored in each control unit. Units can be replaced with ones from another car, so compare these with the car’s papers before treating them as the car’s identity.',
      chassis: (ecu: string): string => `Chassis number stored in ECU ${ecu}`,
      calibration: (ecu: string): string => `Calibration IDs, ECU ${ecu}`,
      name: (ecu: string): string => `Name of ECU ${ecu}`,
      missing: 'Not reported',
      missingValue: 'No control unit answered the vehicle information request (Mode 09).',
    },
    heading: 'OBD-II scan',
    documentTitle: (date: string): string => `OBD-II scan ${date}`,
    footer: (date: string): string =>
      `This report lists what the car's control units reported on ${date}. It is not an assessment of the car's condition. Read-only scan by Ratio OBD; nothing was written to the car.`,
  },

  dtc: {
    system: {
      powertrain: 'powertrain',
      chassis: 'chassis',
      body: 'body',
      network: 'network',
    },
    manufacturer: (system: string): string => `Manufacturer-specific ${system} code`,
    unknownGeneric: (system: string): string => `Unknown generic ${system} code`,
    unknown: 'Unknown fault code',
  },

  settings: {
    title: 'Settings',
    sections: {
      vehicle: 'Vehicle',
      adapter: 'OBD-II adapter',
      display: 'Display',
      storage: 'Storage',
      demo: 'Demo data',
      about: 'About',
    },
    vehicle: {
      change: 'Change',
      busyHint: 'Disconnect and wait for any scan to finish before switching.',
    },
    adapter: {
      none: 'No adapter selected',
      choose: 'Choose adapter',
      change: 'Change',
      forget: 'Forget',
      busyHint: 'Disconnect and wait for any scan to finish to change adapter.',
    },
    units: {
      label: 'Units',
      metric: 'Metric',
      metricDetail: 'km/h, km, °C',
      imperial: 'Imperial',
      imperialDetail: 'mph, mi, °F',
      note: 'Recorded trips and CSV exports always stay in metric (SI) units.',
    },
    language: {
      label: 'Language',
      current: 'English',
      openSystem: 'System settings',
      note: 'Ratio OBD follows the app language set in your device settings.',
    },
    storage: {
      loading: 'Calculating…',
      empty: 'No trips stored',
      summary: (trips: number, approxBytes: number): string =>
        `${trips} ${trips === 1 ? 'trip' : 'trips'} · ${formatBytesEn(approxBytes)}`,
      deleteAll: 'Delete all trips',
      deleteAllTitle: 'Delete all trips?',
      deleteAllConfirm: (trips: number): string =>
        `Delete all ${trips} ${trips === 1 ? 'trip' : 'trips'} and recorded readings? Your adapter, vehicle profile, and unit settings will stay.`,
      cancel: 'Cancel',
      deleteAllAction: 'Delete all',
      busyHint: 'Disconnect and wait for any scan to finish before deleting trips.',
    },
    about: {
      version: (version: string): string => `Ratio OBD v${version}`,
      readOnlyTitle: 'Read-only by design',
      readOnlyBody:
        'Every command passes a strict read-only whitelist. Ratio OBD never writes to the car, clears fault codes, or changes control-unit settings.',
      privacyTitle: 'Offline and private',
      privacyBody:
        'All trips and diagnostics stay in local storage on your phone. No accounts, analytics, or network requests.',
      privacyLink: 'Privacy policy',
      linkFailed: 'Could not open link.',
    },
  },

  demo: {
    tryButton: 'Try demo data',
    loadButton: 'Load demo data',
    clearButton: 'Clear demo data',
    clearShort: 'Clear',
    badge: 'Sample',
    banner: 'Sample data — not from your car',
    scanBanner: 'Sample scan — not from your car',
    settingsDescription:
      'Load synthetic sample trips and a scan report to explore Trips, Health, Trends, and Scan without an OBD-II adapter.',
    settingsLoaded: 'Sample data is loaded. Clearing it does not affect your real trips.',
    busyHint: 'Disconnect and wait for any scan to finish first.',
  },
};

/** Every text of one language. A language that misses one does not compile. */
export type Messages = typeof EN;
