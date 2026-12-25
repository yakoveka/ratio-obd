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

/** The English texts. */
export const EN = {
  lang: 'en' as Language,

  /** How numbers are written. */
  num: numberFormat('en'),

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
    distance: (km: string): string => `${km} km`,
    subtitle: (duration: string, enginePct: number): string => `${duration}, engine on ${enginePct}%`,
    readings: (count: number): string => `${count} readings`,
    noReadings: 'No readings',
    noSummary: 'No summary yet',
    electric: (pct: number): string => `Electric ${pct}% of the time moving`,
    engineTransitions: (count: number): string => `${count} engine starts and stops`,
    neverWarm: 'Coolant never reached 60 °C',
    warmup: (targetC: number, engineMin: string, clockMin: string): string =>
      `${targetC} °C after ${engineMin} engine min (${clockMin} total)`,
    noGearPeaks: 'Gear peaks: none',
    gearPeaks: (peaks: readonly string[]): string => `Gear peaks: ${peaks.join(', ')} rpm per km/h`,
    distanceCounter: (km: string): string => `Distance counter (PID 31): ${km} km`,
    loadingReplay: 'Loading the replay…',
    tooShort: 'Too few readings to replay',
    share: 'Share trip',
    loading: 'Loading trips…',
    empty: 'No trips yet. Connect on the Connect tab to record one.',
  },

  replay: {
    hint: 'Play the trip, or drag along the charts to look at one moment.',
    nothingRead: 'nothing was read here',
    coolant: (celsius: number): string => `coolant ${celsius} °C`,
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
      title: (targetC: number): string => `Warm-up to ${targetC} °C`,
      notCold: 'Not a cold start',
      never: (targetC: number, startC: string): string => `Never reached ${targetC} °C, from ${startC} °C`,
      took: (minutes: string, startC: string): string => `${minutes} min of engine running, from ${startC} °C`,
      note: (coldC: number, targetC: number): string =>
        `Engine-running minutes, for starts at ${coldC} °C or colder. A ring means the trip ended before ${targetC} °C.`,
      baseline: (minutes: string, startC: number): string => `${minutes} min from ${startC} °C`,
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
      codes: (codes: readonly string[]): string => `Codes: ${codes.join(', ')}`,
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
      startedWarm: (startC: string): string => `Started warm (${startC} °C); needs a start below 25 °C`,
      reached: (targetC: number, minutes: string, usualMinutes: string, usualStartC: number): string =>
        `${targetC} °C after ${minutes} min of engine running (this car: ${usualMinutes} min from ${usualStartC} °C)`,
      never: (targetC: number, minutes: string): string => `Never reached ${targetC} °C in ${minutes} min of engine running`,
      tooShort: (targetC: number): string => `Trip too short to reach ${targetC} °C`,
    },
    coolant: {
      label: 'Warm coolant temperature',
      noRange: 'No coolant range for this car',
      notRead: COOLANT_NOT_READ,
      neverWarm: (peakC: string): string => `The engine never got warm (peak ${peakC} °C)`,
      above: (peakC: number, maxC: number): string =>
        `Peak ${peakC} °C, above the ${maxC} °C this car has shown so far`,
      ok: (peakC: number, minC: number, maxC: number): string => `Peak ${peakC} °C (this car runs ${minC}–${maxC} °C warm)`,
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
      notRead: 'Distance since codes cleared was not read',
      value: (ecu: string, km: number): string => `${ecu} ${km} km`,
      noBaseline: (values: string): string => `${values}; no recorded count for this car to compare`,
      lower: (values: string, recorded: string): string =>
        `${values}; lower than recorded (${recorded} km): codes were cleared or the computer updated since`,
      ok: (values: string, recorded: string): string => `${values} (recorded: ${recorded} km)`,
      notPolled: (ecus: readonly string[]): string =>
        `. ${ecus.join(', ')} ${ecus.length === 1 ? 'is' : 'are'} not polled on trips; the Scan tab reads every ECU`,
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
      km: (km: number): string => `${km} km`,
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

  settings: {
    title: 'Settings',
    placeholder: 'Server URL and polling configuration will appear here',
  },
};

/** Every text of one language. A language that misses one does not compile. */
export type Messages = typeof EN;
