import type { ReactNode } from 'react'
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ApiRequestError, colors, statusTone, tones, type Tone } from '@keshderma/shared'
import { APPOINTMENT_STATUS_LABELS } from '@keshderma/contract'

/** The small set of building blocks every screen uses, in the website's colours. */

/** What to tell people about a failure: the server's message, a form message ({ message }), or the fallback. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err instanceof ApiRequestError) return err.message
  if (err && typeof err === 'object' && !(err instanceof Error) && typeof (err as { message?: unknown }).message === 'string') return (err as { message: string }).message
  return fallback
}

/** A yes/no question before something that can't be undone. */
export function confirm(title: string, message: string, action = 'Continue', destructive = false, cancelLabel = 'Cancel'): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ]),
  )
}

export function Screen({
  children,
  refreshing,
  onRefresh,
  scroll = true,
  edges,
}: {
  children: ReactNode
  refreshing?: boolean
  onRefresh?: () => void
  scroll?: boolean
  edges?: ('top' | 'bottom')[]
}) {
  return (
    <SafeAreaView style={s.screen} edges={edges ?? []}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={s.screenContent}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.green700} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[s.screenContent, { flex: 1 }]}>{children}</View>
      )}
    </SafeAreaView>
  )
}

export function T({ children, variant = 'body', style, numberOfLines }: { children: ReactNode; variant?: keyof typeof text; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  return (
    <Text style={[text[variant], style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  )
}

export function Card({ title, right, children, padded = true, style }: { title?: string; right?: ReactNode; children: ReactNode; padded?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.card, style]}>
      {(title || right) && (
        <View style={s.cardHeader}>
          {title ? <T variant="heading">{title}</T> : <View />}
          {right}
        </View>
      )}
      <View style={padded ? s.cardBody : undefined}>{children}</View>
    </View>
  )
}

type ButtonVariant = 'primary' | 'light' | 'danger' | 'ghost'

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  style,
}: {
  title: string
  onPress: () => void
  variant?: ButtonVariant
  loading?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const v = buttonVariants[variant]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [s.button, v.box, (disabled || loading) && { opacity: 0.55 }, pressed && { opacity: 0.8 }, style]}
    >
      {loading ? <ActivityIndicator color={v.text.color} /> : <Text style={[s.buttonText, v.text]}>{title}</Text>}
    </Pressable>
  )
}

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <View style={s.field}>
      <T variant="label">{label}</T>
      {children}
      {error ? <T variant="error">{error}</T> : hint ? <T variant="small">{hint}</T> : null}
    </View>
  )
}

export function Input(props: TextInputProps & { invalid?: boolean }) {
  const { invalid, style, ...rest } = props
  return <TextInput placeholderTextColor={colors.subtle} {...rest} style={[s.input, invalid && { borderColor: colors.danger }, rest.multiline && { minHeight: 96, textAlignVertical: 'top' }, style]} />
}

export function Chip({ label, tone = 'muted' }: { label: string; tone?: Tone }) {
  return (
    <View style={[s.chip, { backgroundColor: tones[tone].bg }]}>
      <Text style={[s.chipText, { color: tones[tone].fg }]}>{label}</Text>
    </View>
  )
}

/** A status chip. Appointment statuses get their front-desk names unless a label is given (e.g. Hindi). */
export function StatusChip({ status, arrived, label, arrivedLabel = 'Arrived' }: { status: string; arrived?: boolean; label?: string; arrivedLabel?: string }) {
  if (arrived && status === 'confirmed') return <Chip label={arrivedLabel} tone="blue" />
  const text = label ?? (APPOINTMENT_STATUS_LABELS as Record<string, string>)[status] ?? status.replace(/_/g, ' ')
  return <Chip label={text} tone={statusTone(status)} />
}

export function Row({ title, subtitle, right, onPress, first }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode; onPress?: () => void; first?: boolean }) {
  const body = (
    <View style={[s.row, !first && s.rowDivider]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        {typeof title === 'string' ? <T variant="strong" numberOfLines={1}>{title}</T> : title}
        {subtitle ? typeof subtitle === 'string' ? <T variant="small" numberOfLines={2}>{subtitle}</T> : subtitle : null}
      </View>
      {right}
    </View>
  )
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => pressed && { backgroundColor: colors.ivory }}>
      {body}
    </Pressable>
  ) : (
    body
  )
}

/** Label–value pairs (appointment and payment details). */
export function Details({ items }: { items: [string, ReactNode][] }) {
  return (
    <View>
      {items
        .filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([label, value], i) => (
          <View key={label} style={[s.detail, i > 0 && s.rowDivider]}>
            <T variant="small" style={{ width: 110 }}>{label}</T>
            {typeof value === 'string' || typeof value === 'number' ? <T style={{ flex: 1 }}>{value}</T> : <View style={{ flex: 1 }}>{value}</View>}
          </View>
        ))}
    </View>
  )
}

export function Empty({ title, description }: { title: string; description?: string }) {
  return (
    <View style={s.empty}>
      <T variant="strong" style={{ textAlign: 'center' }}>{title}</T>
      {description ? <T variant="small" style={{ textAlign: 'center', marginTop: 4 }}>{description}</T> : null}
    </View>
  )
}

export function Loading() {
  return (
    <View style={s.empty}>
      <ActivityIndicator color={colors.green700} />
    </View>
  )
}

export function ErrorBox({ error, onRetry, retryLabel = 'Try again', fallback }: { error: unknown; onRetry?: () => void; retryLabel?: string; fallback?: string }) {
  return (
    <View style={[s.notice, { backgroundColor: tones.danger.bg }]}>
      <T style={{ color: tones.danger.fg }}>{errorMessage(error, fallback)}</T>
      {onRetry ? <Button title={retryLabel} variant="light" onPress={onRetry} style={{ marginTop: 10, alignSelf: 'flex-start' }} /> : null}
    </View>
  )
}

export function Notice({ text: message, tone = 'green' }: { text: string; tone?: Tone }) {
  return (
    <View style={[s.notice, { backgroundColor: tones[tone].bg }]}>
      <T style={{ color: tones[tone].fg }}>{message}</T>
    </View>
  )
}

/** A row of choices (tabs within a screen, filters, yes/no). */
export function Segmented<V extends string>({ options, value, onChange }: { options: { value: V; label: string; count?: number }[]; value: V; onChange: (v: V) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.segmented}>
      {options.map((o) => {
        const active = o.value === value
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(o.value)} style={[s.segment, active && s.segmentActive]}>
            <Text style={[s.segmentText, active && { color: colors.paper }]}>
              {o.label}
              {o.count !== undefined ? ` · ${o.count}` : ''}
            </Text>
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

export function Switch({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: value }} onPress={() => onChange(!value)} style={s.switchRow}>
      <View style={[s.checkbox, value && { backgroundColor: colors.green700, borderColor: colors.green700 }]}>{value ? <Text style={{ color: colors.paper, fontWeight: '700' }}>✓</Text> : null}</View>
      <T style={{ flex: 1 }}>{label}</T>
    </Pressable>
  )
}

export const text = StyleSheet.create({
  title: { fontSize: 26, fontWeight: '600', color: colors.green950 },
  heading: { fontSize: 16, fontWeight: '700', color: colors.ink },
  body: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  strong: { fontSize: 15, fontWeight: '600', color: colors.ink },
  small: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  label: { fontSize: 13, fontWeight: '600', color: colors.ink, marginBottom: 6 },
  error: { fontSize: 13, color: colors.danger, marginTop: 4 },
  big: { fontSize: 24, fontWeight: '700', color: colors.green900 },
})

const buttonVariants = {
  primary: StyleSheet.create({ box: { backgroundColor: colors.green700 }, text: { color: colors.paper } }),
  light: StyleSheet.create({ box: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineStrong }, text: { color: colors.ink } }),
  danger: StyleSheet.create({ box: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.danger }, text: { color: colors.danger } }),
  ghost: StyleSheet.create({ box: { backgroundColor: 'transparent' }, text: { color: colors.green800 } }),
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ivory },
  screenContent: { padding: 16, gap: 14, paddingBottom: 40 },
  card: { backgroundColor: colors.paper, borderRadius: 16, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  cardBody: { padding: 16 },
  button: { minHeight: 46, borderRadius: 999, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 15, fontWeight: '600' },
  field: { marginBottom: 14 },
  input: { borderWidth: 1, borderColor: colors.lineStrong, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, color: colors.ink, backgroundColor: colors.paper },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
  chipText: { fontSize: 12, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  detail: { flexDirection: 'row', gap: 10, paddingVertical: 9 },
  empty: { paddingVertical: 32, paddingHorizontal: 16, alignItems: 'center' },
  notice: { borderRadius: 12, padding: 12 },
  segmented: { gap: 8, paddingVertical: 2 },
  segment: { borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper, paddingHorizontal: 14, paddingVertical: 8 },
  segmentActive: { backgroundColor: colors.green800, borderColor: colors.green800 },
  segmentText: { fontSize: 14, fontWeight: '500', color: colors.muted },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
})
