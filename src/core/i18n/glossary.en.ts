/**
 * Sensor glossary: every value the app shows, in plain words, for any car.
 *
 * Car-specific ranges and facts come from the vehicle profile (`ranges`, `notes`); this file holds none.
 * `textbook` is general OBD-II knowledge, not checked on any particular car.
 */

/** The car-independent part of one glossary entry. */
export interface GlossaryText {
  /** Short plain name, e.g. "Coolant temperature". */
  label: string;
  /** What the value is, in one or two plain sentences. */
  what: string;
  /** What is normal on a typical car, or `null` when there is no useful general rule. */
  textbook: string | null;
  /** What it would mean if the value left its normal range, or `null` when nothing useful can be said. */
  outside: string | null;
}

const THROTTLE_OUTSIDE = 'Stuck at one value while you press the pedal, or jumping without input, points at the sensor or its wiring.';

/** Keeps the value names as keys, so another language that misses one does not compile. */
const glossary = <K extends string>(texts: Record<K, GlossaryText>): Record<K, GlossaryText> => texts;

/** Glossary text keyed by value name: the `PIDS` names, Mode 22 field names, and the derived `gear` and `engine_on`. */
export const GLOSSARY_EN = glossary({
  speed: {
    label: 'Speed',
    what: 'Road speed as the car itself measures it, from the wheel sensors.',
    textbook: null,
    outside: 'A reading far from the speedometer or GPS points at a wheel speed sensor, or tyres of a different size.',
  },
  rpm: {
    label: 'Engine speed',
    what: 'How fast the petrol engine turns, in revolutions per minute. 0 means the engine is not running.',
    textbook: 'A warm conventional engine idles at roughly 600–1,000 rpm.',
    outside: 'A rough, hunting or unusually high idle on a warm engine is worth a check (air leak, idle control, misfire).',
  },
  gear: {
    label: 'Gear',
    what: 'Which gear the gearbox is most likely in, or EV when the car moves on the electric motor alone.',
    textbook: null,
    outside: 'If the gear keeps reading between two gears at a steady speed, the clutch may be slipping. Watch it over several drives before reading much into it.',
  },
  engine_on: {
    label: 'Engine running',
    what: 'Whether the petrol engine is running right now (engine speed above 0). On a hybrid the engine stops and starts by itself; that is normal.',
    textbook: null,
    outside: null,
  },
  coolant_temp: {
    label: 'Coolant temperature',
    what: 'Temperature of the liquid that cools the engine. It shows whether the engine is cold, warming up or warm.',
    textbook: 'Most warm engines run at roughly 80–100 °C, held there by the thermostat.',
    outside: 'Too hot: low coolant, a stuck thermostat, a failing fan or pump; stop and let it cool. Never warming up: a thermostat stuck open, which wastes fuel.',
  },
  engine_coolant: {
    label: 'Coolant temperature (hybrid computer)',
    what: 'The engine coolant temperature as a second computer reports it.',
    textbook: null,
    outside: 'If it disagrees with the main coolant reading by more than a few degrees, one of the two sensors is suspect.',
  },
  module_voltage: {
    label: '12V system voltage',
    what: 'Voltage of the car’s 12-volt electrical system, measured at the engine computer.',
    textbook: 'A conventional car shows 13.5–14.7 V with the engine running (the alternator charging), and about 12.6 V for a fully charged battery at rest.',
    outside: 'Too low while driving: the 12V battery is not being charged. Above about 15 V: over-charging, which wears the battery.',
  },
  battery_charge: {
    label: 'Hybrid battery charge',
    what: 'How full the big hybrid battery is, as the car’s own display shows it. It is not battery health: a worn and a healthy battery can show the same number.',
    textbook: 'Hybrids keep their battery in a middle band and rarely show it full or empty, to make it last.',
    outside: 'Stuck at one number for a whole drive, or emptying much faster than usual, is worth a check of the hybrid system.',
  },
  hv_battery_charge: {
    label: 'Hybrid battery charge (standard reading)',
    what: 'The standard OBD-II reading for the hybrid battery’s remaining charge.',
    textbook: null,
    outside: null,
  },
  engine_load: {
    label: 'Engine load',
    what: 'How hard the engine works compared with the most it could do at this engine speed, in %.',
    textbook: null,
    outside: 'High load at a gentle, steady cruise may mean drag: brakes, tyres or a weak engine.',
  },
  absolute_load: {
    label: 'Absolute engine load',
    what: 'How much air the engine takes in per turn, as a % of what it could take at full throttle. Closely tracks how much power it makes.',
    textbook: null,
    outside: null,
  },
  throttle: {
    label: 'Throttle position',
    what: 'How far the throttle valve, which lets air into the engine, is open, in %. It never reads 0 because the sensor rests above zero.',
    textbook: null,
    outside: THROTTLE_OUTSIDE,
  },
  relative_throttle: {
    label: 'Throttle position (relative)',
    what: 'Throttle opening measured from its learned closed point, so a closed throttle reads close to 0%.',
    textbook: null,
    outside: THROTTLE_OUTSIDE,
  },
  abs_throttle_b: {
    label: 'Throttle sensor B',
    what: 'A second throttle position sensor, kept as a cross-check of the first.',
    textbook: null,
    outside: THROTTLE_OUTSIDE,
  },
  commanded_throttle: {
    label: 'Commanded throttle',
    what: 'How far the engine computer asks the electric throttle to open, in %.',
    textbook: null,
    outside: 'Far from the actual throttle position for more than a moment: the throttle body may be dirty or failing.',
  },
  pedal_d: {
    label: 'Accelerator pedal D',
    what: 'Position of the accelerator pedal from its first sensor, in %.',
    textbook: null,
    outside: THROTTLE_OUTSIDE,
  },
  pedal_e: {
    label: 'Accelerator pedal E',
    what: 'Position of the accelerator pedal from its second sensor, kept as a cross-check.',
    textbook: null,
    outside: THROTTLE_OUTSIDE,
  },
  stft_b1: {
    label: 'Short-term fuel trim',
    what: 'How much the engine computer is adding (+) or removing (−) fuel right now to keep the mixture right. It moves all the time.',
    textbook: 'Within about ±10% is usual; it swings more for a moment during changes.',
    outside: 'Staying far positive: the engine gets too much air or too little fuel (air leak, weak fuel pump). Staying far negative: too much fuel (leaking injector).',
  },
  ltft_b1: {
    label: 'Long-term fuel trim',
    what: 'The fuel correction the engine computer has learned over time. It changes slowly and shows the engine’s lasting tendency.',
    textbook: 'Within about ±10% is usual; past about ±25% most cars set a fuel-system fault code.',
    outside: 'Creeping positive over weeks: air leak, dirty air-flow sensor or a weak fuel supply. Creeping negative: too much fuel getting in.',
  },
  fuel_system1_status: {
    label: 'Fuel system status',
    what: 'How the engine computer is controlling the fuel: 1 = warming up (fixed mix), 2 = normal running (following the oxygen sensor), 4 = fixed mix because of driving conditions such as fuel cut, 8 or 16 = a fault in the system.',
    textbook: 'A warm engine at a steady cruise sits at 2.',
    outside: '8 or 16 means a fault; warm and cruising but never reaching 2 points at the oxygen sensor.',
  },
  map: {
    label: 'Intake manifold pressure',
    what: 'Air pressure inside the engine’s intake, in kPa. Low when the throttle is nearly closed, close to outside air pressure at full throttle.',
    textbook: 'About 20–40 kPa at idle or when coasting; close to the outside air pressure at full throttle.',
    outside: 'High at idle on a warm engine may mean an air leak or a misfire.',
  },
  baro: {
    label: 'Air pressure',
    what: 'Outside air pressure, in kPa. It falls as you drive higher.',
    textbook: 'About 101 kPa at sea level, roughly 1 kPa less for every 100 m of height.',
    outside: 'Far from what your altitude should give: the pressure sensor is suspect.',
  },
  maf: {
    label: 'Air flow',
    what: 'How much air the engine takes in, in grams per second. More air means more fuel and more power.',
    textbook: null,
    outside: 'Lower than usual for the same speed and load may mean a dirty air-flow sensor or a clogged air filter.',
  },
  intake_air_temp: {
    label: 'Intake air temperature',
    what: 'Temperature of the air entering the engine. Close to the outside air, warmer in slow traffic or after a hot stop.',
    textbook: null,
    outside: 'Far colder than the outside air, or stuck at one value: the sensor is suspect.',
  },
  timing_advance: {
    label: 'Ignition timing',
    what: 'How early the spark fires before the piston reaches the top, in degrees. The computer moves it all the time; negative means after the top, used for warm-up and smooth starts.',
    textbook: null,
    outside: 'Pulled back hard under load again and again can mean the engine is knocking (low-octane fuel, carbon build-up).',
  },
  o2s1_lambda: {
    label: 'Air–fuel mix (oxygen sensor)',
    what: 'The air-to-fuel mix the oxygen sensor sees in the exhaust. 1.0 is the ideal mix; below 1 is rich (extra fuel), above 1 is lean (extra air).',
    textbook: 'Near 1.0 on a warm engine under normal driving.',
    outside: 'Staying rich or lean for long with the engine pulling means the mixture control is off; look at the fuel trims too.',
  },
  commanded_lambda: {
    label: 'Requested air–fuel mix',
    what: 'The air-to-fuel mix the engine computer is aiming for. 1.0 is the ideal mix; slightly below 1 adds fuel for power or to protect the catalyst.',
    textbook: 'Near 1.0 most of the time.',
    outside: null,
  },
  catalyst_temp_b1s1: {
    label: 'Catalytic converter temperature',
    what: 'Temperature inside the catalytic converter, which cleans the exhaust. It works only once hot. Usually an estimate by the computer rather than a direct sensor.',
    textbook: 'It starts cleaning above roughly 300 °C; 400–800 °C is normal while driving. Well above 900 °C can damage it.',
    outside: 'Very high: unburned fuel is reaching the converter (misfire). Never getting hot: the exhaust stays dirty.',
  },
  run_time: {
    label: 'Run time',
    what: 'Seconds since this drive started, as the engine computer counts them.',
    textbook: null,
    outside: null,
  },
  distance_since_clear: {
    label: 'Distance since codes cleared',
    what: 'Kilometres driven since the fault codes were last erased (by a scan tool, a battery disconnect or a software update).',
    textbook: null,
    outside: 'A small number on a used car means codes were erased recently, possibly to hide a fault before a sale.',
  },
  cabin_temp: {
    label: 'Cabin temperature',
    what: 'Air temperature inside the car.',
    textbook: null,
    outside: null,
  },
  outside_temp: {
    label: 'Outside temperature',
    what: 'Air temperature outside the car.',
    textbook: null,
    outside: null,
  },
});
