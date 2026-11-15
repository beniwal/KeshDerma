import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiRequestError } from '@keshderma/shared'
import type { MfaEnrollResponse, StaffLoginResponse, StaffMeResponse, TokenPair } from '@keshderma/contract'
import { api, deviceInput, loadServer, onSignedOut } from './api'

/**
 * Who is signed in. Sign-in is email and password, then (when the account has it, or an owner must
 * set it up) a 6-digit code from an authenticator app. The password step returns a 5-minute ticket
 * for the code step.
 */
type State =
  | { status: 'loading' }
  | { status: 'offline' }
  | { status: 'signed_out'; notice?: string }
  | { status: 'mfa'; ticket: string; enroll: boolean }
  | { status: 'signed_in'; me: StaffMeResponse }

type Auth = {
  state: State
  me: StaffMeResponse | null
  can: (permission: string) => boolean
  signIn: (email: string, password: string) => Promise<void>
  startEnrollment: () => Promise<MfaEnrollResponse>
  verifyCode: (code: string) => Promise<void>
  cancelMfa: () => void
  signOut: () => Promise<void>
  retry: () => void
}

const AuthContext = createContext<Auth | null>(null)

const NOTICES: Record<string, string> = {
  session_revoked: 'You were signed out. Sign in again.',
  session_expired: 'Your session ended. Sign in again.',
  refresh_reused: 'For your security you were signed out. Sign in again.',
  mfa_required: 'Sign in again to confirm with your authenticator app.',
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const queryClient = useQueryClient()

  const loadMe = useCallback(async () => {
    const res = await api.get<StaffMeResponse>('/api/v1/staff/me')
    setState({ status: 'signed_in', me: res.data })
  }, [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      await loadServer()
      if (!(await api.hasSession())) return alive && setState({ status: 'signed_out' })
      try {
        await loadMe()
      } catch (err) {
        if (!alive) return
        if (err instanceof ApiRequestError && err.isNetwork) setState({ status: 'offline' })
        else setState({ status: 'signed_out', notice: err instanceof ApiRequestError ? NOTICES[err.code] : undefined })
      }
    })()
    return () => {
      alive = false
    }
  }, [loadMe, attempt])

  useEffect(
    () =>
      onSignedOut((code) => {
        queryClient.clear()
        setState({ status: 'signed_out', notice: NOTICES[code] ?? NOTICES.session_revoked })
      }),
    [queryClient],
  )

  const finish = useCallback(
    async (tokens: TokenPair) => {
      await api.setTokens(tokens)
      await loadMe()
    },
    [loadMe],
  )

  const value = useMemo<Auth>(() => {
    const me = state.status === 'signed_in' ? state.me : null
    return {
      state,
      me,
      can: (p) => Boolean(me?.permissions[p]),
      async signIn(email, password) {
        const res = await api.open<StaffLoginResponse>('POST', '/api/v1/staff/auth/login', { body: { email, password, device: await deviceInput() } })
        const data = res.data
        if (data.status === 'ok') await finish(data.tokens)
        else setState({ status: 'mfa', ticket: data.mfa_ticket, enroll: data.status === 'mfa_enroll_required' })
      },
      async startEnrollment() {
        if (state.status !== 'mfa') throw new Error('Not signing in')
        return (await api.open<MfaEnrollResponse>('POST', '/api/v1/staff/auth/mfa/enroll', { body: { mfa_ticket: state.ticket } })).data
      },
      async verifyCode(code) {
        if (state.status !== 'mfa') throw new Error('Not signing in')
        const res = await api.open<{ tokens: TokenPair }>('POST', '/api/v1/staff/auth/mfa/verify', { body: { mfa_ticket: state.ticket, code, device: await deviceInput() } })
        await finish(res.data.tokens)
      },
      cancelMfa: () => setState({ status: 'signed_out' }),
      async signOut() {
        await api.signOut()
        queryClient.clear()
        setState({ status: 'signed_out' })
      },
      retry: () => {
        setState({ status: 'loading' })
        setAttempt((n) => n + 1)
      },
    }
  }, [state, finish, queryClient])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth outside AuthProvider')
  return auth
}

/** The signed-in staff member (only inside signed-in screens). */
export function useMe(): StaffMeResponse {
  const { me } = useAuth()
  if (!me) throw new Error('Not signed in')
  return me
}
