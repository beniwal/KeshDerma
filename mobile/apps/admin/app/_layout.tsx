import { useEffect, useState } from 'react'
import { Stack, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as Notifications from 'expo-notifications'
import * as SplashScreen from 'expo-splash-screen'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ApiRequestError, colors } from '@keshderma/shared'
import { AuthProvider, useAuth } from '@/auth'
import { BiometricLock } from '@/lock'
import { registerForPush, routeForNotification } from '@/push'
import { Button, Loading, Screen, T } from '@/ui'

// Keep the splash screen up until the saved sign-in has been checked (hidden in Routes).
SplashScreen.preventAutoHideAsync().catch(() => undefined)

/** Root: data cache, sign-in state, and the signed-in / signed-out route groups. */
export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // Don't retry what the server refused (403, 404, signed out); retry network trouble twice.
            retry: (count, err) => count < 2 && !(err instanceof ApiRequestError && err.status >= 400 && err.status < 500),
          },
        },
      }),
  )
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <StatusBar style="dark" />
          <Routes />
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  )
}

const headerOptions = {
  headerStyle: { backgroundColor: colors.ivory },
  headerTintColor: colors.green900,
  headerTitleStyle: { fontWeight: '600' as const },
  headerShadowVisible: false,
  contentStyle: { backgroundColor: colors.ivory },
  headerBackButtonDisplayMode: 'minimal' as const,
}

function Routes() {
  const { state, retry, signOut } = useAuth()
  const router = useRouter()
  const signedIn = state.status === 'signed_in'

  // Alerts: register once signed in, and open the right screen when one is tapped.
  useEffect(() => {
    if (!signedIn) return
    registerForPush().catch((err) => console.warn('[push] registration failed', err))
    const open = (res: Notifications.NotificationResponse) => {
      Notifications.clearLastNotificationResponse()
      const href = routeForNotification(res.notification.request.content.data as Record<string, unknown>)
      if (href) router.push(href)
    }
    // A tap that launched the app arrived before this listener existed.
    const launch = Notifications.getLastNotificationResponse()
    if (launch) open(launch)
    const sub = Notifications.addNotificationResponseReceivedListener(open)
    return () => sub.remove()
  }, [signedIn, router])

  useEffect(() => {
    if (state.status !== 'loading') SplashScreen.hide()
  }, [state.status])

  if (state.status === 'loading') return <Loading />
  if (state.status === 'offline') {
    return (
      <Screen scroll={false} edges={['top']}>
        <T variant="title">No connection</T>
        <T variant="small">The app couldn’t reach the clinic’s server. Check the internet and try again.</T>
        <Button title="Try again" onPress={retry} />
      </Screen>
    )
  }

  return (
    <BiometricLock onSignOut={signOut}>
      <Stack screenOptions={headerOptions}>
        {/* Signed-out phones go to sign-in. Without redirectTo, expo-router falls back to the
            shortest available route name, which opened the app on the code screen. */}
        <Stack.Protected guard={signedIn} redirectTo="/sign-in">
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="appointment/[id]" options={{ title: 'Appointment' }} />
          <Stack.Screen name="appointment/reschedule" options={{ title: 'Move appointment', presentation: 'modal' }} />
          <Stack.Screen name="appointment/cancel" options={{ title: 'Cancel appointment', presentation: 'modal' }} />
          <Stack.Screen name="walk-in" options={{ title: 'New walk-in', presentation: 'modal' }} />
          <Stack.Screen name="patient/[id]" options={{ title: 'Patient' }} />
          <Stack.Screen name="patient/edit" options={{ title: 'Edit patient', presentation: 'modal' }} />
          <Stack.Screen name="enquiries" options={{ title: 'Enquiries' }} />
          <Stack.Screen name="enquiry/[id]" options={{ title: 'Enquiry' }} />
          <Stack.Screen name="payments" options={{ title: 'Payments' }} />
          <Stack.Screen name="payment/[id]" options={{ title: 'Payment' }} />
          <Stack.Screen name="desk-payment" options={{ title: 'Desk payment', presentation: 'modal' }} />
          <Stack.Screen name="payment-link" options={{ title: 'Payment link', presentation: 'modal' }} />
          <Stack.Screen name="feedback" options={{ title: 'Feedback' }} />
          <Stack.Screen name="messages" options={{ title: 'Messages log' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
          {/* Only while a sign-in is waiting for the authenticator code. */}
          <Stack.Protected guard={state.status === 'mfa'} redirectTo="/sign-in">
            <Stack.Screen name="mfa" options={{ title: 'Two-factor sign-in' }} />
          </Stack.Protected>
        </Stack.Protected>
      </Stack>
    </BiometricLock>
  )
}
