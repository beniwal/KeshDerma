import 'server-only'
import bcrypt from 'bcryptjs'
import { z } from 'zod'

export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters.')
  .regex(/[A-Za-z]/, 'Include a letter.')
  .regex(/\d/, 'Include a number.')

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 12)
}

// Compared when the email is unknown too, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12)

export function checkPassword(password: string, hash: string | null | undefined): boolean {
  return bcrypt.compareSync(password, hash ?? DUMMY_HASH) && Boolean(hash)
}
