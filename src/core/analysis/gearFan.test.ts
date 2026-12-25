/**
 * Gear fan geometry: rays leave through the top or the right edge, and points outside the plot are held at the edge.
 */

import { GENERIC } from '../vehicles/generic';
import { GP5 } from '../vehicles/gp5';
import { clampPoint, gearRays, type FanScale } from './gearFan';

const SCALE: FanScale = { maxSpeed: 100, maxRpm: 4200 };

describe('gearRays', () => {
  it('has one ray per measured gear, each ending on an edge at its own slope', () => {
    const rays = gearRays(GP5, SCALE);
    expect(rays.map((r): number => r.gear)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    rays.forEach((ray, i): void => {
      expect(ray.end.rpm / ray.end.speed).toBeCloseTo(GP5.gears[i]?.rpmPerKmh ?? NaN, 6);
      const onEdge =
        Math.abs(ray.end.speed - SCALE.maxSpeed) < 1e-9 || Math.abs(ray.end.rpm - SCALE.maxRpm) < 1e-9;
      expect(onEdge).toBe(true);
    });
  });

  it('sends low gears out of the top and 7th out of the right side', () => {
    const rays = gearRays(GP5, SCALE);
    expect(rays[0]?.end.rpm).toBeCloseTo(4200, 6);
    expect(rays[6]?.end).toEqual({ speed: 100, rpm: 1970 });
  });

  it('is empty without measured gears', () => {
    expect(gearRays(GENERIC, SCALE)).toEqual([]);
  });
});

describe('clampPoint', () => {
  it('keeps a point inside the plot', () => {
    expect(clampPoint({ speed: 72, rpm: 1407 }, SCALE)).toEqual({ speed: 72, rpm: 1407 });
  });

  it('holds a point outside the plot at the edge', () => {
    expect(clampPoint({ speed: 130, rpm: 6000 }, SCALE)).toEqual({ speed: 100, rpm: 4200 });
    expect(clampPoint({ speed: -1, rpm: -1 }, SCALE)).toEqual({ speed: 0, rpm: 0 });
  });
});
