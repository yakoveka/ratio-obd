import React, { useRef } from 'react';
import { StyleSheet, Text, View, type AccessibilityActionEvent, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { nearestByTime } from '../core/analysis/trends';
import { M } from '../i18n';
import { COLORS, FONTS } from '../theme';
import { shortDate } from './tripDate';
import { text } from './ui';

/** One trip on the chart: a bar from `low` to `high`, or a dot when they are equal. */
export interface TrendMark {
  tripId: string;
  atMs: number;
  low: number;
  high: number;
  /** Drawn as a ring: the trip counts, but it has no value. */
  hollow?: boolean;
}

/** A labelled dashed line across the plot. */
export interface TrendReference {
  value: number;
  label: string;
}

export interface TrendChartProps {
  title: string;
  /** The selected trip's values in words. */
  valueText: string;
  note: string;
  marks: readonly TrendMark[];
  /** Axis values, lowest first; the first and last bound the plot. */
  ticks: readonly number[];
  unit: string;
  reference?: TrendReference;
  /** Time span, shared by every chart so their dates line up. */
  fromMs: number;
  toMs: number;
  width: number;
  selected: { tripId: string; atMs: number };
  onSelect: (tripId: string) => void;
  /** Moves the selection by whole trips: -1 older, 1 newer. */
  onStep: (by: number) => void;
  /** Tells the page when a sideways drag starts and ends, so it can hold still meanwhile. */
  onDragging: (active: boolean) => void;
}

const PLOT_HEIGHT = 112;
const AXIS_HEIGHT = 24;
/** Space right of the plot for the axis labels. */
const RIGHT = 44;
/** Space inside the plot so the first and last mark are not cut. */
const INSET = 8;
const MARK_WIDTH = 6;
const MIN_MARKS = 2;
/** A touch that moves less than this is still a tap, pt. */
const DRAG_START = 4;

/** One value per trip over the dates. A tap or a sideways drag selects the trip nearest to the finger. */
export const TrendChart = (props: TrendChartProps): React.JSX.Element => {
  const { title, valueText, note, marks, ticks, unit, reference, fromMs, toMs, width, selected } = props;
  const { onSelect, onStep, onDragging } = props;
  const plotWidth = width - RIGHT;
  /** The touch in progress: where it began, and whether it has become a sideways drag. */
  const touch = useRef({ startX: 0, pageX: 0, pageY: 0, dragging: false });
  const min = ticks[0] ?? 0;
  const max = ticks[ticks.length - 1] ?? 1;
  const span = Math.max(1, toMs - fromMs);
  const x = (atMs: number): number => INSET + ((atMs - fromMs) / span) * (plotWidth - 2 * INSET);
  const y = (value: number): number => INSET + ((max - value) / (max - min)) * (PLOT_HEIGHT - 2 * INSET);

  if (marks.length < MIN_MARKS) {
    return (
      <View style={styles.chart}>
        <Text style={styles.title}>{title}</Text>
        <Text style={text.muted}>{M.trends.needsTwo}</Text>
      </View>
    );
  }

  const selectAt = (chartX: number): void => {
    const atMs = fromMs + ((chartX - INSET) / (plotWidth - 2 * INSET)) * span;
    const mark = nearestByTime(marks, atMs);
    if (mark !== null) onSelect(mark.tripId);
  };
  const onGrant = ({ nativeEvent }: GestureResponderEvent): void => {
    const { locationX, pageX, pageY } = nativeEvent;
    touch.current = { startX: locationX, pageX, pageY, dragging: false };
  };
  const onMove = ({ nativeEvent }: GestureResponderEvent): void => {
    const dx = nativeEvent.pageX - touch.current.pageX;
    const dy = nativeEvent.pageY - touch.current.pageY;
    if (!touch.current.dragging && Math.abs(dx) > DRAG_START && Math.abs(dx) > Math.abs(dy)) {
      touch.current.dragging = true;
      onDragging(true);
    }
    if (touch.current.dragging) selectAt(touch.current.startX + dx);
  };
  const onRelease = ({ nativeEvent }: GestureResponderEvent): void => {
    const moved = Math.abs(nativeEvent.pageY - touch.current.pageY) > DRAG_START;
    if (!touch.current.dragging && !moved) selectAt(touch.current.startX);
    onDragging(false);
  };
  // The selected mark goes last, so a neighbour from the same day cannot cover it.
  const ordered = [...marks].sort(
    (a, b): number => Number(a.tripId === selected.tripId) - Number(b.tripId === selected.tripId),
  );

  return (
    <View style={styles.chart}>
      <Text style={styles.title}>{title}</Text>
      <Text style={text.body}>{valueText}</Text>
      <View
        accessible
        onStartShouldSetResponder={(): boolean => true}
        onResponderGrant={onGrant}
        onResponderMove={onMove}
        onResponderRelease={onRelease}
        onResponderTerminate={(): void => onDragging(false)}
        // A drag up or down belongs to the page; a sideways one stays here even when the finger drifts.
        onResponderTerminationRequest={(): boolean => !touch.current.dragging}
        accessibilityRole="adjustable"
        accessibilityLabel={M.trends.chart(title, marks.length)}
        accessibilityValue={{ text: valueText }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }: AccessibilityActionEvent): void =>
          onStep(nativeEvent.actionName === 'increment' ? 1 : -1)
        }
      >
        {/* Touches must land on the frame itself: their x is measured from it. */}
        <View pointerEvents="none">
          <Svg width={width} height={PLOT_HEIGHT + AXIS_HEIGHT}>
            {ticks.map(
              (tick: number): React.JSX.Element => (
                <React.Fragment key={tick}>
                  <Line x1={0} x2={plotWidth} y1={y(tick)} y2={y(tick)} stroke={COLORS.line} strokeWidth={0.75} />
                  <SvgText x={plotWidth + 6} y={y(tick) + 4} fontFamily={FONTS.regular} fontSize={13} fill={COLORS.muted}>
                    {`${tick < 0 ? '−' : ''}${Math.abs(tick)}${unit}`}
                  </SvgText>
                </React.Fragment>
              ),
            )}
            <Line x1={x(selected.atMs)} x2={x(selected.atMs)} y1={0} y2={PLOT_HEIGHT} stroke={COLORS.muted} strokeWidth={1} />
            {reference !== undefined && (
              <>
                <Line
                  x1={0}
                  x2={plotWidth}
                  y1={y(reference.value)}
                  y2={y(reference.value)}
                  stroke={COLORS.muted}
                  strokeWidth={1}
                  strokeDasharray="4 4"
                />
                {/* Drawn twice: the thick background copy keeps the lines behind it from crossing the words. */}
                {[COLORS.ground, 'none'].map(
                  (halo: string): React.JSX.Element => (
                    <SvgText
                      key={halo}
                      x={0}
                      y={y(reference.value) - 5}
                      fontFamily={FONTS.regular}
                      fontSize={13}
                      fill={COLORS.muted}
                      stroke={halo}
                      strokeWidth={5}
                    >
                      {reference.label}
                    </SvgText>
                  ),
                )}
              </>
            )}
            {ordered.map((mark: TrendMark): React.JSX.Element => {
              const color = mark.tripId === selected.tripId ? COLORS.text : COLORS.muted;
              if (mark.hollow === true) {
                return (
                  <Circle
                    key={mark.tripId}
                    cx={x(mark.atMs)}
                    cy={y(mark.low)}
                    r={MARK_WIDTH / 2 + 1}
                    fill={COLORS.ground}
                    stroke={color}
                    strokeWidth={1.75}
                  />
                );
              }
              return (
                <Line
                  key={mark.tripId}
                  x1={x(mark.atMs)}
                  x2={x(mark.atMs)}
                  y1={y(mark.low)}
                  // A zero-length line draws no cap on iOS; the extra keeps an equal low and high visible as a dot.
                  y2={y(mark.high) - 0.01}
                  stroke={color}
                  strokeWidth={MARK_WIDTH}
                  strokeLinecap="round"
                />
              );
            })}
            <SvgText x={0} y={PLOT_HEIGHT + 18} fontFamily={FONTS.regular} fontSize={13} fill={COLORS.muted}>
              {shortDate(fromMs)}
            </SvgText>
            <SvgText
              x={plotWidth}
              y={PLOT_HEIGHT + 18}
              textAnchor="end"
              fontFamily={FONTS.regular}
              fontSize={13}
              fill={COLORS.muted}
            >
              {shortDate(toMs)}
            </SvgText>
          </Svg>
        </View>
      </View>
      <Text style={styles.note}>{note}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  chart: { marginTop: 24 },
  title: { fontFamily: FONTS.semibold, fontSize: 17, lineHeight: 25, color: COLORS.text },
  note: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.muted, marginTop: 2 },
});
