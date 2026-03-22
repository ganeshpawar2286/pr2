# React Native Mobile App Setup Guide

## Overview
- Targets: iOS & Android
- Share API types and logic with web
- Uses same backend API endpoints
- Data syncs to backend SQLite database

## Prerequisites
```bash
# Node.js 18+
node --version

# React Native CLI
npm install -g @react-native-community/cli

# For iOS (macOS only)
xcode-select --install
sudo gem install cocoapods

# For Android
# Install Android Studio https://developer.android.com/studio
# Set ANDROID_HOME environment variable
```

## Step 1: Create React Native Project

```bash
# From project root
npx @react-native-community/cli@latest init mobile

cd mobile
npm install
```

## Step 2: Install Dependencies

```bash
npm install axios react-query @react-navigation/native @react-navigation/bottom-tabs react-native-screens react-native-gesture-handler react-native-reanimated react-native-safe-area-context

# Or if using TypeScript template
npm install --save-dev typescript @types/react-native
```

## Step 3: Shared API Client

Create `mobile/src/api/client.ts`:
```typescript
import axios from 'axios'

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000'

export const api = axios.create({
  baseURL: API_URL,
  timeout: 10000,
})
```

Import types from shared:
```typescript
import type { Customer, EntryOut } from '../../shared/types'

// Use in components like web
```

## Step 4: Build for Each Platform

### Android
```bash
cd mobile
npm run android
```

### iOS
```bash
cd mobile
npm run ios
```

## Step 5: Build Release

### Android Release APK
```bash
cd mobile/android
./gradlew assembleRelease
# APK location: app/build/outputs/apk/release/app-release.apk
```

### iOS Release IPA
```bash
cd mobile
npm run build:ios
# Follow Xcode build steps
```

## Environment Variables

Create `.env` file in mobile root:
```
REACT_APP_API_URL=http://your-backend-server:8000
REACT_APP_ENV=production
```

## Key Files to Create
- `src/screens/LoginScreen.tsx` - Auth screen
- `src/screens/CustomerPortal.tsx` - Entry logging
- `src/screens/ReportsScreen.tsx` - Weekly reports
- `src/navigation/AppNavigator.tsx` - Tab navigation
- `src/api/client.ts` - API configuration
- `src/api/hooks.ts` - React Query hooks (copy from web)

## Troubleshooting

**Metro bundler issues:**
```bash
npm start -- --reset-cache
```

**Pod installation fails (iOS):**
```bash
cd ios && pod install && cd ..
```

**Android gradle sync fails:**
```bash
cd android && ./gradlew clean && cd ..
npm start
npm run android
```

## Distribution

- **Android**: Upload APK to Google Play Store
- **iOS**: Upload IPA using Xcode or Transporter app
