# Phone login connection fix

The previous APK was built for the local emulator service at `https://10.0.2.2:15443`. A physical phone cannot use that emulator address. It also expected the locally developed signed-session API, which is not yet deployed on the existing server. These are separate causes; changing only the host would leave session restoration incompatible.

The owner explicitly requested connecting the existing server on 2026-11-16. Read-only checks of `https://skillscanjobs.site/` and `/login` returned HTTP 200 over verified HTTPS. The anonymous `/api/auth/session` endpoint returned HTTP 404, and the deployed web bundle does not contain that session endpoint. No production credentials were submitted and no production application, database, configuration or infrastructure was modified.

`portal.existing-server.properties` selects the separate `existing-web` mode. This debug validation APK loads the deployed web portal and uses its existing authentication and workflows over the internet. It requires no PC, USB connection or same-Wi-Fi link. Local bundled development mode remains separate. Remote web content is never given the privileged native JavaScript bridge. TLS verification and same-origin navigation controls remain enabled.

Startup tests connectivity before showing the portal, limits the connection-check screen to eight seconds and provides tap-to-retry. A small packaged connection helper limits same-origin login fetches to twelve seconds, cancels a stalled request and replaces generic network failures with a useful connection message. It does not retry credentials automatically or change other API/upload/exam requests or server HTTP errors. The helper is installed after the live page loads; a login started before page completion may retain the deployed site's original timeout behavior.

The deployed web application remains authoritative in this mode. The newer bundled UI's signed-session migration, encrypted native draft bridge and native PDF controls are not injected into the old deployed client. This compatibility APK does not repair the previously audited backend authentication weaknesses and is not a certified Play release. Those security improvements still require a separately approved, tested backend rollout.

Build only the connected debug target:

```powershell
cd mobile/portal-android
.\gradlew.bat :app:assembleDebug -PshineConfig=portal.existing-server.properties --no-daemon
```

Package: `com.shineexam.portal.connected`; version `1.0.1-connected`. It installs separately from the old `.dev` APK, so use the newly supplied connected APK. No production signing key is generated and release tasks reject this compatibility mode. Real-account login has not been attempted by the agent; phone login and runtime behavior require the owner's verification.

Validation: the Android build passed; five connection-helper tests passed; APK signature and alignment checks passed. Packaged origin/mode/application ID and the exact connection-helper asset were verified. Delivery: `build/deliverables/SHINE-Exam-Portal-server-connected.apk`. SHA-256: `46EA9AAF6F3A130D3B9F778C2552C87A358D8DE2BBA948217830AD9F5BB72DFD`.
