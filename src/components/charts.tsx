import { useState } from 'react';
import { Pressable, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { colors, space } from './theme';
import { CategoryBadge, T } from './ui';

import { formatDate, formatMonth, type DateString } from '@/lib/dates';
import { formatMoney } from '@/lib/money';

const peso = (amount: number) => formatMoney(amount, { trim: true });

/** Amounts by category, one colour because length carries the value and the name carries identity. */
export function CategoryBars({ rows }: { rows: { categoryId: number; name: string; icon: string; color: string; total: number; share: number }[] }) {
  const largest = rows[0]?.total ?? 1;
  return (
    <View style={{ gap: space.md }}>
      {rows.map((row) => {
        const share = `${Math.round(row.share * 100)}%`;
        return (
          <View key={row.categoryId} accessible accessibilityLabel={`${row.name}, ${peso(row.total)}, ${share}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <CategoryBadge icon={row.icon} color={row.color} size={36} />
            <View style={{ flex: 1, gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
                <T numberOfLines={1} style={{ flex: 1 }}>
                  {row.name}
                </T>
                <T variant="strong">{peso(row.total)}</T>
                <T color={colors.muted} style={{ width: 42, textAlign: 'right' }}>
                  {share}
                </T>
              </View>
              <View style={{ height: 8, width: `${Math.max(1, (row.total / largest) * 100)}%`, backgroundColor: colors.spending, borderTopRightRadius: 4, borderBottomRightRadius: 4 }} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const Key = ({ color, label, value }: { color: string; label: string; value: string }) => (
  <View style={{ flex: 1 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <T variant="small" color={colors.muted}>
        {label}
      </T>
    </View>
    <T variant="heading">{value}</T>
  </View>
);

const COLUMN_HEIGHT = 140;

/** Tap a month to read its amounts. */
export function FlowColumns({ months }: { months: { month: DateString; income: number; expense: number }[] }) {
  const [picked, setPicked] = useState(months.length - 1);
  const largest = Math.max(1, ...months.flatMap((m) => [m.income, m.expense]));
  const selected = months[Math.min(picked, months.length - 1)];
  const bar = (value: number, color: string) => (
    <View style={{ width: 12, height: value === 0 ? 2 : Math.max(4, (value / largest) * COLUMN_HEIGHT), backgroundColor: value === 0 ? colors.line : color, borderTopLeftRadius: value ? 4 : 0, borderTopRightRadius: value ? 4 : 0 }} />
  );
  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: space.xs }}>
        <T color={colors.muted}>{formatMonth(selected.month)}</T>
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Key color={colors.income} label="Income" value={peso(selected.income)} />
          <Key color={colors.spending} label="Spending" value={peso(selected.expense)} />
        </View>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {months.map((m, i) => (
          <Pressable
            key={m.month}
            accessibilityRole="button"
            accessibilityLabel={`${formatMonth(m.month)}, income ${peso(m.income)}, spending ${peso(m.expense)}`}
            accessibilityState={{ selected: i === picked }}
            onPress={() => setPicked(i)}
            style={{ flex: 1, gap: space.sm, alignItems: 'center', borderRadius: 10, paddingVertical: space.sm, backgroundColor: i === picked ? colors.raised : 'transparent' }}>
            <View style={{ height: COLUMN_HEIGHT, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
              {bar(m.income, colors.income)}
              {bar(m.expense, colors.spending)}
            </View>
            <T variant="small" color={i === picked ? colors.text : colors.muted}>
              {formatMonth(m.month).slice(0, 3)}
            </T>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const LINE_HEIGHT = 140;
const PAD = 8;

/** Drag across the line to read earlier months. */
export function NetWorthLine({ points }: { points: { date: DateString; value: number }[] }) {
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState(points.length - 1);
  const values = points.map((p) => p.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const x = (i: number) => PAD + (i / Math.max(1, points.length - 1)) * (width - PAD * 2);
  const y = (value: number) => (high === low ? LINE_HEIGHT / 2 : PAD + (1 - (value - low) / (high - low)) * (LINE_HEIGHT - PAD * 2));
  const selected = points[Math.min(picked, points.length - 1)];
  const change = selected.value - points[0].value;
  const choose = (e: GestureResponderEvent) => {
    const i = Math.round(((e.nativeEvent.locationX - PAD) / (width - PAD * 2)) * (points.length - 1));
    setPicked(Math.min(points.length - 1, Math.max(0, i)));
  };
  return (
    <View style={{ gap: space.md }}>
      <View>
        <T color={colors.muted}>{picked === points.length - 1 ? 'Today' : formatDate(selected.date)}</T>
        <T variant="title">{peso(selected.value)}</T>
        {picked > 0 && change !== 0 && (
          <T variant="small" color={colors.muted}>
            {peso(Math.abs(change))} {change > 0 ? 'more' : 'less'} than {formatDate(points[0].date)}
          </T>
        )}
      </View>
      <View
        accessible
        accessibilityLabel={`Net worth: ${points.map((p) => `${formatDate(p.date)} ${peso(p.value)}`).join(', ')}`}
        style={{ height: LINE_HEIGHT }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={choose}
        onResponderMove={choose}>
        {width > 0 && (
          <Svg width={width} height={LINE_HEIGHT} pointerEvents="none">
            <Line x1={x(picked)} x2={x(picked)} y1={0} y2={LINE_HEIGHT} stroke={colors.line} strokeWidth={1} />
            <Path d={`M${points.map((p, i) => `${x(i)},${y(p.value)}`).join('L')}`} stroke={colors.income} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            <Circle cx={x(picked)} cy={y(selected.value)} r={5} fill={colors.income} stroke={colors.surface} strokeWidth={2} />
          </Svg>
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T variant="small" color={colors.muted}>
          {formatDate(points[0].date)}
        </T>
        <T variant="small" color={colors.muted}>
          Today
        </T>
      </View>
    </View>
  );
}
