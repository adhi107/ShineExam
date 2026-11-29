# Isolated local Android development

This environment is separate from production and from future staging. It uses the installed local MongoDB executable, a newly created private database directory per run, copied backend source with no `.env` or uploads, synthetic accounts, loopback-only services, and a local HTTPS certificate. It never connects to a configured production database. No Android upload/signing keystore is created or replaced.

From the repository root:

```powershell
node mobile/scripts/prepare-portal.cjs
python backend/scripts/local_mobile_dev.py --prepare-only
python backend/scripts/local_mobile_dev.py --smoke-test
```

The smoke command starts and stops only its own server and Mongo process. It checks real HTTPS cookies, role and tenant authorization, upload/view/assignment of a synthetic PDF, and logout. Detailed results contain check names, not passwords or tokens, in `build/local-mobile/smoke-results.json`.

For interactive development, run `python backend/scripts/local_mobile_dev.py`. It listens at `https://127.0.0.1:15443`; Android emulators reach that actual local service through `https://10.0.2.2:15443`. Stop with Ctrl+C. The script fails if port 15443 already belongs to another application. It does not stop existing services. Every run creates a fresh synthetic database. No real learner data is copied.

The generated `build/local-mobile/credentials.json` contains private dummy account details and the local session secret. Read it locally; do not commit it, paste it into chat, or embed it in an APK. The generated local TLS private key is also ignored. The script preserves existing local TLS material and refuses an incomplete key/certificate set. Install `cryptography` and PyMongo from the backend dependencies; set `SHINE_TEST_MONGOD` to a local mongod executable if the default Windows installation path differs.

Build only the development APK:

```powershell
cd mobile/portal-android
.\gradlew.bat :app:assembleDebug -PshineConfig=portal.development.properties --no-daemon
```

Its package is `com.shineexam.portal.dev`. It points only at the local HTTPS service; it is not a publicly usable/staging/production release. The local CA is trusted for loopback/emulator hosts only and exists solely under debug resources; release resources keep system trust anchors and disallow cleartext traffic. A physical phone cannot reach its host computer using the emulator alias. Configure an approved separate HTTPS environment before functional phone use.

The default `portal.properties` file remains the separate, explicitly configured staging/release input. No hostname or privacy policy is filled in automatically. Production signing and publishing remain unauthorized.

## Backend regression

```powershell
cd backend
python -m pytest tests/integration tests/test_secure_sessions.py tests/test_submission_session.py tests/test_tenant_login.py tests/test_candidate_cache.py -q
```

The integration fixture launches its own Mongo child on an unused loopback port, verifies the server's actual database path before any fixture use, and terminates only that child. Tests do not fall back to an existing Mongo service. If mongod is unavailable, integration cases report a skip; a skip is not a passing integration result.

## Device acceptance

APK installation remains deferred by the owner. No emulator image or AVD was installed, and no device runtime result is claimed. The installed emulator reports usable WHPX acceleration, but there is no installed system image/AVD. Before release, install on API 24 and current Android devices and verify PDF paging/zoom/rotation/error handling, downloads/cancel, video/fullscreen, secure-screen behavior, sign-in/restart/logout, offline drafts/reconnect/process death, all role workflows, accessibility and the feature matrix.
