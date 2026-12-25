/**
 * Gear inference against the measured GP5 table and the profile with no gears.
 */

import { GENERIC } from '../vehicles/generic';
import { GP5 } from '../vehicles/gp5';
import { inferGear } from './gear';

describe('inferGear', () => {
  it('picks every measured GP5 gear from its own ratio', () => {
    for (const g of GP5.gears) {
      if (g.gear === 1) continue;
      expect(inferGear(g.rpmPerKmh * 50, 50, GP5)).toBe(g.gear);
    }
  });

  it('keeps the nearest gear when the ratio is off by 10%', () => {
    expect(inferGear(19.7 * 60 * 1.1, 60, GP5)).toBe(7);
  });

  it('picks the nearer of two gears for a ratio between them', () => {
    expect(inferGear(2850, 50, GP5)).toBe(4);
  });

  it('reports EV when moving with the engine stopped', () => {
    expect(inferGear(0, 30, GP5)).toBe('EV');
  });

  it('reports no gear below the minimum speed', () => {
    expect(inferGear(1200, 5, GP5)).toBeNull();
    expect(inferGear(0, 0, GP5)).toBeNull();
  });

  it('reports no gear without both inputs', () => {
    expect(inferGear(null, 40, GP5)).toBeNull();
    expect(inferGear(2000, null, GP5)).toBeNull();
  });

  it('reports no gear for a profile without gears', () => {
    expect(inferGear(2000, 40, GENERIC)).toBeNull();
  });
});
