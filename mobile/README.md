# 📱 Victory Study Circle Android Mobile Application

This is the retained React Native project. The SHINE shared web Android target is in [portal-android](portal-android/README.md); its current validation status is in [the validation report](../docs/mobile/validation-report.md). Neither target is certified for production or direct Play publication by this checkout.

## 🚀 Key Features

- **Single Codebase, Multiple Institutional Apps**: One React Native project (`mobile/`) builds both the standard multi-tenant Victory Study Circle client and dedicated single-tenant branded apps (*ABC Academy*, *XYZ Institute*, etc.) via Android Gradle product flavors.
- **Hardware-Level `FLAG_SECURE` Shield**: Native module automatically prevents screenshots, screen recording, and task-switcher previews during exams, reports, documents, and video lectures.
- **TCS iON Examination Engine**: Live countdown timer with wall-clock delta calculation on app resume, section navigation, question palette with real-time status badges, offline answer queue, and back button interception.
- **Dynamic Organization Branding**: Generic build dynamically queries `GET /api/auth/tenant-branding` upon candidate login to customize logos, colors, and features at runtime.
- **Partitioned Local Storage**: Multi-tenant key partitioning preventing cross-tenant cached data collisions.

---

## 🛠️ Quick Start

### 1. Install Dependencies
```bash
cd mobile
npm install
```

### 2. Run on Android Emulator / Physical Device
```bash
# Start Metro bundler
npm start

# Run the generic Victory Study Circle flavor on connected device / emulator
npm run android
```

> **API Endpoint Config**: Configure an explicit HTTPS endpoint using `EXPO_PUBLIC_API_BASE_URL` and `src/config/env.ts`. There is no production fallback. Keep development, staging and production inputs separate; use the shared target's documented isolated local workflow for current testing.

---

## 📦 Building Production Android App Bundles (.aab)

```bash
# 1. Victory Study Circle (Generic Multi-Tenant Build)
npm run bundle:generic:release

# 2. ABC Academy (White-Label Branded Build)
npm run bundle:abc:release

# 3. XYZ Institute (White-Label Branded Build)
npm run bundle:xyz:release
```

All production `.aab` bundles are output to:
`android/app/build/outputs/bundle/<flavor>Release/app-<flavor>-release.aab`

For keystore setup, ProGuard verification, and Google Play Console release instructions, refer to [`PLAY_STORE_DEPLOYMENT_GUIDE.md`](file:///d:/Adhi/Shine/Shine-Exam/mobile/PLAY_STORE_DEPLOYMENT_GUIDE.md).
