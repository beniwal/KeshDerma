import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { colors, formatTime, relativeDay } from '@keshderma/shared'
import type { AvailabilityResponse } from '@keshderma/contract'
import { Empty, Segmented, T } from './ui'

const CLOSED: Record<string, string> = {
  closed: 'Closed',
  holiday: 'Holiday',
  leave: 'Doctor on leave',
  past: 'Past',
  beyond_horizon: 'Not open for booking yet',
  full: 'Fully booked',
}

/** Words the picker shows; English by default (the patient app passes Hindi when chosen). */
export type SlotLabels = {
  day?: (date: string) => string
  closed?: (reason: string, note: string | null) => string
  noTimes?: string
  noDates?: string
}

/** Days across the top, then that day's free times. Times are always India time. */
export function SlotPicker({
  days,
  selected,
  onSelect,
  labels = {},
}: {
  days: AvailabilityResponse['days']
  selected: string | null
  onSelect: (start: string) => void
  labels?: SlotLabels
}) {
  const open = days.filter((d) => d.available_count > 0)
  const [day, setDay] = useState(open[0]?.date ?? days[0]?.date ?? '')
  const current = days.find((d) => d.date === day)
  const dayLabel = labels.day ?? ((d: string) => relativeDay(d))
  const closedLabel = labels.closed ?? ((r: string, note: string | null) => `${CLOSED[r] ?? 'Closed'}${note ? ` · ${note}` : ''}`)
  if (!open.length) return <Empty title={labels.noDates ?? 'No free times in the coming weeks'} />
  return (
    <View style={{ gap: 12 }}>
      <Segmented
        value={day}
        onChange={setDay}
        options={days.filter((d) => d.available_count > 0 || d.date === day).map((d) => ({ value: d.date, label: dayLabel(d.date), count: d.available_count }))}
      />
      {current && current.available_count > 0 ? (
        <View style={styles.grid}>
          {current.slots
            .filter((s) => s.available)
            .map((s) => {
              const active = s.start === selected
              return (
                <Pressable key={s.start} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => onSelect(s.start)} style={[styles.slot, active && styles.slotActive]}>
                  <Text style={[styles.slotText, active && { color: colors.paper }]}>{formatTime(s.start)}</Text>
                </Pressable>
              )
            })}
        </View>
      ) : (
        <T variant="small">{current?.closed ? closedLabel(current.closed, current.closed_note) : (labels.noTimes ?? 'No free times on this day.')}</T>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slot: { borderWidth: 1, borderColor: colors.lineStrong, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, minWidth: 92, alignItems: 'center', backgroundColor: colors.paper },
  slotActive: { backgroundColor: colors.green700, borderColor: colors.green700 },
  slotText: { fontSize: 15, fontWeight: '600', color: colors.ink },
})
