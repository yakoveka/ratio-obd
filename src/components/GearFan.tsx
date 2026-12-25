import React, { useMemo } from 'react';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import type { InferredGear } from '../core/analysis/gear';
import { clampPoint, gearRays, type FanPoint, type FanScale, type GearRay } from '../core/analysis/gearFan';
import type { VehicleProfile } from '../core/vehicles/generic';
import { COLORS, FONTS } from '../theme';

export interface GearFanProps {
  profile: VehicleProfile;
  scale: FanScale;
  width: number;
  height: number;
  /** Gear numbers at the ray ends; leave off for a thumbnail. */
  labels?: boolean;
  /** The gear to light up; `'EV'` lights the floor line. */
  active?: InferredGear;
  /** Where the car is now. */
  dot?: FanPoint | null;
  /** Where it just was, oldest first. */
  trail?: readonly FanPoint[];
  /** A whole trip's points. */
  print?: readonly FanPoint[];
}

const LABEL_ROOM = 26;
const EDGE = 4;
const DOT_RADIUS = 11;
const TRAIL_MAX_OPACITY = 0.5;

/** Speed across, rpm up, one ray per measured gear, and the electric floor at 0 rpm. */
export const GearFan = ({
  profile,
  scale,
  width,
  height,
  labels = false,
  active = null,
  dot = null,
  trail = [],
  print = [],
}: GearFanProps): React.JSX.Element => {
  const room = labels ? LABEL_ROOM : EDGE;
  const floor = height - (labels ? DOT_RADIUS + EDGE : EDGE);
  // Room for the whole dot at 0 km/h.
  const left = labels ? DOT_RADIUS + 2 : EDGE;
  const x = (speed: number): number => left + (speed / scale.maxSpeed) * (width - room - left);
  const y = (rpm: number): number => floor - (rpm / scale.maxRpm) * (floor - room);

  const ray = ({ gear, end }: GearRay): React.JSX.Element => {
    const on = gear === active;
    const top = end.speed < scale.maxSpeed;
    return (
      <React.Fragment key={gear}>
        <Line
          x1={x(0)}
          y1={y(0)}
          x2={x(end.speed)}
          y2={y(end.rpm)}
          stroke={on ? COLORS.engine : COLORS.line}
          strokeWidth={on ? 7 : labels ? 1.75 : 1}
          strokeLinecap="round"
        />
        {labels && (
          <SvgText
            x={top ? x(end.speed) : x(end.speed) + 14}
            y={top ? y(end.rpm) - 8 : y(end.rpm) + 6}
            textAnchor="middle"
            fontFamily={on ? FONTS.semibold : FONTS.medium}
            fontSize={on ? 22 : 16}
            fill={on ? COLORS.engine : COLORS.muted}
          >
            {gear}
          </SvgText>
        )}
      </React.Fragment>
    );
  };

  // One path for all points: near-zero strokes with round caps draw as dots. Kept between the frames of a replay.
  const printPath = useMemo(
    (): string =>
      print
        .filter((p): boolean => p.speed <= scale.maxSpeed && p.rpm <= scale.maxRpm)
        .map((p): string => `M${x(p.speed).toFixed(1)} ${y(p.rpm).toFixed(1)}h0.01`)
        .join(''),
    // x and y follow from these.
    [print, scale, width, height, labels],
  );
  const at = dot === null ? null : clampPoint(dot, scale);

  return (
    <Svg width={width} height={height} accessible={false}>
      {gearRays(profile, scale).map(ray)}
      <Line
        x1={x(0)}
        y1={floor}
        x2={x(scale.maxSpeed)}
        y2={floor}
        stroke={COLORS.electric}
        strokeWidth={active === 'EV' ? 8 : labels ? 3 : 1.5}
        strokeLinecap="round"
      />
      {printPath !== '' && (
        <Path
          d={printPath}
          stroke={COLORS.engine}
          strokeOpacity={0.75}
          strokeWidth={labels ? 4 : 2.6}
          strokeLinecap="round"
        />
      )}
      {trail.map((p, i): React.JSX.Element => {
        const held = clampPoint(p, scale);
        return (
          <Circle
            key={i}
            cx={x(held.speed)}
            cy={y(held.rpm)}
            r={3}
            fill={COLORS.text}
            opacity={((i + 1) / trail.length) * TRAIL_MAX_OPACITY}
          />
        );
      })}
      {at !== null && (
        <Circle
          cx={x(at.speed)}
          cy={y(at.rpm)}
          r={DOT_RADIUS}
          fill={COLORS.text}
          stroke={COLORS.ground}
          strokeWidth={4}
        />
      )}
    </Svg>
  );
};
