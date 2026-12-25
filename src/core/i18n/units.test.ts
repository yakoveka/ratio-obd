/**
 * Unit conversion and display formatting: metric pass-through, imperial conversions, and unknown-unit pass-through.
 */

import { EN } from './en';
import { RU } from './ru';
import {
  DEFAULT_UNIT_SYSTEM,
  convertDistance,
  convertReading,
  convertSpeed,
  convertTemp,
  distanceUnit,
  formatDistance,
  formatSpeed,
  formatTemp,
  speedUnit,
  tempUnit,
} from './units';

describe('unit conversions', () => {
  it('defaults to metric', () => {
    expect(DEFAULT_UNIT_SYSTEM).toBe('metric');
  });

  it('passes values through unchanged in metric mode', () => {
    expect(convertSpeed(100, 'metric')).toBe(100);
    expect(convertDistance(10, 'metric')).toBe(10);
    expect(convertTemp(80, 'metric')).toBe(80);
    expect(speedUnit('metric')).toBe('km/h');
    expect(distanceUnit('metric')).toBe('km');
    expect(tempUnit('metric')).toBe('°C');
  });

  it('converts speed, distance, and temperature to imperial', () => {
    expect(convertSpeed(100, 'imperial')).toBeCloseTo(62.1371, 3);
    expect(convertDistance(10, 'imperial')).toBeCloseTo(6.21371, 3);
    expect(convertTemp(0, 'imperial')).toBe(32);
    expect(convertTemp(100, 'imperial')).toBe(212);
    expect(convertTemp(-40, 'imperial')).toBe(-40);
    expect(speedUnit('imperial')).toBe('mph');
    expect(distanceUnit('imperial')).toBe('mi');
    expect(tempUnit('imperial')).toBe('°F');
  });

  it('converts convertible PID readings and leaves other units untouched', () => {
    expect(convertReading(80, 'km/h', 'imperial')).toEqual({ value: expect.closeTo(49.7097, 3), unit: 'mph' });
    expect(convertReading(1240, 'km', 'imperial')).toEqual({ value: expect.closeTo(770.5, 1), unit: 'mi' });
    expect(convertReading(60, '°C', 'imperial')).toEqual({ value: 140, unit: '°F' });
    expect(convertReading(14.3, 'V', 'imperial')).toEqual({ value: 14.3, unit: 'V' });
    expect(convertReading(1500, 'rpm', 'imperial')).toEqual({ value: 1500, unit: 'rpm' });
    expect(convertReading(50, '%', 'imperial')).toEqual({ value: 50, unit: '%' });
  });

  it('formats values using the language number format and unit spellings', () => {
    expect(formatSpeed(60, 'metric', EN)).toBe('60 km/h');
    expect(formatSpeed(60, 'imperial', EN)).toBe('37 mph');
    expect(formatSpeed(60, 'imperial', RU)).toBe('37 миль/ч');

    expect(formatDistance(12.3, 'metric', EN, 1)).toBe('12.3 km');
    expect(formatDistance(12.3, 'imperial', EN, 1)).toBe('7.6 mi');
    expect(formatDistance(12.3, 'imperial', RU, 1)).toBe('7,6 миль');
    expect(formatDistance(1240, 'metric', EN, 0)).toBe('1240 km');
    expect(formatDistance(1240, 'imperial', EN, 0)).toBe('771 mi');

    expect(formatTemp(80, 'metric', EN)).toBe('80 °C');
    expect(formatTemp(80, 'imperial', EN)).toBe('176 °F');
    expect(formatTemp(60, 'imperial', RU)).toBe('140 °F');
  });
});
