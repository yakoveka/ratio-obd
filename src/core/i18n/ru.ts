/**
 * Every Russian text the app shows, except the car facts in the vehicle profile. Structure and rules: `en.ts`.
 *
 * The approved term list is on the APP-27 card. Keep the strength of every hedge: "unconfirmed" stays "не подтверждено".
 */

import type { Fault } from '../obd/fault';
import type { Messages } from './en';
import { numberFormat, pluralRu } from './format';
import { GLOSSARY_RU } from './glossary.ru';

const COOLANT_NOT_READ = 'Температура антифриза не прочитана';

const UNITS: Readonly<Record<string, string>> = {
  'km/h': 'км/ч',
  rpm: 'об/мин',
  km: 'км',
  V: 'В',
  kPa: 'кПа',
  'g/s': 'г/с',
  s: 'с',
  bitmask: '(маска)',
};

const MONITORS: Readonly<Record<string, string>> = {
  misfire: 'пропуски зажигания',
  fuel_system: 'топливная система',
  components: 'компоненты',
  catalyst: 'катализатор',
  heated_catalyst: 'подогрев катализатора',
  evap: 'улавливание паров топлива',
  secondary_air: 'вторичный воздух',
  ac_refrigerant: 'хладагент кондиционера',
  o2_sensor: 'датчик кислорода',
  o2_heater: 'подогрев датчика кислорода',
  egr: 'рециркуляция выхлопных газов (EGR)',
  nmhc_catalyst: 'катализатор NMHC',
  nox_scr: 'очистка от NOx (SCR)',
  boost_pressure: 'давление наддува',
  exhaust_gas_sensor: 'датчик выхлопных газов',
  pm_filter: 'сажевый фильтр',
  egr_vvt: 'EGR и фазы газораспределения (VVT)',
};

const monitor = (name: string): string => MONITORS[name] ?? name;

const readings = (count: number): string => `${count} ${pluralRu(count, 'показание', 'показания', 'показаний')}`;

const supported = (count: number): string =>
  `${count} ${pluralRu(count, 'поддерживаемое значение', 'поддерживаемых значения', 'поддерживаемых значений')}`;

const fault = (f: Fault): string => {
  switch (f.code) {
    case 'bluetooth-off':
      return 'Bluetooth выключен';
    case 'no-adapter':
      return 'адаптер OBD-II не выбран';
    case 'not-found':
      return `адаптер Bluetooth «${f.name}» не найден за ${f.seconds} с`;
    case 'no-characteristics':
      return 'у устройства нет подходящего канала для записи и уведомлений';
    case 'connect-failed':
      return `не удалось подключиться: ${fault(f.cause)}`;
    case 'disconnected':
      return 'связь по Bluetooth прервана';
    case 'no-reply':
      return `нет ответа на ${f.cmd} за ${f.seconds} с`;
    case 'notify-failed':
      return `ошибка уведомлений: ${f.detail}`;
    case 'write-failed':
      return `ошибка записи: ${f.detail}`;
    case 'closed':
      return 'соединение закрыто';
    case 'no-ecu':
      return 'ни один блок управления не ответил на 0100';
    case 'trip-idle':
      return `поездка завершена: нет данных ${f.seconds} с`;
    case 'storage':
      return `ошибка хранилища: ${f.detail}`;
    case 'unknown':
      return f.detail;
  }
};

/** The Russian texts. */
export const RU: Messages = {
  lang: 'ru',

  num: numberFormat('ru'),

  months: [
    'января',
    'февраля',
    'марта',
    'апреля',
    'мая',
    'июня',
    'июля',
    'августа',
    'сентября',
    'октября',
    'ноября',
    'декабря',
  ],

  unit: (unit: string): string => UNITS[unit] ?? unit,

  gear: {
    none: 'Нет передачи',
    electric: 'Электро',
    ordinal: (gear: number): string => `${gear}-я`,
  },

  basis: {
    measured: 'На этой машине',
    textbook: 'По справочнику',
    standard: 'Стандарт',
    hypothesis: 'Гипотеза',
  },

  fault,

  tabs: {
    connect: 'Связь',
    dashboard: 'Панель',
    trips: 'Поездки',
    health: 'Здоровье',
    scan: 'Скан',
    settings: 'Настройки',
  },

  connect: {
    status: {
      connecting: 'Подключение…',
      live: 'На связи',
      reconnecting: (count: number): string => `Переподключение… (${count})`,
      stopped: 'Отключено',
      error: 'Не удалось подключиться',
      idle: 'Не подключено',
    },
    recording: 'Поездка записывается',
    reconnects: (count: number, last: string): string =>
      `${count} ${pluralRu(count, 'переподключение', 'переподключения', 'переподключений')}, последняя причина: ${last}`,
    firstValue: (seconds: string): string => `Первое значение через ${seconds} с`,
    rate: (perSecond: string, gapS: string): string =>
      `${perSecond} показания оборотов в секунду, самый долгий перерыв ${gapS} с`,
    connect: 'Подключить',
    disconnect: 'Отключить',
    adapter: (name: string): string => `Адаптер: ${name}`,
    noAdapter: 'Адаптер не выбран',
    changeAdapter: 'Сменить',
    chooseAdapter: 'Выбрать адаптер',
    vehicle: (name: string): string => `Машина: ${name}`,
    changeVehicle: 'Сменить',
    supported,
    readAbove: 'Все его значения читаются из ЭБУ выше',
  },

  adapterPicker: {
    title: 'Выбор адаптера OBD-II',
    scanning: 'Поиск устройств Bluetooth…',
    scanDone: 'Поиск завершён.',
    scanAgain: 'Искать снова',
    empty: 'Устройства Bluetooth не найдены. Проверьте, что адаптер вставлен и зажигание включено.',
    obdBadge: 'Адаптер OBD-II',
    signal: (dbm: string): string => `${dbm} дБм`,
    close: 'Закрыть',
  },

  vehiclePicker: {
    title: 'Выбор профиля машины',
    subtitle:
      'Автоопределение подходит для любой машины с OBD-II. Настроенный профиль добавляет измеренные передачи, диапазоны и эталоны.',
    genericBadge: 'Любая машина OBD-II',
    tunedBadge: 'Настроенный профиль',
    busyHint: 'Отключитесь и дождитесь окончания скана, чтобы сменить профиль.',
    close: 'Закрыть',
  },

  dashboard: {
    status: {
      idle: 'Не подключено. Подключитесь на вкладке «Связь».',
      connecting: 'Подключение…',
      reconnecting: 'Переподключение. Показаны последние значения.',
      stopped: 'Отключено. Показаны последние значения.',
      error: 'Не удалось подключиться. Попробуйте ещё раз на вкладке «Связь».',
    },
    chart: 'График передач',
    noData: 'Нет данных',
    engineRunning: 'Двигатель работает',
    engineOff: 'Двигатель выключен',
    // Three of these share a row, so the literal "ещё не прочитано" does not fit.
    notRead: 'Нет данных',
    coolant: 'Антифриз',
    battery: 'Батарея',
    voltage: '12 В',
  },

  glossarySheet: {
    missing: 'Объяснения пока нет.',
    normal: 'Что считается нормой',
    noRange: 'Диапазон пока неизвестен.',
    outside: 'Если значение вне нормы',
    close: 'Закрыть',
  },

  glossary: GLOSSARY_RU,

  seenRange: (min: string, max: string, unit: string): string =>
    `Замечено на этой машине: от ${min} до ${max}${unit === '' ? '' : ' ' + unit}`,

  trips: {
    title: 'Поездки',
    recording: 'Запись…',
    minutes: (count: number): string => `${count} мин`,
    distance: (km: string): string => `${km} км`,
    subtitle: (duration: string, enginePct: number): string => `${duration}, двигатель работал ${enginePct}%`,
    readings,
    noReadings: 'Нет показаний',
    noSummary: 'Сводки пока нет',
    electric: (pct: number): string => `На электротяге ${pct}% времени в движении`,
    engineTransitions: (count: number): string =>
      `${count} ${pluralRu(count, 'запуск или остановка', 'запуска и остановки', 'запусков и остановок')} двигателя`,
    neverWarm: 'Антифриз не прогрелся до 60 °C',
    warmup: (targetC: number, engineMin: string, clockMin: string): string =>
      `${targetC} °C через ${engineMin} мин работы двигателя (всего ${clockMin} мин)`,
    noGearPeaks: 'Пики передач: нет',
    // Semicolons: the numbers themselves have commas.
    gearPeaks: (peaks: readonly string[]): string => `Пики передач: ${peaks.join('; ')} об/мин на км/ч`,
    distanceCounter: (km: string): string => `Счётчик пробега (PID 31): ${km} км`,
    loadingReplay: 'Загрузка повтора…',
    tooShort: 'Слишком мало показаний для повтора',
    share: 'Поделиться поездкой',
    loading: 'Загрузка поездок…',
    empty: 'Поездок пока нет. Подключитесь на вкладке «Связь», чтобы записать первую.',
  },

  replay: {
    hint: 'Запустите повтор или ведите пальцем по графикам, чтобы посмотреть любой момент.',
    nothingRead: 'здесь ничего не прочитано',
    coolant: (celsius: number): string => `антифриз ${celsius} °C`,
    voltage: (volts: string): string => `12 В: ${volts} В`,
    play: 'Пуск',
    pause: 'Пауза',
    rate: (rate: number): string => `Скорость ×${rate}`,
  },

  tripCharts: {
    // The three share one line with their minutes: «Двигатель» does not fit on a small phone.
    states: { engine: 'ДВС', electric: 'Электро', stopped: 'Стоянка' },
    minutes: (count: number): string => `${count} мин`,
    notRead: 'не прочитано',
    voltRange: (min: string, max: string): string => `от ${min} до ${max} В`,
    voltage: (range: string): string => `Сеть 12 В, ${range}`,
    summary: (states: readonly string[], range: string): string =>
      `Поездка по времени. ${states.join(', ')}. Сеть 12 В: ${range}.`,
  },

  healthScreen: {
    title: 'Здоровье',
    empty: 'Завершённых поездок пока нет. Запишите поездку на вкладке «Связь».',
    lastTrip: (date: string): string => `Последняя поездка: ${date}`,
    status: { green: 'ОК', watch: 'Проверить', unknown: 'Неизвестно' },
    footer:
      '«Проверить» значит, что стоит посмотреть, а не что есть неисправность. Ни одна проверка здесь не поднимает тревогу: ни один из этих порогов пока не доказан для этой машины.',
  },

  trends: {
    title: 'Динамика',
    older: 'Раньше',
    newer: 'Позже',
    olderTrip: 'Более ранняя поездка',
    newerTrip: 'Более поздняя поездка',
    needsTwo: 'Для сравнения нужны две поездки',
    chart: (title: string, trips: number): string =>
      `${title}, ${trips} ${pluralRu(trips, 'поездка', 'поездки', 'поездок')}`,
    ltft: {
      title: 'Долгосрочная топливная коррекция',
      notRead: 'Не прочитано, или двигатель не работал',
      range: (min: string, max: string): string => `от ${min} до ${max}%`,
      note: 'От наименьшей до наибольшей за каждую поездку. Обычно в пределах примерно ±10%.',
      oil: (limitPct: number): string => `−${limitPct}%: топливо в масле? Не подтверждено`,
    },
    misfires: {
      title: 'Счётчики пропусков зажигания',
      notRead: 'Не прочитано',
      byCylinder: (counts: string): string => `${counts} по цилиндрам`,
      note: 'От наименьшего до наибольшего по цилиндрам. Читаются в начале поездки, поэтому относятся к предыдущей.',
    },
    warmup: {
      title: (targetC: number): string => `Прогрев до ${targetC} °C`,
      notCold: 'Не холодный запуск',
      never: (targetC: number, startC: string): string => `Не дошёл до ${targetC} °C, начало с ${startC} °C`,
      took: (minutes: string, startC: string): string => `${minutes} мин работы двигателя, начало с ${startC} °C`,
      note: (coldC: number, targetC: number): string =>
        `Минуты работы двигателя для запусков при ${coldC} °C и холоднее. Кольцо значит, что поездка закончилась раньше, чем стало ${targetC} °C.`,
      baseline: (minutes: string, startC: number): string => `${minutes} мин с ${startC} °C`,
    },
  },

  health: {
    engineNeverRan: 'Двигатель в этой поездке не работал',
    faults: {
      label: 'Лампа Check Engine и коды ошибок',
      source: 'SAE J1979: PID 01 и режимы 03/07/0A',
      notRead: 'Ошибки в этой поездке не прочитаны',
      kinds: { stored: 'сохранённый', pending: 'ожидающий', permanent: 'постоянный' },
      missing: (ecu: string, reported: number, listed: number): string =>
        `ЭБУ ${ecu} сообщает о сохранённых кодах: ${reported}, а в списке пришло: ${listed}`,
      lightOn: 'Лампа Check Engine горит. ',
      codes: (codes: readonly string[]): string => `Коды: ${codes.join(', ')}`,
      noCodes: 'Сохранённых кодов нет',
      scanAgain: (missing: readonly string[]): string => `. ${missing.join('; ')}: повторите скан`,
      ok: (ecus: readonly string[]): string => `Лампа Check Engine не горит, кодов нет: ЭБУ ${ecus.join(', ')}`,
    },
    readiness: {
      label: 'Мониторы готовности',
      source: 'SAE J1979: PID 01, стандарт',
      notRead: 'Готовность в этой поездке не прочитана',
      monitor,
      complete: (counts: readonly string[]): string => `Все доступные мониторы завершены: ${counts.join(', ')}`,
      incomplete: (monitors: readonly string[]): string =>
        `Не завершены: ${monitors.join(', ')}. Это нормально какое-то время после сброса ошибок или отключения аккумулятора 12 В`,
    },
    ltft: {
      label: 'Долгосрочная топливная коррекция',
      source: 'Общее правило OBD-II: обычно в пределах примерно ±10%',
      notRead: 'Топливная коррекция не прочитана (возможно, двигатель не работал)',
      range: (min: string, max: string): string => `От ${min} до ${max}% в этой поездке (обычно в пределах ±10%)`,
      oil: '. Ниже −8%: неподтверждённая гипотеза связывает это с топливом в масле',
    },
    warmup: {
      label: 'Время прогрева',
      noBaseline: 'Для этой машины нет эталона прогрева',
      notRead: COOLANT_NOT_READ,
      startedWarm: (startC: string): string => `Запуск на тёплом двигателе (${startC} °C); нужен запуск ниже 25 °C`,
      reached: (targetC: number, minutes: string, usualMinutes: string, usualStartC: number): string =>
        `${targetC} °C через ${minutes} мин работы двигателя (эта машина: ${usualMinutes} мин с ${usualStartC} °C)`,
      never: (targetC: number, minutes: string): string =>
        `За ${minutes} мин работы двигателя температура не дошла до ${targetC} °C`,
      tooShort: (targetC: number): string => `Поездка слишком короткая, чтобы дойти до ${targetC} °C`,
    },
    coolant: {
      label: 'Температура прогретого антифриза',
      noRange: 'Для этой машины нет диапазона температуры антифриза',
      notRead: COOLANT_NOT_READ,
      neverWarm: (peakC: string): string => `Двигатель так и не прогрелся (максимум ${peakC} °C)`,
      above: (peakC: number, maxC: number): string =>
        `Максимум ${peakC} °C, выше ${maxC} °C, которые эта машина показывала до сих пор`,
      ok: (peakC: number, minC: number, maxC: number): string =>
        `Максимум ${peakC} °C (прогретая, эта машина держит ${minC}–${maxC} °C)`,
    },
    voltage: {
      label: 'Поведение сети 12 В',
      noBaseline: 'Для этой машины нет эталона сети 12 В',
      notRead: 'Напряжение сети 12 В не прочитано',
      neverReady:
        'В этой поездке машина ни разу не была в READY (время работы осталось 0 с); преобразователь заряжает сеть 12 В только в READY',
      neverCharged: (volts: string): string =>
        `Ни разу не дошло до ${volts} В; в READY эта машина всегда показывает 14,2–14,5 В`,
      ok: (low: string, high: string): string => `В READY держалось ${low}–${high} В`,
      belowSeen: (low: string, floor: string): string =>
        `В READY упало до ${low} В, ниже всего, что видели на этой машине (${floor} В)`,
      steppedDown: (low: string): string =>
        `Посреди поездки ступенькой снизилось до ${low} В. Вероятно, преобразователь снижает напряжение, когда аккумулятор 12 В полон; не подтверждено, неисправность не исключена`,
    },
    misfire: {
      label: 'Счётчики пропусков зажигания',
      noBaseline: 'Для этой машины нет эталона пропусков зажигания',
      notRead: 'Счётчики пропусков зажигания не прочитаны',
      above: (counts: string, max: number): string =>
        `Последний цикл по цилиндрам: ${counts}; выше ${max}, максимума для этой машины`,
      ok: (counts: string, max: number): string => `Последний цикл по цилиндрам: ${counts} (эта машина: до ${max})`,
    },
    distance: {
      label: 'Пробег после сброса ошибок',
      notRead: 'Пробег после сброса ошибок не прочитан',
      value: (ecu: string, km: number): string => `${ecu} ${km} км`,
      noBaseline: (values: string): string => `${values}; для этой машины нет записанного значения для сравнения`,
      lower: (values: string, recorded: string): string =>
        `${values}; меньше записанного (${recorded} км): с тех пор ошибки сбросили или блок управления обновили`,
      ok: (values: string, recorded: string): string => `${values} (записано: ${recorded} км)`,
      notPolled: (ecus: readonly string[]): string =>
        `. ЭБУ ${ecus.join(', ')} в поездках не ${ecus.length === 1 ? 'опрашивается' : 'опрашиваются'}; вкладка «Скан» читает все блоки управления`,
    },
  },

  scanScreen: {
    title: 'Отчёт сканирования',
    intro:
      'Машина в READY, адаптер вставлен. За несколько секунд читает ошибки, готовность и основные значения. В машину ничего не записывается.',
    run: 'Запустить скан',
    scanning: 'Сканирование…',
    busy: 'Сначала отключитесь на вкладке «Связь»: адаптер принимает одно подключение.',
    share: 'Поделиться отчётом',
    shareDialog: 'Поделиться отчётом сканирования',
    footer: (readAt: string): string => `Данные прочитаны ${readAt}. Это не оценка состояния машины.`,
  },

  report: {
    ecu: (ecu: string): string => `ЭБУ ${ecu}`,
    notReported: 'нет данных',
    scan: { title: 'Скан', readAt: 'Прочитано', profile: 'Профиль машины' },
    ecus: {
      title: 'Ответившие блоки управления',
      supported,
    },
    faults: {
      title: 'Лампа Check Engine и коды ошибок',
      none: 'нет',
      on: 'горит',
      off: 'не горит',
      incomplete: (codes: string, reported: number): string =>
        `${codes} (блок сообщает: ${reported}; список пришёл неполным)`,
      line: (light: string, stored: string, pending: string, permanent: string): string =>
        `Лампа Check Engine: ${light} · сохранённые: ${stored} · ожидающие: ${pending} · постоянные: ${permanent}`,
      freezeFrame: (code: string): string => `Стоп-кадр для ${code}`,
    },
    readiness: {
      title: 'Мониторы готовности',
      note: 'Сброс ошибок возвращает мониторы в незавершённое состояние. Незавершённые мониторы вместе с маленьким пробегом после сброса указывают на недавний сброс.',
      monitor,
      line: (complete: number, available: number, incomplete: readonly string[]): string =>
        `Завершено ${complete} из ${available} доступных мониторов${
          incomplete.length === 0 ? '' : `; не завершены: ${incomplete.join(', ')}`
        }`,
    },
    distance: {
      title: 'Пробег после сброса ошибок',
      note: 'У каждого блока управления свой счётчик. Маленькое число значит, что ошибки недавно сбросили или блок перепрошили.',
      km: (km: number): string => `${km} км`,
      missing: 'Нет данных',
    },
    values: {
      title: 'Значения в момент скана',
      note: 'По одному показанию, в момент скана.',
      label: (label: string, ecu: string): string => `${label} (ЭБУ ${ecu})`,
    },
    battery: {
      title: 'Заряд гибридной батареи',
      label: 'Заряд батареи',
      value: 'ещё не читается',
      note: 'Читается запросом производителя, который приложение пока не отправляет. Значение PID 5B выше не равно заряду, который показывает машина.',
    },
    info: {
      title: 'Сведения о машине в блоках управления',
      note: 'Хранятся в каждом блоке управления. Блоки могли заменить на блоки с другой машины, поэтому сравните эти данные с документами, прежде чем считать их данными этой машины.',
      chassis: (ecu: string): string => `Номер кузова в ЭБУ ${ecu}`,
      calibration: (ecu: string): string => `Номера калибровок, ЭБУ ${ecu}`,
      name: (ecu: string): string => `Имя ЭБУ ${ecu}`,
      missing: 'Нет данных',
      missingValue: 'Ни один блок управления не ответил на запрос сведений о машине (режим 09).',
    },
    heading: 'Скан OBD-II',
    documentTitle: (date: string): string => `Скан OBD-II ${date}`,
    footer: (date: string): string =>
      `В этом отчёте то, что блоки управления машины сообщили ${date}. Это не оценка состояния машины. Скан только для чтения, сделан в Ratio OBD; в машину ничего не записано.`,
  },

  settings: {
    title: 'Настройки',
    placeholder: 'Здесь появятся адрес сервера и настройки опроса',
  },
};
