import type { CapacitorConfig } from '@capacitor/cli'

// `npx cap sync android` / `npx cap copy android`: the Android app loads the
// app's own domain. iOS keeps the address its WKAppBoundDomains allows.
const forAndroid = process.argv.includes('android')

const config: CapacitorConfig = {
  appId: 'com.nicollasbeltrao.orbitops',
  appName: 'OrbitOps',
  // capacitor-web is the local fallback shown while the remote URL loads.
  webDir: 'capacitor-web',
  server: {
    // The app loads the live Vercel deployment — this keeps the iOS binary
    // thin and all updates instantly available to employees without a new
    // App Store submission.
    url: forAndroid ? 'https://app.orbitconstructions.com' : 'https://orbitconstructions.vercel.app',
    cleartext: false, // HTTPS only — no plain HTTP allowed
  },
  ios: {
    // The page draws the whole screen, behind the clock and the home bar; it
    // keeps its own content clear of them with CSS safe-area insets
    // (viewport-fit=cover). With 'always' the app painted those two strips in
    // a fixed dark colour that did not match the screens.
    contentInset: 'never',
    // Tells the page this app build draws full-screen (app/layout.tsx); older
    // installed builds keep the inset layout.
    appendUserAgent: 'OrbitFullScreen/1.1',
    backgroundColor: '#111113',
    // Prevent long-press link preview popups inside the app.
    allowsLinkPreview: false,
    // Lock the WebView to only your domain — prevents any injected script
    // from navigating to external sites.
    limitsNavigationsToAppBoundDomains: true,
  },
  android: {
    // Lets the website tell the Android app apart (middleware.ts keeps it on
    // the address it loaded instead of sending it to the custom domain).
    appendUserAgent: 'OrbitAndroid/1.0',
    backgroundColor: '#111113',
    allowMixedContent: false,
    // Plans are bought through Google Play Billing (RevenueCat). The site only
    // offers them once NEXT_PUBLIC_ANDROID_IN_APP_PURCHASE=on.
    includePlugins: ['@capacitor/status-bar', '@revenuecat/purchases-capacitor', '@capacitor/local-notifications', '@capawesome/capacitor-badge'],
  },
  plugins: {
    // Clock-in / clock-out reminders shown outside the app (Android icon in
    // the status bar must be a white silhouette).
    LocalNotifications: {
      smallIcon: 'ic_stat_orbit',
      iconColor: '#E5322D',
    },
    StatusBar: {
      style: 'Dark',
      backgroundColor: '#111113',
    },
  },
}

export default config
