import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { AndroidImportance } from 'expo-notifications'
import { Platform } from 'react-native'
import type { Href } from 'expo-router'
import type { PushTokenResponse } from '@keshderma/contract'
import { api } from './api'

/** Appointment reminders and updates. The token is saved with this sign-in, so signing out stops them. */
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
})

export async function registerForPush(): Promise<boolean> {
  if (!Device.isDevice) return false
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId
  if (!projectId) return false
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', { name: 'Appointments', importance: AndroidImportance.HIGH })
  }
  let { status } = await Notifications.getPermissionsAsync()
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status
  if (status !== 'granted') return false
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data
  await api.put<PushTokenResponse>('/api/v1/patient/push-token', { push_token: token })
  return true
}

export function routeForNotification(data: Record<string, unknown> | undefined): Href | null {
  if (data && typeof data.appointment_id === 'string') return { pathname: '/appointment/[id]', params: { id: data.appointment_id } }
  return data?.kind ? '/appointments' : null
}
