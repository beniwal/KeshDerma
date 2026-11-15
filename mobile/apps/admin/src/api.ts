import Constants from 'expo-constants'
import * as Crypto from 'expo-crypto'
import * as Device from 'expo-device'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { createApiClient, type StoredTokens } from '@keshderma/shared'
import type { Device as DeviceInput } from '@keshderma/contract'

/**
 * The app's API client. Tokens and the install id live in the phone's secure storage (Keychain /
 * Keystore). The server can be switched to staging for testing and App Review.
 */
const TOKENS_KEY = 'kd.admin.tokens'
const INSTALL_KEY = 'kd.admin.install'
const SERVER_KEY = 'kd.admin.server'

type Extra = { apiUrl?: string; stagingApiUrl?: string | null }
const extra = (Constants.expoConfig?.extra ?? {}) as Extra
export const LIVE_URL = extra.apiUrl ?? 'https://keshderma.scriptertech.net'
export const STAGING_URL = extra.stagingApiUrl ?? null
export const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0'

let baseUrl = LIVE_URL
let installId: string | null = null

export type Server = 'live' | 'staging'

/** Reads the saved server choice; call once at start-up. */
export async function loadServer(): Promise<Server> {
  const saved = await SecureStore.getItemAsync(SERVER_KEY)
  baseUrl = saved === 'staging' && STAGING_URL ? STAGING_URL : LIVE_URL
  return currentServer()
}

export function currentServer(): Server {
  return baseUrl === LIVE_URL ? 'live' : 'staging'
}

/** Switching servers signs the phone out first (tokens belong to one server). */
export async function setServer(server: Server): Promise<void> {
  await api.signOut()
  baseUrl = server === 'staging' && STAGING_URL ? STAGING_URL : LIVE_URL
  await SecureStore.setItemAsync(SERVER_KEY, server)
}

async function getInstallId(): Promise<string> {
  installId ??= await SecureStore.getItemAsync(INSTALL_KEY)
  if (!installId) {
    installId = Crypto.randomUUID()
    await SecureStore.setItemAsync(INSTALL_KEY, installId)
  }
  return installId
}

const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'other'

/** What sign-in tells the server about this phone (shown on the owner's devices list). */
export async function deviceInput(): Promise<DeviceInput> {
  return { install_id: await getInstallId(), name: (Device.deviceName ?? Device.modelName ?? undefined)?.slice(0, 80), platform }
}

const signedOutListeners = new Set<(code: string) => void>()

/** Called when the server ends the session (deactivated, signed out from another device, expired). */
export function onSignedOut(listener: (code: string) => void): () => void {
  signedOutListeners.add(listener)
  return () => signedOutListeners.delete(listener)
}

export const api = createApiClient({
  baseUrl: () => baseUrl,
  app: 'admin',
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
