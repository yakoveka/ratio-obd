import React, { memo, useMemo, useRef } from 'react';
import { PanResponder, StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import {
  minuteTicks,
  secondsByState,
  type DriveState,
  type Segment,
  type TripTimeline,
  type VoltagePoint,
} from '../core/analysis/timeline';
import { M } from '../i18n';
import { COLORS, FONTS } from '../theme';
import { text } from './ui';

export interface TripChartsProps {
  timeline: TripTimeline;
  width: number;
  /** Where the replay stands; `null` draws no marker. */
  atS: number | null;
  onSeek: (atS: number) => void;
}

type ReadState = Exclude<DriveState, 'gap'>;

/** Each state has its own height as well as its colour. */
const STATES: Readonly<Record<ReadState, { label: string; color: string; height: number }>> = {
  engine: { label: M.tripCharts.states.engine, color: COLORS.engine, height: 36 },
  electric: { label: M.tripCharts.states.electric, color: COLORS.electric, height: 18 },
  stopped: { label: M.tripCharts.states.stopped, color: COLORS.muted, height: 4 },
};
const ORDER: readonly ReadState[] = ['engine', 'electric', 'stopped'];

const STRIP_HEIGHT = 36;
const VOLT_HEIGHT = 96;
const AXIS_HEIGHT = 24;
/** Space right of the plots for the volt labels. */
const RIGHT = 36;
/** Space above the top volt line, so its label is not cut. */
const TOP = 8;
/** Every trip shows at least this range, so two trips compare by eye. */
const VOLT_MIN = 12;
const VOLT_MAX = 15;
/** One accessibility step along the trip, seconds. */
const A11Y_STEP_S = 30;

const minutes = (seconds: number): string => M.tripCharts.minutes(Math.round(seconds / 60));

interface PlotProps {
  timeline: TripTimeline;
  plotWidth: number;
}

/** What moved the car: tall orange for the engine, half-height blue for electric, a thin line at a standstill. */
const Strip = memo(({ timeline, plotWidth }: PlotProps): React.JSX.Element => {
  const x = (atS: number): number => (atS / timeline.durationS) * plotWidth;
  return (
    <Svg width={plotWidth} height={STRIP_HEIGHT}>
      {timeline.segments.map((s: Segment): React.JSX.Element | null => {
        if (s.state === 'gap') return null;
        const { color, height } = STATES[s.state];
        return (
          <Rect
            key={s.fromS}
            x={x(s.fromS)}
            y={STRIP_HEIGHT - height}
            width={x(s.toS) - x(s.fromS)}
            height={height}
            fill={color}
          />
        );
      })}
    </Svg>
  );
});
Strip.displayName = 'Strip';

/** The 12V line over its volt grid, with the time axis below. */
const Volts = memo(({ timeline, plotWidth }: PlotProps): React.JSX.Element => {
  const values = timeline.voltage.flat().map((p: VoltagePoint): number => p.volts);
  const min = Math.floor(values.reduce((a, b): number => Math.min(a, b), VOLT_MIN));
  const max = Math.ceil(values.reduce((a, b): number => Math.max(a, b), VOLT_MAX));
  const x = (atS: number): number => (atS / timeline.durationS) * plotWidth;
  const y = (volts: number): number => TOP + ((max - volts) / (max - min)) * (VOLT_HEIGHT - TOP);
  const line = timeline.voltage
    .map((run: VoltagePoint[]): string =>
      // `h0.01` keeps a run of a single reading visible, as a dot.
      run.map((p, i): string => `${i === 0 ? 'M' : 'L'}${x(p.atS).toFixed(1)} ${y(p.volts).toFixed(1)}`).join('') + 'h0.01',
    )
    .join('');
  return (
    <Svg width={plotWidth + RIGHT} height={VOLT_HEIGHT + AXIS_HEIGHT}>
      {Array.from({ length: max - min + 1 }, (_, i): number => min + i).map(
        (volts: number): React.JSX.Element => (
          <React.Fragment key={volts}>
            <Line x1={0} x2={plotWidth} y1={y(volts)} y2={y(volts)} stroke={COLORS.line} strokeWidth={0.75} />
            <SvgText x={plotWidth + 6} y={y(volts) + 4} fontFamily={FONTS.regular} fontSize={13} fill={COLORS.muted}>
              {`${volts} ${M.unit('V')}`}
            </SvgText>
          </React.Fragment>
        ),
      )}
      {minuteTicks(timeline.durationS).map(
        (minute: number): React.JSX.Element => (
          <SvgText
            key={minute}
            x={x(minute * 60)}
            y={VOLT_HEIGHT + 18}
            textAnchor={minute === 0 ? 'start' : 'middle'}
            fontFamily={FONTS.regular}
            fontSize={13}
            fill={COLORS.muted}
          >
            {minute === 0 ? M.tripCharts.minutes(0) : minute}
          </SvgText>
        ),
      )}
      <Path d={line} stroke={COLORS.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
});
Volts.displayName = 'Volts';

/** The engine/electric strip and the 12V line on one time axis. Dragging or tapping them moves the replay. */
export const TripCharts = ({ timeline, width, atS, onSeek }: TripChartsProps): React.JSX.Element => {
  const plotWidth = width - RIGHT;
  const { durationS } = timeline;
  const seconds = useMemo((): Record<DriveState, number> => secondsByState(timeline), [timeline]);
  const startX = useRef(0);
  const pan = useMemo(() => {
    const seekTo = (x: number): void => onSeek((x / plotWidth) * durationS);
    return PanResponder.create({
      onStartShouldSetPanResponder: (): boolean => true,
      onPanResponderGrant: (event): void => {
        startX.current = event.nativeEvent.locationX;
      },
      onPanResponderMove: (_, { dx, dy }): void => {
        if (Math.abs(dx) > Math.abs(dy)) seekTo(startX.current + dx);
      },
      // A drag up or down belongs to the list.
      onPanResponderTerminationRequest: (_, { dx, dy }): boolean => Math.abs(dy) > Math.abs(dx),
      onPanResponderRelease: (_, { dx, dy }): void => {
        if (Math.abs(dx) >= Math.abs(dy)) seekTo(startX.current + dx);
      },
    });
  }, [plotWidth, durationS, onSeek]);

  const volts = timeline.voltage.flat().map((p: VoltagePoint): number => p.volts);
  const voltRange =
    volts.length === 0
      ? M.tripCharts.notRead
      : M.tripCharts.voltRange(
          M.num.fixed(volts.reduce((a, b): number => Math.min(a, b)), 1),
          M.num.fixed(volts.reduce((a, b): number => Math.max(a, b)), 1),
        );

  return (
    <View
      {...pan.panHandlers}
      style={{ width }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={M.tripCharts.summary(
        ORDER.map((s): string => `${STATES[s].label} ${minutes(seconds[s])}`),
        voltRange,
      )}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }: AccessibilityActionEvent): void =>
        onSeek((atS ?? 0) + (nativeEvent.actionName === 'increment' ? A11Y_STEP_S : -A11Y_STEP_S))
      }
    >
      {/* Touches must land on the frame itself: their x is measured from it. */}
      <View pointerEvents="none">
        <View style={styles.legend}>
          {ORDER.map(
            (state): React.JSX.Element => (
              <View key={state} style={styles.legendItem}>
                <View style={[styles.swatch, { backgroundColor: STATES[state].color, height: STATES[state].height / 2 }]} />
                <Text style={[text.muted, styles.legendText]}>{`${STATES[state].label} ${minutes(seconds[state])}`}</Text>
              </View>
            ),
          )}
        </View>
        <Strip timeline={timeline} plotWidth={plotWidth} />
        <Text style={[text.muted, styles.voltTitle]}>{M.tripCharts.voltage(voltRange)}</Text>
        <Volts timeline={timeline} plotWidth={plotWidth} />
        {atS !== null && <View style={[styles.marker, { left: (atS / durationS) * plotWidth - 1 }]} />}
      </View>
    </View>
  );
};

const LEGEND_HEIGHT = 30;

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', justifyContent: 'space-between', height: LEGEND_HEIGHT },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 22 },
  legendText: { fontSize: 14 },
  swatch: { width: 8 },
  voltTitle: { marginTop: 14 },
  marker: { position: 'absolute', top: LEGEND_HEIGHT - 4, bottom: AXIS_HEIGHT, width: 2, backgroundColor: COLORS.text },
});
