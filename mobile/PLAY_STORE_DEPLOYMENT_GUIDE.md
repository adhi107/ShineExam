# Shine Exam Portal – Google Play Store Deployment & Release Guide

This guide provides step-by-step instructions for testing, signing, and publishing the native Android application **Shine Exam** (`com.shineexam.portal`) to the **Google Play Store**.

For **Victory Study Circle Vizag**, use the [store listing draft, policy URLs, and Data safety review](../docs/mobile/privacy-and-data-safety.md).

---

## 1. Application Identity & Configuration

| Parameter | Value |
|---|---|
| **App Name** | `Shine Exam` |
| **Package / Application ID** | `com.shineexam.portal` |
| **Product Flavor** | `shine` |
| **Target Build Type** | `Release` |
| **Output Artifact** | Android App Bundle (`.aab`) |
| **Target SDK Version** | `34` (Android 14) |
| **Minimum SDK Version** | `21` (Android 5.0+) |
| **Production API Base URL** | `https://skillscanjobs.site/api` |
| **Hermes Engine** | Enabled (`hermesEnabled=true`) |
| **Code Minification** | Enabled (`minifyEnabled=true`, `shrinkResources=true`) |

---

## 2. Generating a Production Keystore

If you already have a release keystore for your Google Play Console account, skip this step. Otherwise, generate one using Java `keytool`:

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore shine-release-key.keystore -alias shine-key-alias -keyalg RSA -keysize 2048 -validity 10000
```

When prompted:
1. Enter a strong password for the keystore and key.
2. Provide your developer/organization details.
3. Save `shine-release-key.keystore` in a secure location (e.g., `mobile/android/app/shine-release-key.keystore` or your developer secrets vault). **Never commit your production keystore or passwords to public version control.**

---

## 3. Configuring Production Signing Credentials

In `mobile/android/gradle.properties` (or in `~/.gradle/gradle.properties` on your machine):

```properties
SHINE_RELEASE_STORE_FILE=shine-release-key.keystore
SHINE_RELEASE_KEY_ALIAS=shine-key-alias
SHINE_RELEASE_STORE_PASSWORD=your_keystore_password
SHINE_RELEASE_KEY_PASSWORD=your_key_password
```

> **Note:** If `SHINE_RELEASE_STORE_FILE` is not specified, Gradle defaults to `debug.keystore`, enabling automated verification builds without requiring sensitive secrets on CI.

---

## 4. Building the Production App Bundle (.aab)

From the project root:

```bash
cd mobile
npm run bundle:shine:release
```

Or directly via Gradle:

```bash
cd mobile/android
./gradlew bundleShineRelease
```

### Build Artifact Location:
The generated `.aab` file will be generated at:
```
mobile/android/app/build/outputs/bundle/shineRelease/app-shine-release.aab
```

---

## 5. Google Play Console Release Steps

### Step 1: Create or Select the App
1. Log in to [Google Play Console](https://play.google.com/console).
2. Click **Create app**.
3. **App name**: `Shine Exam`
4. **Default language**: English (United States / India)
5. **App or game**: App
6. **Free or paid**: Free (or according to your model)
7. Accept the Declarations and click **Create app**.

### Step 2: Set Up Store Listing
- **Short description** (up to 80 characters):
  > *Complete Online Examination, Test Series & Learning Management Portal.*
- **Full description**:
  > *Shine Exam is an advanced online assessment and test series platform designed for students, educators, and institutions. Features include real-time timed examinations matching official TCS iON patterns, interactive question palettes, comprehensive performance analytics, daily current affairs, previous year question banks, live class integration, and instant result scorecards.*
- **App Icon**: 512x512 PNG (32-bit color).
- **Feature Graphic**: 1024x500 JPG or 24-bit PNG.
- **Screenshots**: Upload phone screenshots (at least 2, 16:9 or 18:9 aspect ratio) and tablet screenshots (7-inch and 10-inch).

### Step 3: Complete App Content Declarations
Under **Policy and Programs > App content**:
1. **Privacy policy**: Enter `https://skillscanjobs.site/privacy`.
2. **Ads**: Select "No, my app does not contain ads".
3. **App Access**: Provide test credentials for reviewers:
   - Role: Student (e.g. `student@shineexam.com` / password)
   - Role: Admin (e.g. `admin@shineexam.com` / password)
4. **Target Audience and Content**: Select target age group (e.g. 18 and over / 13-17 as applicable).
5. **Government Apps**: Select "No".
6. **Financial Features**: Select "None" (unless in-app payment is active).
7. **Data safety**. Verify the shipped bundle and production data flows against the [data-use inventory](../docs/mobile/privacy-and-data-safety.md#data-safety-review).
8. **Account deletion URL**. Enter `https://skillscanjobs.site/privacy#account-deletion`.

### Step 4: Upload the Bundle (.aab) to Internal Testing
1. Navigate to **Testing > Internal testing**.
2. Click **Create new release**.
3. Upload `app-shine-release.aab`.
4. Enter Release notes (e.g. `Initial release of Shine Exam mobile portal`).
5. Click **Next** > **Save and publish to internal testing**.
6. Add your internal testers' email addresses and distribute the internal testing URL.

### Step 5: Promote to Closed/Open Testing or Production
Once internal verification passes:
1. In Google Play Console, go to **Internal testing**.
2. Click **Promote release > Production** (or Closed Testing).
3. Review warnings and errors.
4. Click **Start rollout to Production**.

---

## 6. Pre-Release Checklist & Native Security Features

- [x] **Backend Live Integration**: Pointed to `https://skillscanjobs.site/api`.
- [x] **Anti-Cheating & Exam Security**: Hardware `FLAG_SECURE` active during live tests (prevents screenshot capturing, screen recording, and app switcher preview).
- [x] **TCS iON Examination Engine**: Timed countdown, section switching, review flags, multiple question formats (MCQ, MSQ, Numeric, Descriptive).
- [x] **Multi-Tenant Support**: Automatic header forwarding (`X-Tenant-Id`, `X-User-Role`, `X-User-Id`).
- [x] **ProGuard / R8 Optimization**: Obfuscation and dead code stripping enabled for high performance and minimal APK/AAB size.

# Historical React Native guide

The shared web Android target is documented in `portal-android/README.md`. This older guide does not certify feature parity, current target API/16 KB compatibility, signing, or a production-ready release. Use the new release gates and staging acceptance report; never deploy these local authentication changes directly to production.

