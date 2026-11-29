# SHINE Exam Portal: shared web Android target

This target packages the actual `frontend` build. The existing `mobile/src` React Native screens and `mobile/android` build are retained separately. This target does not import their simulated player/file-selection workflows. It is not yet a verified Play release.

The Java Android shell uses the platform WebView and Android Keystore, with no third-party native libraries. It serves packaged UI assets at the configured HTTPS API origin; the existing routes, API methods, components, branding and CSS remain authoritative. API/media requests use the normal network and HttpOnly session cookies. File picking uses Android's document picker, downloads use an explicit document destination, and sensitive modules request Android `FLAG_SECURE`. Local exam checkpoints are encrypted using Android Keystore AES-GCM.

## Build

For the currently approved isolated local workflow, see [local development](../../docs/mobile/local-development.md). It generates a separate `.dev` debug configuration and dummy accounts; no staging or production hostname is assumed. Do not run a production release task until the owner approves final configuration.

Prerequisites: Node dependencies installed in `frontend`, JDK 17, Android SDK 36/build tools, accepted Android licenses, and Gradle dependency access.

1. From the repository root, run `node mobile/scripts/prepare-portal.cjs`. This builds the existing web UI, copies original branding assets and Gradle wrapper, and writes hashed asset/source manifests. Generated assets are ignored by Git and must be rebuilt after source changes.
2. Copy `portal.properties.example` to `portal.properties`, then supply the real approved HTTPS origin and environment. No staging URL is preconfigured. Set `ANDROID_HOME` or a local `local.properties` SDK path.
3. In this directory, run `gradlew.bat assembleDebug` (Windows) or `./gradlew assembleDebug`. Debug has a `.staging` application ID suffix and cannot be substituted for the production artifact.
4. After staging/device acceptance, configure a real privacy-policy URL and production environment. Supply release signing through protected environment/Gradle user properties: `SHINE_RELEASE_STORE_FILE`, `SHINE_RELEASE_STORE_PASSWORD`, `SHINE_RELEASE_KEY_ALIAS`, `SHINE_RELEASE_KEY_PASSWORD`.
5. Run `gradlew.bat bundleRelease`. Release validation rejects missing configuration/signing, placeholder domains and stale assets. There is no debug-key release fallback. Expected output after a successful signed build: `app/build/outputs/bundle/release/app-release.aab`.

The existing package ID is `com.shineexam.portal`; verify ownership and increment the version code against Play Console before release. No signing key is generated, no app is published and no infrastructure is changed by the preparation script.

Organization-specific sign-in links use `shineexam://portal/login?tenant=<organization-id>`. They keep the build's configured HTTPS origin and pass the existing web tenant query through unchanged. Signed-in students remain bound to their server-assigned organization. Sign out before opening another organization's sign-in link. Identifiers shared by multiple organizations require a tenant-specific portal; the server refuses ambiguous sign-in instead of selecting an arbitrary account.

## Release acceptance still required

Use `docs/mobile/feature-matrix.md`, `architecture-audit.md`, `staging-proposal.md`, and the validation report. A successful web build does not establish Android feature correctness. File previews, lifecycle, all role workflows, true MongoDB isolation, video playback, offline recovery, accessibility, screenshots, upload/download and current Play policy must be verified on staging devices. Owner-provided privacy/data-safety information must reflect actual collection/sharing/retention/deletion practices. Deadline enforcement is deliberately flagged per the user's pause-policy choice.
