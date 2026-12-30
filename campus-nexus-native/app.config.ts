import type { ExpoConfig } from 'expo/config';

/**
 * The published Capacitor app owns `co.ke.campusnexus.app` and is signed with the release key.
 * Until this client replaces it, builds default to a separate "preview" identity so they install
 * next to the published app. Set APP_VARIANT=production only for a release-key signed build.
 */
const production = process.env.APP_VARIANT === 'production';
const id = production ? 'co.ke.campusnexus.app' : 'co.ke.campusnexus.app.preview';

const config: ExpoConfig = {
  name: production ? 'Campus Nexus' : 'Campus Nexus Preview',
  slug: 'campus-nexus-native',
  scheme: 'campusnexus',
  version: '3.13.0',
  // Screens are held upright by the navigator; full-screen documents may rotate.
  orientation: 'default',
  userInterfaceStyle: 'automatic',
  newArchEnabled: true,
  icon: './assets/icon.png',
  backgroundColor: '#F3F6FB',
  ios: {
    supportsTablet: true,
    bundleIdentifier: id,
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
  },
  android: {
    package: id,
    // The published app is at versionCode 136; a production build must always be higher.
    versionCode: Number(process.env.APP_VERSION_CODE || 300),
    softwareKeyboardLayoutMode: 'resize',
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#FFFFFF' },
    // Saved academic data and tokens must not leave the phone through cloud backup.
    allowBackup: false,
    // The preview installs its own updates; the published app gets them from its own channel.
    permissions: production ? [] : ['android.permission.REQUEST_INSTALL_PACKAGES'],
    // Added by the project template; nothing in the app uses them.
    blockedPermissions: ['READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'SYSTEM_ALERT_WINDOW', 'RECORD_AUDIO', 'MODIFY_AUDIO_SETTINGS'].map((p) => `android.permission.${p}`),
  },
  plugins: [
    'expo-background-task',
    ['expo-notifications', { icon: './assets/notification.png', color: '#0A3F8F', defaultChannel: 'default' }],
    'expo-font',
    // Plays lesson audio; the app never records.
    ['expo-audio', { microphonePermission: false }],
    'expo-secure-store',
    // Class check-in: a picture and the phone's position, only while checking in.
    ['expo-location', { locationWhenInUsePermission: 'Campus Nexus uses your location to check you in to a class.' }],
    ['expo-image-picker', { cameraPermission: 'Campus Nexus takes a picture when you check in to a class.', microphonePermission: false, photosPermission: false }],
    ['expo-local-authentication', { faceIDPermission: 'Use Face ID to unlock Campus Nexus.' }],
    ['expo-splash-screen', {
      image: './assets/splash.png', imageWidth: 220, resizeMode: 'contain',
      backgroundColor: '#FFFFFF', dark: { image: './assets/splash.png', backgroundColor: '#E8EEF8' },
    }],
  ],
};

export default config;
