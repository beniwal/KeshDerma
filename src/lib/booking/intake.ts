/**
 * Limits for the intake on the public booking form (shared by the form and the server action).
 * The form downsizes photos in the browser before sending; the server re-checks everything.
 */
export const INTAKE = {
  concernMin: 15,
  concernMax: 2000,
  previousTreatmentMin: 2,
  previousTreatmentMax: 1500,
  maxPhotos: 3,
  /** Per photo, as received. Downsized photos are far smaller; this covers browsers without JavaScript. */
  maxPhotoBytes: 10 * 1024 * 1024,
  photoTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
  /** Longest side and JPEG quality for the in-browser downsizing. */
  resizeMaxSide: 1600,
  resizeQuality: 0.82,
} as const

/** The photo files from a booking form submission: empty file inputs are dropped. */
export function intakePhotoFiles(fd: FormData): File[] {
  return fd.getAll('photos').filter((v): v is File => typeof v !== 'string' && v.size > 0)
}

/** True when the photos are within the count, type and size limits. */
export function validIntakePhotos(files: File[]): boolean {
  return (
    files.length <= INTAKE.maxPhotos &&
    files.every((f) => (INTAKE.photoTypes as readonly string[]).includes(f.type) && f.size <= INTAKE.maxPhotoBytes)
  )
}
