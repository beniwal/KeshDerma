import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import * as SecureStore from 'expo-secure-store'
import { getLocales } from 'expo-localization'
import { ApiRequestError } from '@keshderma/shared'
import { STRINGS, type Strings } from './strings'

/**
 * The app's language: the patient's choice (saved on the phone, and on their profile so WhatsApp
 * and email match), else the phone's language when it is Hindi, else English.
 */
export type Lang = 'en' | 'hi'
const KEY = 'kd.patient.lang'

type LangCtx = { lang: Lang; s: Strings; setLang: (l: Lang) => Promise<void> }
const Ctx = createContext<LangCtx | null>(null)

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(getLocales()[0]?.languageCode === 'hi' ? 'hi' : 'en')
  useEffect(() => {
    SecureStore.getItemAsync(KEY).then((saved) => {
      if (saved === 'en' || saved === 'hi') setLangState(saved)
    })
  }, [])
  const setLang = useCallback(async (l: Lang) => {
    setLangState(l)
    await SecureStore.setItemAsync(KEY, l)
  }, [])
  const value = useMemo(() => ({ lang, s: STRINGS[lang], setLang }), [lang, setLang])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLang(): LangCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useLang outside LanguageProvider')
  return ctx
}

/** A failure in the patient's language: known codes are translated, others use the generic text. */
export function errorText(err: unknown, s: Strings, lang: Lang): string {
  if (err instanceof ApiRequestError) {
    if (err.isNetwork) return s.common.noConnection
    if (s.errors[err.code]) return s.errors[err.code]
    return lang === 'en' ? err.message : s.common.error
  }
  if (err && typeof err === 'object' && !(err instanceof Error) && typeof (err as { message?: unknown }).message === 'string') return (err as { message: string }).message
  return s.common.error
}
