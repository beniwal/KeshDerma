const { withAppBuildGradle } = require('expo/config-plugins')

/**
 * Signs Android release builds with the clinic's own key when KD_ANDROID_KEYSTORE is set, as the APK
 * workflow does (.github/workflows/android-apk.yml). Without it, release builds keep Expo's default
 * (the debug key), and EAS builds use the key EAS manages.
 *
 *   KD_ANDROID_KEYSTORE           path to the PKCS12 keystore
 *   KD_ANDROID_KEYSTORE_PASSWORD  its password (the key has the same one)
 *   KD_ANDROID_KEY_ALIAS          the key's alias
 *
 * Every APK of an app must be signed with the same key, or phones refuse to install it as an update.
 */
module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let gradle = cfg.modResults.contents
    if (gradle.includes('kdRelease')) return cfg

    // Expo's template signs release builds with the debug key; choose ours when it is given.
    const releaseUsesDebug = /(\brelease\s*\{[^}]*?)signingConfig signingConfigs\.debug/
    if (!gradle.includes('signingConfigs {') || !releaseUsesDebug.test(gradle)) {
      throw new Error('release-signing: android/app/build.gradle no longer looks as expected; update mobile/plugins/release-signing.js.')
    }
    gradle = gradle.replace(releaseUsesDebug, "$1signingConfig System.getenv('KD_ANDROID_KEYSTORE') ? signingConfigs.kdRelease : signingConfigs.debug")
    gradle = gradle.replace(
      'signingConfigs {',
      `signingConfigs {
        kdRelease {
            if (System.getenv('KD_ANDROID_KEYSTORE')) {
                storeFile file(System.getenv('KD_ANDROID_KEYSTORE'))
                storeType 'pkcs12'
                storePassword System.getenv('KD_ANDROID_KEYSTORE_PASSWORD')
                keyAlias System.getenv('KD_ANDROID_KEY_ALIAS')
                keyPassword System.getenv('KD_ANDROID_KEYSTORE_PASSWORD')
            }
        }`,
    )
    cfg.modResults.contents = gradle
    return cfg
  })
}
