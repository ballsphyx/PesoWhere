import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, space } from '../theme';
import { Button, IconButton } from './button';
import { PickerRow } from './fields';
import { Icon } from './icon';
import { Sheet } from './sheet';
import { T } from './text';

import { useApp } from '@/db/provider';
import { addDays, addMonths, daysBetween, endOfMonth, formatDate, formatMonth, formatRange, relativeDate, startOfMonth, weekday, type DateString } from '@/lib/dates';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function Calendar({ start, end, today, onPick }: { start: DateString | null; end: DateString | null; today: DateString; onPick: (date: DateString) => void }) {
  const [month, setMonth] = useState(startOfMonth(start ?? today));
  const blanks = weekday(month);
  const count = daysBetween(month, endOfMonth(month)) + 1;
  return (
    <View>
      <View style={styles.monthRow}>
        <IconButton icon="chevron-left" label="Previous month" onPress={() => setMonth(addMonths(month, -1))} />
        <T variant="strong">{formatMonth(month)}</T>
        <IconButton icon="chevron-right" label="Next month" onPress={() => setMonth(addMonths(month, 1))} />
      </View>
      <View style={styles.grid}>
        {WEEKDAYS.map((day, i) => (
          <View key={i} style={styles.cell}>
            <T variant="small" color={colors.muted}>
              {day}
            </T>
          </View>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <View key={`blank${i}`} style={styles.cell} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const date = addDays(month, i);
          const edge = date === start || date === end;
          const inside = start !== null && end !== null && date > start && date < end;
          return (
            <Pressable
              key={date}
              accessibilityRole="button"
              accessibilityLabel={formatDate(date, '0001-01-01')}
              accessibilityState={{ selected: edge }}
              onPress={() => onPick(date)}
              style={[styles.cell, inside && { backgroundColor: colors.goldDim }]}>
              <View style={[styles.day, edge && { backgroundColor: colors.gold }, date === today && !edge && styles.today]}>
                <T color={edge ? colors.onGold : colors.text}>{i + 1}</T>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const icon = <Icon name="calendar" size={20} color={colors.muted} />;

export function DateField({ label = 'Date', value, onChange, onClear, placeholder = 'No date' }: {
  label?: string;
  value: DateString | null;
  onChange: (date: DateString) => void;
  onClear?: () => void;
  placeholder?: string;
}) {
  const { today } = useApp();
  const [open, setOpen] = useState(false);
  const pick = (date: DateString) => {
    onChange(date);
    setOpen(false);
  };
  return (
    <>
      <PickerRow label={label} value={value ? relativeDate(value, today) : placeholder} icon={icon} onPress={() => setOpen(true)} />
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        <Calendar start={value} end={null} today={today} onPick={pick} />
        <View style={{ flexDirection: 'row', gap: space.md }}>
          {onClear && (
            <Button label="No date" kind="secondary" grow onPress={() => { onClear(); setOpen(false); }} />
          )}
          <Button label="Today" kind="secondary" grow onPress={() => pick(today)} />
        </View>
      </Sheet>
    </>
  );
}

/** Pick the first day, then the last. */
export function RangeField({ label, start, end, onChange }: { label: string; start: DateString; end: DateString; onChange: (start: DateString, end: DateString) => void }) {
  const { today } = useApp();
  const [open, setOpen] = useState(false);
  const [first, setFirst] = useState<DateString | null>(null);
  const close = () => {
    setOpen(false);
    setFirst(null);
  };
  const pick = (date: DateString) => {
    if (first === null || date < first) return setFirst(date);
    onChange(first, date);
    close();
  };
  const days = daysBetween(start, end) + 1;
  return (
    <>
      <PickerRow label={label} value={`${formatRange(start, end)} (${days} ${days === 1 ? 'day' : 'days'})`} icon={icon} onPress={() => setOpen(true)} />
      <Sheet visible={open} title={first ? 'Now choose the last day' : 'Choose the first day'} onClose={close}>
        <Calendar start={first ?? start} end={first ? null : end} today={today} onPick={pick} />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: 46, alignItems: 'center', justifyContent: 'center' },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 1.5, borderColor: colors.gold },
});
