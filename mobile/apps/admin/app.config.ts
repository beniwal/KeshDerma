import type { ExpoConfig } from 'expo/config'

/**
 * KeshDerma Admin, the staff app. Store set-up and release steps: docs/STORE-SUBMISSION.md.
 *
 * - The bundle ids are placeholders until the clinic's Apple and Google accounts exist; they can't
 *   change once the app is published.
 * - PROJECT_ID is filled in once, after `npx eas-cli init` creates the Expo project (it is not a secret).
 * - Icons and the splash image come from `node scripts/app-icons.mjs` (repo root).
 * - iPhone only for now: iPads run it scaled up, and the stores need no iPad screenshots.
 */
const PROJECT_ID = ''
const projectId = process.env.EAS_PROJECT_ID || PROJECT_ID || undefined
const GREEN = '#0b3d1b'

const config: ExpoConfig = {
  name: 'KeshDerma Admin',
  slug: 'keshderma-admin',
  scheme: 'keshderma-admin',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  runtimeVersion: { policy: 'fingerprint' },
  ios: {
    bundleIdentifier: 'com.keshderma.admin',
    supportsTablet: false,
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
    // Apple's "required reason" APIs, as declared by the libraries the app ships (React Native and
    // Expo modules). Declared again here because App Store uploads can flag a missing app-level
    // manifest (ITMS-91053). Re-check after SDK upgrades: docs/STORE-SUBMISSION.md.
    privacyManifests: {
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1', '0A2A.1', '3B52.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['E174.1', '85F4.1'] },
      ],
    },
  },
  android: {
    package: 'com.keshderma.admin',
    // APKs installed outside Google Play only update when the number goes up; the APK workflow sets it.
    ...(process.env.ANDROID_VERSION_CODE ? { versionCode: Number(process.env.ANDROID_VERSION_CODE) } : {}),
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', monochromeImage: './assets/adaptive-mono.png', backgroundColor: GREEN },
    // Firebase config for push on Android: an EAS "file" environment variable (see the guide).
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON,
    // From Expo's template; the app needs none of them (the Data safety form lists what it does use).
    blockedPermissions: ['android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE'],
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-web-browser',
    'expo-status-bar',
    ['expo-splash-screen', { image: './assets/splash.png', imageWidth: 180, backgroundColor: GREEN }],
    ['expo-local-authentication', { faceIDPermission: 'Unlock the KeshDerma admin app with Face ID.' }],
    ['expo-notifications', { icon: './assets/notification-icon.png', color: '#14502a' }],
    // Signs APKs with the clinic's key when the APK workflow provides it.
    '../../plugins/release-signing.js',
  ],
  extra: {
    // The clinic's live site; set EXPO_PUBLIC_API_URL for a staging build.
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? 'https://keshderma.scriptertech.net',
    // Offered by the hidden server switch (tap the version 7 times, on the sign-in screen or in
    // Settings), e.g. for App Review. Set in eas.json once staging exists.
    stagingApiUrl: process.env.EXPO_PUBLIC_STAGING_API_URL || null,
    ...(projectId ? { eas: { projectId } } : {}),
  },
  ...(projectId ? { updates: { url: `https://u.expo.dev/${projectId}` } } : {}),
}

export default config
