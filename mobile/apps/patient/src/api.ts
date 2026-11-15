import Constants from 'expo-constants'
import * as Crypto from 'expo-crypto'
import * as Device from 'expo-device'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { createApiClient, type StoredTokens } from '@keshderma/shared'
import type { Device as DeviceInput } from '@keshderma/contract'

/** The patient app's API client. Tokens and the install id live in the phone's secure storage. */
const TOKENS_KEY = 'kd.patient.tokens'
const INSTALL_KEY = 'kd.patient.install'

export const SITE_URL = ((Constants.expoConfig?.extra ?? {}) as { apiUrl?: string }).apiUrl ?? 'https://keshderma.scriptertech.net'
export const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0'

let installId: string | null = null
async function getInstallId(): Promise<string> {
  installId ??= await SecureStore.getItemAsync(INSTALL_KEY)
  if (!installId) {
    installId = Crypto.randomUUID()
    await SecureStore.setItemAsync(INSTALL_KEY, installId)
  }
  return installId
}

const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'other'

export async function deviceInput(): Promise<DeviceInput> {
  return { install_id: await getInstallId(), name: (Device.modelName ?? undefined)?.slice(0, 80), platform }
}

const signedOutListeners = new Set<(code: string) => void>()
export function onSignedOut(listener: (code: string) => void): () => void {
  signedOutListeners.add(listener)
  return () => signedOutListeners.delete(listener)
}

export const api = createApiClient({
  baseUrl: () => SITE_URL,
  app: 'patient',
  appVersion: APP_VERSION,
  platform,
  installId: getInstallId,
  tokens: {
    async load() {
      const raw = await SecureStore.getItemAsync(TOKENS_KEY)
      return raw ? (JSON.parse(raw) as StoredTokens) : null
    },
    async save(tokens) {
      if (tokens) await SecureStore.setItemAsync(TOKENS_KEY, JSON.stringify(tokens))
      else await SecureStore.deleteItemAsync(TOKENS_KEY)
    },
  },
  onSignedOut: (code) => signedOutListeners.forEach((l) => l(code)),
})
