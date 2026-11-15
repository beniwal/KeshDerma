import type { ColorValue } from 'react-native'
import { Tabs } from 'expo-router'
import Ionicons from '@expo/vector-icons/Ionicons'
import { colors } from '@keshderma/shared'
import { useLang } from '@/lang'

type IconName = keyof typeof Ionicons.glyphMap
const icon = (name: IconName) =>
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} color={color as string} size={size} />
  }

export default function TabsLayout() {
  const { s } = useLang()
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
      <Tabs.Screen name="index" options={{ title: s.tabs.home, headerShown: false, tabBarIcon: icon('home-outline') }} />
      <Tabs.Screen name="appointments" options={{ title: s.tabs.appointments, tabBarIcon: icon('calendar-outline') }} />
      <Tabs.Screen name="profile" options={{ title: s.tabs.profile, tabBarIcon: icon('person-outline') }} />
    </Tabs>
  )
}
