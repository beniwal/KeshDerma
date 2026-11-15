import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { AndroidImportance } from 'expo-notifications'
import { Platform } from 'react-native'
import type { Href } from 'expo-router'
import type { PushTokenResponse } from '@keshderma/contract'
import { api } from './api'

/**
 * Staff alerts (new bookings, payments, enquiries, low ratings). The phone's Expo push token is
 * saved with this sign-in's session, so signing out stops the alerts.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
})

/** Asks for permission (once) and registers this phone. Returns false when alerts can't be turned on. */
export async function registerForPush(): Promise<boolean> {
  if (!Device.isDevice) return false
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId
  if (!projectId) {
    console.warn('[push] No EAS project id yet (EAS_PROJECT_ID), so alerts are off in this build.')
    return false
  }
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', { name: 'Clinic alerts', importance: AndroidImportance.HIGH })
  }
  let { status } = await Notifications.getPermissionsAsync()
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status
  if (status !== 'granted') {
    await api.put<PushTokenResponse>('/api/v1/staff/push-token', { push_token: null }).catch(() => undefined)
    return false
  }
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data
  await api.put<PushTokenResponse>('/api/v1/staff/push-token', { push_token: token })
  return true
}

/** Where tapping an alert should go, from the data the server attached. */
export function routeForNotification(data: Record<string, unknown> | undefined): Href | null {
  if (!data) return null
  if (typeof data.appointment_id === 'string') return { pathname: '/appointment/[id]', params: { id: data.appointment_id } }
  if (typeof data.payment_id === 'string') return { pathname: '/payment/[id]', params: { id: data.payment_id } }
  if (typeof data.enquiry_id === 'string') return { pathname: '/enquiry/[id]', params: { id: data.enquiry_id } }
  if (data.kind === 'feedback') return '/feedback'
  if (data.kind === 'payment_issue') return '/payments'
  return null
}
