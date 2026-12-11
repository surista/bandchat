// Anchor dotenv to the file's directory rather than process.cwd().
// `eas build --local` evaluates app.config.js in a context where cwd
// isn't guaranteed to be the mobile/ directory, so the default lookup
// can silently miss .env — which manifested as GOOGLE_IOS_CLIENT_ID
// being undefined and Google Sign-In failing with a cryptic
// "GoogleService-Info.plist was not found" error (the user-visible
// symptom in v1.06.99–v1.07.01 production builds).
require('dotenv').config({ path: require('path').join(__dirname, '.env') });

const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

// RevenueCat/Google Sign-In pull in AppCheckCore, a Swift pod that depends on
// GoogleUtilities and RecaptchaInterop — neither defines an Objective-C
// module, which CocoaPods needs to build a Swift pod without use_frameworks!
// (this project uses the default static-library linkage). Without this,
// `pod install` hard-fails with "The following Swift pods cannot yet be
// integrated as static libraries" (broke the v1.07.57 iOS build).
// use_modular_headers! is CocoaPods' own suggested fix in that error message.
function withModularHeaders(config) {
  return withDangerousMod(config, [
    'ios',
    (config) => {
      const podfilePath = path.join(config.modRequest.platformProjectRoot, 'Podfile');
      let contents = fs.readFileSync(podfilePath, 'utf8');
      if (!contents.includes('use_modular_headers!')) {
        contents = contents.replace(/(platform :ios,[^\n]*\n)/, '$1use_modular_headers!\n');
        fs.writeFileSync(podfilePath, contents);
      }
      return config;
    },
  ]);
}

export default {
  expo: {
    name: 'BandChat',
    slug: 'bandchat',
    scheme: 'bandchat',
    version: '1.08.14',
    // 'default' (not 'portrait') so the Android manifest doesn't ship
    // screenOrientation="PORTRAIT" — Android 16 force-ignores that on
    // tablets/foldables anyway and Google Play flags it as a recommended
    // action. Phones are re-locked to portrait at runtime in App.js via
    // expo-screen-orientation; tablets and foldables are left free.
    orientation: 'default',
    icon: './assets/icon.png',
    userInterfaceStyle: 'automatic',
    description: 'Real-time communication and management app for bands. Channels, messaging, song management, setlists, calendar, and more.',
    splash: {
      image: './assets/splash-icon.png',
      resizeMode: 'contain',
      backgroundColor: '#1f2937',
    },
    notification: {
      icon: './assets/android-icon-monochrome.png',
      color: '#2BAC76',
      androidMode: 'default',
    },
    ios: {
      supportsTablet: true,
      bundleIdentifier: 'com.bandchat.mobile',
      buildNumber: '10814',
      associatedDomains: ['applinks:bandchat.vercel.app'],
      entitlements: {
        'com.apple.security.application-groups': ['group.com.bandchat.manager.mobile'],
      },
      infoPlist: {
        NSCameraUsageDescription: 'BandChat needs camera access to take photos for your profile and messages.',
        NSPhotoLibraryUsageDescription: 'BandChat needs photo library access to share images in messages and set your profile picture.',
        NSPhotoLibraryAddUsageDescription: 'BandChat needs permission to save images to your photo library.',
        NSMicrophoneUsageDescription: 'BandChat needs microphone access to record voice messages.',
        NSCalendarsUsageDescription: 'BandChat can add gigs and rehearsals to your device calendar.',
        NSCalendarsFullAccessUsageDescription: 'BandChat can add gigs and rehearsals to your device calendar.',
        NSFaceIDUsageDescription: 'BandChat uses Face ID to quickly unlock the app.',
        ITSAppUsesNonExemptEncryption: false,
        UIBackgroundModes: ['remote-notification'],
        UIRequiresFullScreen: false,
        'UISupportedInterfaceOrientations~ipad': [
          'UIInterfaceOrientationPortrait',
          'UIInterfaceOrientationPortraitUpsideDown',
          'UIInterfaceOrientationLandscapeLeft',
          'UIInterfaceOrientationLandscapeRight',
        ],
      },
    },
    android: {
      package: 'com.bandchat.mobile',
      // Firebase config for Android push (FCM). Without it Expo can't issue an
      // Android push token and every Android push silently never registers.
      // GOOGLE_SERVICES_JSON (an EAS file env var) takes precedence; otherwise
      // the committed mobile/google-services.json. Omitted when neither exists
      // so builds still succeed (just without Android push).
      ...((() => {
        const file = process.env.GOOGLE_SERVICES_JSON
          || (fs.existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : null);
        return file ? { googleServicesFile: file } : {};
      })()),
      softwareKeyboardLayoutMode: 'resize',
      versionCode: 10814,
      allowBackup: false,
      predictiveBackGestureEnabled: true,
      adaptiveIcon: {
        backgroundColor: '#1f2937',
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [
            {
              scheme: 'https',
              host: 'bandchat.vercel.app',
              pathPrefix: '/join/',
            },
            {
              scheme: 'https',
              host: 'bandchat.vercel.app',
              pathPrefix: '/workspace/',
            },
          ],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
      // No photo/video/audio *read* permissions: images are chosen through
      // the system photo picker (no permission needed) and expo-media-library
      // is only used write-only, to save an attachment to the gallery
      // (MediaLibrary.requestPermissionsAsync(true) — WRITE_EXTERNAL_STORAGE
      // on Android 12 and below, nothing on 13+).
      permissions: [
        'CAMERA',
        'RECORD_AUDIO',
        'READ_CALENDAR',
        'WRITE_CALENDAR',
        'VIBRATE',
        'INTERNET',
        'ACCESS_NETWORK_STATE',
      ],
      // expo-media-library, expo-image-picker, expo-file-system and expo-image
      // each declare some of these in their own library manifests / config
      // plugins. Blocking them (tools:node="remove") keeps them out of the
      // merged manifest whatever a dependency asks for. If a feature ever
      // needs to *read* the device library (not just pick or save), remove
      // the relevant entry here and pass `granularPermissions` to the
      // expo-media-library plugin below.
      blockedPermissions: [
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.READ_MEDIA_IMAGES',
        'android.permission.READ_MEDIA_VIDEO',
        'android.permission.READ_MEDIA_AUDIO',
        'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      ],
    },
    web: {
      favicon: './assets/favicon.png',
    },
    extra: {
      apiUrl: process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001/api',
      socketUrl: process.env.EXPO_PUBLIC_SOCKET_URL || 'http://localhost:3001',
      revenueCatApiKeyIos: process.env.EXPO_PUBLIC_REVENUECAT_IOS || '',
      revenueCatApiKeyAndroid: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID || '',
      googleWebClientId: process.env.GOOGLE_CLIENT_ID,
      googleIosClientId: process.env.GOOGLE_IOS_CLIENT_ID,
      turnstileSiteKey: process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY || '',
      eas: {
        projectId: 'd4038ff4-1904-4b0d-98a0-d8bcab2cb00f',
        build: {
          experimental: {
            ios: {
              appExtensions: [
                {
                  targetName: 'BandChatWidgets',
                  bundleIdentifier: 'com.bandchat.mobile.BandChatWidgets',
                  entitlements: {
                    'com.apple.security.application-groups': ['group.com.bandchat.manager.mobile'],
                  },
                },
              ],
            },
          },
        },
      },
    },
    plugins: [
      'expo-secure-store',
      'expo-asset',
      'expo-font',
      'expo-calendar',
      'expo-image-picker',
      'expo-notifications',
      [
        'expo-media-library',
        {
          // Default is ['photo', 'video', 'audio'], which adds
          // READ_MEDIA_IMAGES / _VIDEO / _AUDIO. Saving needs none of them.
          granularPermissions: [],
        },
      ],
      'expo-quick-actions',
      'expo-apple-authentication',
      [
        'expo-video',
        {
          supportsBackgroundPlayback: false,
          supportsPictureInPicture: true,
        },
      ],
      [
        'expo-share-intent',
        {
          iosActivationRules: {
            NSExtensionActivationSupportsImageWithMaxCount: 10,
            NSExtensionActivationSupportsMovieWithMaxCount: 0,
          },
          // Match iOS: images only. Without these the plugin defaults Android
          // to text/* — BandChat showed up for links/text (and did nothing,
          // since ShareReceiveScreen only handles images) but never for photos.
          androidIntentFilters: ['image/*'],
          androidMultiIntentFilters: ['image/*'],
        },
      ],
      [
        '@react-native-google-signin/google-signin',
        {
          iosUrlScheme: process.env.GOOGLE_IOS_CLIENT_ID
            ? `com.googleusercontent.apps.${process.env.GOOGLE_IOS_CLIENT_ID.replace('.apps.googleusercontent.com', '')}`
            : 'com.googleusercontent.apps.placeholder',
        },
      ],
      [
        'expo-build-properties',
        {
          android: {
            kotlinVersion: '2.2.0',
            // R8 code shrinking/obfuscation was never enabled, which is what
            // Play Console's "DEX code optimisation is below our threshold"
            // warning (3% obfuscation, "-" for shrinking/R8 configuration)
            // is flagging. Needs a test build on the internal track first —
            // first-time R8 enablement can occasionally need extra keep
            // rules if a native module relies on reflection without shipping
            // its own consumer proguard rules. If that happens, add a sibling
            // `extraProguardRules: "-keep class ..."` string property here
            // (expo-build-properties appends it to android/app/proguard-rules.pro
            // on prebuild) -- there is no such property in this config yet,
            // and hand-editing the generated proguard-rules.pro directly
            // won't survive the next prebuild (android/ is gitignored).
            enableMinifyInReleaseBuilds: true,
            enableShrinkResourcesInReleaseBuilds: true,
          },
        },
      ],
      [
        'react-native-widget-extension',
        {
          widgetsFolder: 'widgets',
          deploymentTarget: '16.2',
          groupIdentifier: 'group.com.bandchat.manager.mobile',
        },
      ],
      withModularHeaders,
    ],
  },
};
