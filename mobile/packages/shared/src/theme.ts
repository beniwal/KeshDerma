/** Brand colours, the same tokens as the website (src/app/globals.css). */
export const colors = {
  green950: '#062a12',
  green900: '#0b3d1b',
  green800: '#14502a',
  green700: '#1e6232',
  green600: '#2e7838',
  green200: '#c6dbbf',
  green100: '#dde9d8',
  green50: '#eff5ec',
  gold800: '#7a5208',
  gold700: '#8e6210',
  gold600: '#a87818',
  gold200: '#eedcaa',
  gold100: '#f6ebd0',
  gold50: '#fbf5e6',
  ivory: '#fbf8f1',
  cream: '#f4f0e6',
  paper: '#ffffff',
  line: '#e6e0d2',
  lineStrong: '#d4ccb8',
  ink: '#151815',
  muted: '#5b5f58',
  subtle: '#8a8d86',
  danger: '#b3261e',
  danger50: '#fbeeed',
  blue: '#1d4e89',
  blue50: '#e8eff8',
} as const

/** Status chips: background and text colour per tone. */
export const tones = {
  green: { bg: colors.green50, fg: colors.green800 },
  gold: { bg: colors.gold50, fg: colors.gold800 },
  blue: { bg: colors.blue50, fg: colors.blue },
  danger: { bg: colors.danger50, fg: colors.danger },
  muted: { bg: colors.cream, fg: colors.muted },
} as const
export type Tone = keyof typeof tones

/** The tone for an appointment, payment, enquiry or message status. */
export function statusTone(status: string): Tone {
  switch (status) {
    case 'confirmed':
    case 'completed':
    case 'captured':
    case 'approved':
    case 'delivered':
    case 'read':
    case 'sent':
    case 'booked':
      return 'green'
    case 'held':
    case 'created':
    case 'authorized':
    case 'pending':
    case 'new':
    case 'queued':
    case 'partially_refunded':
      return 'gold'
    case 'contacted':
    case 'refunded':
      return 'blue'
    case 'cancelled':
    case 'no_show':
    case 'failed':
    case 'rejected':
      return 'danger'
    default:
      return 'muted'
  }
}
