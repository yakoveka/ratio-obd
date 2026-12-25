/**
 * Honda Fit Hybrid GP5 (2015, JDM): tuned vehicle profile. Data only.
 */

import type { VehicleProfile } from './generic';

const REFERENCE = 'Honda Fit Hybrid GP5 reference measurements';
const DRIVES = 'Honda Fit Hybrid GP5 reference drives';

/** GP5: ISO 15765-4 CAN 29-bit 500 kbps, engine ECU 0E and hybrid ECU 05, measured gears, Mode 22 reads on 05. */
export const GP5: VehicleProfile = {
  id: 'gp5',
  name: 'Honda Fit Hybrid GP5',
  protocol: '7',
  broadcastHeader: 'ATSHDB33F1',
  ecus: [
    { address: '0E', role: { en: 'engine', ru: 'двигатель' }, header: 'ATSHDA0EF1' },
    { address: '05', role: { en: 'hybrid', ru: 'гибридная система' }, header: 'ATSHDA05F1' },
  ],
  // Measured gear steps; gear numbers inferred, 1st extrapolated.
  gears: [
    { gear: 1, rpmPerKmh: 122 },
    { gear: 2, rpmPerKmh: 90 },
    { gear: 3, rpmPerKmh: 66.5 },
    { gear: 4, rpmPerKmh: 48.9 },
    { gear: 5, rpmPerKmh: 35.8 },
    { gear: 6, rpmPerKmh: 26.7 },
    { gear: 7, rpmPerKmh: 19.7 },
  ],
  // Confirmed Mode 22 bytes on hybrid ECU 05.
  mode22: [
    {
      ecu: '05',
      header: 'ATSHDBEFF1',
      command: '222012',
      fields: [{ name: 'battery_charge', unit: '%', offset: 5, add: 0 }],
    },
    {
      ecu: '05',
      header: 'ATSHDBEFF1',
      command: '222001',
      fields: [
        { name: 'engine_coolant', unit: '°C', offset: 11, add: -40 },
        { name: 'cabin_temp', unit: '°C', offset: 25, add: 0 },
        { name: 'outside_temp', unit: '°C', offset: 26, add: 0 },
      ],
    },
  ],
  ranges: {
    coolant_temp: { min: 73, max: 85, source: `${REFERENCE}: warm engine` },
    ltft_b1: { min: -0.78, max: 1.56, source: DRIVES },
    module_voltage: { min: 12.7, max: 14.52, source: `${REFERENCE}: in READY` },
    hv_battery_charge: { min: 21, max: 93, source: `${REFERENCE}: PID 5B` },
    rpm: { min: 0, max: 4051, source: `${DRIVES}; 0 = engine off` },
    speed: { min: 0, max: 75, source: DRIVES },
    stft_b1: { min: -7.8, max: 7.8, source: `${DRIVES}: engine on, 98% of samples` },
    intake_air_temp: { min: 15, max: 48, source: DRIVES },
    catalyst_temp_b1s1: { min: 12, max: 720, source: `${DRIVES}: cold start to hardest pull` },
    baro: { min: 93, max: 96, source: `${DRIVES}: mid-altitude (~450 m)` },
    map: { min: 15, max: 96, source: DRIVES },
    timing_advance: { min: -28.5, max: 40.5, source: DRIVES },
    maf: { min: 0, max: 36, source: DRIVES },
    o2s1_lambda: { min: 0.77, max: 2, source: `${DRIVES}; 2.0 = engine off or fuel cut` },
    commanded_lambda: { min: 0.91, max: 2, source: `${DRIVES}; 2.0 = engine off or fuel cut` },
    throttle: { min: 12.2, max: 45.9, source: DRIVES },
    relative_throttle: { min: 0.8, max: 38.4, source: DRIVES },
    abs_throttle_b: { min: 29.8, max: 50.2, source: DRIVES },
    commanded_throttle: { min: 1.2, max: 36.9, source: DRIVES },
    pedal_d: { min: 19.6, max: 58.4, source: DRIVES },
    pedal_e: { min: 9.4, max: 28.6, source: DRIVES },
  },
  // PID 43 occasionally returns 3000–4500 % for single samples; filter values above 100 %.
  plausibleMax: { absolute_load: 100 },
  notes: {
    rpm: [
      {
        text: {
          en: 'Reads 0 whenever the car drives on electric. The engine starts and stops dozens of times per trip (58–124 times in reference drives).',
          ru: 'Показывает 0 всегда, когда машина едет на электротяге. Двигатель запускается и останавливается десятки раз за поездку (58–124 раза в эталонных поездках).',
        },
        basis: 'measured',
        source: REFERENCE,
      },
    ],
    gear: [
      {
        text: {
          en: 'Worked out from rpm ÷ speed and the gear steps measured on this model, not read from the gearbox. 1st is an estimate. During a gear change or a slipping clutch it shows the nearest gear.',
          ru: 'Вычислена по отношению оборотов к скорости и ступеням передач, измеренным на этой модели, а не прочитана из коробки. 1-я передача оценена приблизительно. Во время переключения или при пробуксовке сцепления показывает ближайшую передачу.',
        },
        basis: 'measured',
        source: `${REFERENCE}: measured gear steps`,
      },
    ],
    engine_on: [
      {
        text: {
          en: 'The engine ran 38–57% of the time in reference drives; the rest was electric or standing.',
          ru: 'В эталонных поездках двигатель работал 38–57% времени; остальное время машина ехала на электротяге или стояла.',
        },
        basis: 'measured',
        source: REFERENCE,
      },
    ],
    coolant_temp: [
      {
        text: {
          en: 'From a cold 12 °C it reached 80 °C after about 7 minutes of engine running (10 minutes on the clock). Judge warm-up by engine time, not trip time: the car drives a lot on electric, and the coolant can even cool a little then.',
          ru: 'С холодных 12 °C дошла до 80 °C примерно за 7 минут работы двигателя (10 минут по часам). Судите о прогреве по времени работы двигателя, а не по времени поездки: машина много едет на электротяге, и антифриз при этом может даже немного остыть.',
        },
        basis: 'measured',
        source: `${REFERENCE}: cold start`,
      },
    ],
    module_voltage: [
      {
        text: {
          en: 'Shows 14.2–14.5 V in READY even with the engine off: a converter fed by the hybrid battery charges the 12V side, so this says nothing about an alternator. With the ignition on but not READY it read about 12.0 V.',
          ru: 'В READY показывает 14,2–14,5 В даже при выключенном двигателе: сеть 12 В заряжает преобразователь, который питается от гибридной батареи, поэтому о генераторе это ничего не говорит. При включённом зажигании, но не в READY, было около 12,0 В.',
        },
        basis: 'measured',
        source: REFERENCE,
      },
      {
        text: {
          en: 'On one drive it stepped down from 14.4 to 12.7–13.8 V halfway and stayed there. Most likely the converter lowering its voltage once the 12V battery is full. Not confirmed for this model; a fault is not ruled out.',
          ru: 'В одной поездке на полпути снизилось с 14,4 до 12,7–13,8 В и осталось там. Скорее всего, преобразователь снижает напряжение, когда аккумулятор 12 В полон. Для этой модели не подтверждено; неисправность не исключена.',
        },
        basis: 'hypothesis',
        source: `${REFERENCE}: voltage step-down observation`,
      },
    ],
    hv_battery_charge: [
      {
        text: {
          en: 'This is NOT the battery charge the car shows. It reached 90% and more while the car’s own display never goes above about 60%. What exactly it measures is unknown.',
          ru: 'Это НЕ тот заряд батареи, который показывает машина. Значение доходило до 90% и выше, а экран самой машины никогда не показывает больше примерно 60%. Что именно оно измеряет, неизвестно.',
        },
        basis: 'measured',
        source: REFERENCE,
      },
    ],
    battery_charge: [
      {
        text: {
          en: 'The charge the car’s own display shows. Read as 33–55% while parked; the dashboard display stays under about 60%.',
          ru: 'Заряд, который показывает экран самой машины. На стоянке читалось 33–55%; экран панели не показывает больше примерно 60%.',
        },
        basis: 'measured',
        source: `${REFERENCE}: Mode 22 reads`,
      },
    ],
    run_time: [
      {
        text: {
          en: 'Counts from pressing POWER to READY, not from the engine starting. The engine may not run at all for the first minutes.',
          ru: 'Отсчёт идёт с нажатия POWER до READY, а не с запуска двигателя. Первые минуты двигатель может вообще не работать.',
        },
        basis: 'measured',
        source: REFERENCE,
      },
    ],
    o2s1_lambda: [
      {
        text: {
          en: 'Reads 2.0 whenever the engine is off or cutting fuel while coasting. That is the end of the scale, not a lean engine. With the engine pulling it sits near 1.0.',
          ru: 'Показывает 2,0 всегда, когда двигатель выключен или отсекает топливо накатом. Это конец шкалы, а не бедная смесь. Когда двигатель тянет, держится около 1,0.',
        },
        basis: 'measured',
        source: REFERENCE,
      },
    ],
    commanded_lambda: [
      {
        text: {
          en: 'Reads 2.0 whenever the engine is off or cutting fuel while coasting. That is the end of the scale, not a request for a lean mix.',
          ru: 'Показывает 2,0 всегда, когда двигатель выключен или отсекает топливо накатом. Это конец шкалы, а не запрос бедной смеси.',
        },
        basis: 'measured',
        source: REFERENCE,
      },
    ],
    ltft_b1: [
      {
        text: {
          en: 'If this drifted below about −8% over weeks, fuel might be getting into the engine oil. The idea comes from other Honda engines and the −8% has no source for this one; an oil analysis would settle it.',
          ru: 'Если бы коррекция за недели ушла ниже примерно −8%, топливо, возможно, попадало бы в моторное масло. Идея взята с других двигателей Honda, и у −8% нет источника для этого двигателя; точный ответ дал бы анализ масла.',
        },
        basis: 'hypothesis',
        source: 'Honda direct-injection / hybrid oil-dilution hypothesis',
      },
    ],
    stft_b1: [
      {
        text: {
          en: 'Single samples up to +37.5% show up just as the engine starts or right before it cuts fuel: a moment of change, not a fault.',
          ru: 'Одиночные показания до +37,5% появляются в момент запуска двигателя или прямо перед отсечкой топлива: это смена режима, а не неисправность.',
        },
        basis: 'measured',
        source: REFERENCE,
      },
    ],
    absolute_load: [
      {
        text: {
          en: 'Now and then a single sample reads thousands of %. That is an ECU glitch; the app hides values above 100%.',
          ru: 'Изредка одиночное показание доходит до тысяч %. Это сбой блока управления; приложение скрывает значения выше 100%.',
        },
        basis: 'measured',
        source: REFERENCE,
      },
    ],
    distance_since_clear: [
      {
        text: {
          en: 'Each computer keeps its own count; they can differ if one unit was cleared or updated separately. It counts whole kilometres.',
          ru: 'У каждого блока управления свой счётчик; значения могут различаться, если один из блоков сбрасывали или обновляли отдельно. Считает целыми километрами.',
        },
        basis: 'measured',
        source: REFERENCE,
      },
    ],
    fuel_system1_status: [
      {
        text: {
          en: 'Seen 0 (engine off), 1 (warming up), 2 (normal running) and 4 (fuel cut while coasting).',
          ru: 'Встречались 0 (двигатель выключен), 1 (прогрев), 2 (обычная работа) и 4 (отсечка топлива накатом).',
        },
        basis: 'measured',
        source: DRIVES,
      },
    ],
    pedal_d: [
      {
        text: {
          en: 'Never reads 0: with the foot off the pedal it shows about 20%. That is the sensor’s resting point.',
          ru: 'Никогда не показывает 0: с отпущенной педалью около 20%. Это точка покоя датчика.',
        },
        basis: 'measured',
        source: DRIVES,
      },
    ],
    pedal_e: [
      {
        text: {
          en: 'Never reads 0: with the foot off the pedal it shows about 9%. That is the sensor’s resting point.',
          ru: 'Никогда не показывает 0: с отпущенной педалью около 9%. Это точка покоя датчика.',
        },
        basis: 'measured',
        source: DRIVES,
      },
    ],
    engine_coolant: [
      {
        text: {
          en: 'The same coolant temperature, read from the hybrid computer. It followed the standard coolant reading from 54 to 66 °C.',
          ru: 'Та же температура антифриза, прочитанная из блока гибридной системы. Следовала за стандартным показанием от 54 до 66 °C.',
        },
        basis: 'measured',
        source: `${REFERENCE}: Mode 22 reads`,
      },
    ],
    cabin_temp: [
      {
        text: {
          en: 'Read from the hybrid computer; checked only with the car parked.',
          ru: 'Читается из блока гибридной системы; проверено только на стоянке.',
        },
        basis: 'measured',
        source: `${REFERENCE}: Mode 22 reads`,
      },
    ],
    outside_temp: [
      {
        text: {
          en: 'Read from the hybrid computer; checked only with the car parked.',
          ru: 'Читается из блока гибридной системы; проверено только на стоянке.',
        },
        basis: 'measured',
        source: `${REFERENCE}: Mode 22 reads`,
      },
    ],
  },
  health: {
    warmup: {
      targetC: 80,
      engineS: 408,
      startC: 12,
      source: `${REFERENCE}: cold start, 80 °C after 6.8 engine minutes`,
    },
    chargingV: { value: 14, source: `${REFERENCE}: 14.24–14.52 V in READY` },
    misfireLastCycleMax: {
      value: 4,
      source: `${REFERENCE}: Mode 06 A2–A5 last-cycle counts (SAE J1979 reading)`,
    },
    distanceSinceClear: null,
  },
};
