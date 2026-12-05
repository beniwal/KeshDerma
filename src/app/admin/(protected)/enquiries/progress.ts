/** How far a patient got with an online booking, for the enquiries list and detail. */
export function bookingProgress(status: string, appointment: { ref: string; status: string } | null | undefined): string {
  if (status === 'booked') return 'Online booking · booked'
  if (!appointment) return 'Online booking · no time chosen'
  if (appointment.status === 'held') return 'Online booking · paying now'
  if (appointment.status === 'expired') return 'Online booking · payment not completed'
  if (appointment.status === 'cancelled') return 'Online booking · cancelled'
  return `Online booking · ${appointment.status.replace(/_/g, ' ')}`
}
