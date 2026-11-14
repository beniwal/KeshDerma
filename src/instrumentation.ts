/** Runs once when the server starts. Starts the scheduled jobs (src/lib/scheduler.ts). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return
  const { startScheduler } = await import('./lib/scheduler')
  startScheduler()
}
