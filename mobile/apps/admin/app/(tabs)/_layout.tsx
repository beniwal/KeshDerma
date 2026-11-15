import type { ColorValue } from 'react-native'
import { Tabs } from 'expo-router'
import Ionicons from '@expo/vector-icons/Ionicons'
import { colors } from '@keshderma/shared'
import { useAuth } from '@/auth'

type IconName = keyof typeof Ionicons.glyphMap

const icon = (name: IconName) =>
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} color={color as string} size={size} />
  }

export default function TabsLayout() {
  const { can } = useAuth()
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.ivory },
        headerTintColor: colors.green900,
        headerShadowVisible: false,
        tabBarActiveTintColor: colors.green800,
        tabBarInactiveTintColor: colors.subtle,
        tabBarStyle: { backgroundColor: colors.paper, borderTopColor: colors.line },
        sceneStyle: { backgroundColor: colors.ivory },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: icon('today-outline'), href: can('dashboard') ? undefined : null }} />
      <Tabs.Screen name="appointments" options={{ title: 'Appointments', tabBarIcon: icon('calendar-outline'), href: can('appointments') ? undefined : null }} />
      <Tabs.Screen name="patients" options={{ title: 'Patients', tabBarIcon: icon('people-outline'), href: can('patients') ? undefined : null }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon('menu-outline') }} />
    </Tabs>
  )
}
