import { useEffect, useState } from 'react'
import { Stack, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as Notifications from 'expo-notifications'
import * as SplashScreen from 'expo-splash-screen'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ApiRequestError, colors } from '@keshderma/shared'
import { Button, Loading, Screen, T } from '@keshderma/ui'
import { AuthProvider, useAuth } from '@/auth'
import { LanguageProvider, useLang } from '@/lang'
import { registerForPush, routeForNotification } from '@/push'

// Keep the splash screen up until the saved sign-in has been checked (hidden in Routes).
SplashScreen.preventAutoHideAsync().catch(() => undefined)

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, retry: (count, err) => count < 2 && !(err instanceof ApiRequestError && err.status >= 400 && err.status < 500) },
        },
      }),
  )
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <AuthProvider>
            <StatusBar style="dark" />
            <Routes />
          </AuthProvider>
        </LanguageProvider>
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
  const { state, retry } = useAuth()
  const { s } = useLang()
  const router = useRouter()
  const signedIn = state.status === 'signed_in'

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
        <T variant="title">{s.common.offlineTitle}</T>
        <T variant="small">{s.common.offlineLead}</T>
        <Button title={s.common.tryAgain} onPress={retry} />
      </Screen>
    )
  }

  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" options={{ title: s.signIn.title, presentation: 'modal' }} />
        <Stack.Screen name="code" options={{ title: s.signIn.codeTitle }} />
        <Stack.Screen name="register" options={{ title: s.signIn.registerTitle }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="book" options={{ title: s.book.title }} />
        <Stack.Screen name="appointment/[id]" options={{ title: s.tabs.appointments }} />
        <Stack.Screen name="appointment/reschedule" options={{ title: s.appt.pickTime, presentation: 'modal' }} />
        <Stack.Screen name="profile-edit" options={{ title: s.profile.edit, presentation: 'modal' }} />
      </Stack.Protected>
    </Stack>
  )
}
