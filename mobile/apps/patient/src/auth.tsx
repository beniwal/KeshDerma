import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiRequestError } from '@keshderma/shared'
import type { OtpRequestResponse, OtpVerifyResponse, PatientProfile, RegisterResponse, TokenPair } from '@keshderma/contract'
import { api, deviceInput, onSignedOut } from './api'
import { useLang } from './lang'

/**
 * Who is signed in. Sign-in: mobile number → SMS code → (new numbers) name. Browsing the clinic
 * and its services works without signing in; booking and "My appointments" need it.
 */
type State = { status: 'loading' } | { status: 'offline' } | { status: 'signed_out' } | { status: 'signed_in'; me: PatientProfile }

type Auth = {
  state: State
  me: PatientProfile | null
  requestCode: (phone: string) => Promise<OtpRequestResponse>
  /** Returns a registration ticket when the number is new. */
  verifyCode: (phone: string, code: string) => Promise<{ ticket: string } | null>
  register: (ticket: string, name: string, email: string | null) => Promise<void>
  updateProfile: (patch: Partial<Pick<PatientProfile, 'name' | 'email' | 'locale'>>) => Promise<void>
  signOut: () => Promise<void>
  deleteAccount: () => Promise<void>
  retry: () => void
}

const AuthContext = createContext<Auth | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const queryClient = useQueryClient()
  const { lang, setLang } = useLang()

  const loadMe = useCallback(async () => {
    const res = await api.get<PatientProfile>('/api/v1/patient/me')
    setState({ status: 'signed_in', me: res.data })
    await setLang(res.data.locale)
  }, [setLang])

  useEffect(() => {
    let alive = true
    ;(async () => {
      if (!(await api.hasSession())) return alive && setState({ status: 'signed_out' })
      try {
        await loadMe()
      } catch (err) {
        if (!alive) return
        setState(err instanceof ApiRequestError && err.isNetwork ? { status: 'offline' } : { status: 'signed_out' })
      }
    })()
    return () => {
      alive = false
    }
  }, [loadMe, attempt])

  useEffect(
    () =>
      onSignedOut(() => {
        queryClient.clear()
        setState({ status: 'signed_out' })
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
      async requestCode(phone) {
        return (await api.open<OtpRequestResponse>('POST', '/api/v1/patient/auth/otp/request', { body: { phone } })).data
      },
      async verifyCode(phone, code) {
        const res = (await api.open<OtpVerifyResponse>('POST', '/api/v1/patient/auth/otp/verify', { body: { phone, code, device: await deviceInput() } })).data
        if (res.status === 'register') return { ticket: res.registration_ticket }
        await finish(res.tokens)
        return null
      },
      async register(ticket, name, email) {
        const res = await api.open<RegisterResponse>('POST', '/api/v1/patient/auth/register', {
          body: { registration_ticket: ticket, name, email, locale: lang, device: await deviceInput() },
        })
        await finish(res.data.tokens)
      },
      async updateProfile(patch) {
        const res = await api.patch<PatientProfile>('/api/v1/patient/me', patch)
        setState({ status: 'signed_in', me: res.data })
        if (patch.locale) await setLang(patch.locale)
      },
      async signOut() {
        await api.signOut()
        queryClient.clear()
        setState({ status: 'signed_out' })
      },
      async deleteAccount() {
        await api.del('/api/v1/patient/me')
        await api.signOut()
        queryClient.clear()
        setState({ status: 'signed_out' })
      },
      retry: () => {
        setState({ status: 'loading' })
        setAttempt((n) => n + 1)
      },
    }
  }, [state, finish, queryClient, lang, setLang])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth outside AuthProvider')
  return auth
}
