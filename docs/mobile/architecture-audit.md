# SHINE Android architecture and parity audit

Audit date: 2026-11-16. Source inspection is evidence of implementation, not proof of runtime correctness.

## Architecture (stage 1)

- Web entry: `frontend/src/index.tsx` -> BrowserRouter -> SecurityProvider -> App/TenantProvider. React 19, TypeScript 4.9, CRA 5; plain CSS, existing SVG icons and tenant branding. Routes: `/login`, `/super-admin/login`, `/super-admin/*`, `/admin/*`, `/dashboard/*`; modules use nested routes and view state.
- Existing native entry: `mobile/index.js` -> App -> SafeAreaProvider/TenantProvider/AuthProvider -> AppNavigator. React Native 0.73.6, React 18, React Navigation 6, Axios, AsyncStorage. Student tabs and separate state-driven admin/exam navigators. The entire mobile directory was excluded by root `.gitignore` and had no tracked files.
- Backend: `backend/app.py`, Flask blueprints under `/api`; MongoDB via `config/db.py`. Document processing: document_parser/multimodal_parser, OCR/page/chart extraction, context grouping, validation and scoring. Video chunk assembly/streaming and MP4 faststart; email SMTP helpers. No native push delivery infrastructure was found; notifications are API-backed in-app notifications.
- Roles actually implemented: answerer, admin, super_admin. Teacher/examiner are not independent roles. No public registration or self-service forgot-password API. Existing administrator-assisted recovery and password change must be preserved.
- Tenant context: X-Tenant-Id plus assigned tenantId. Default tenant includes null/missing/empty legacy IDs. Super-admin supports cross-tenant operations. Several individual routes query by object ID without tenant constraints; client filtering cannot repair this.
- Database relationships: organizations -> users/exams/categories/courses/videos/documents/announcements; questions -> examId; exam/course/document/announcement assignments -> userId and resource ID; attempts/results -> userId/examId; test_series -> series_papers -> series_attempts and series_assignments; enrollment/optional-subject histories; current-affairs articles/bookmarks/notes/quizzes/quiz attempts; audit/security sessions/settings/violations. MongoDB documents are schemaless; no schema migration is assumed safe without approval.
- Exam: instructions, assignment/availability checks, normal and series attempts, MCQ/MSQ/numeric/descriptive questions, visual/table/shared context, mark/review, question timing, autosave/pause/resume, attachments, submission/scoring, evaluations and published results.

## Initial differences and release blockers (stage 3)

1. Unsigned user/role headers act as authentication. Passwords are plaintext. `ensure_super_admin` resets a built-in privileged password on every login. User approved signed authentication and password-hash migration in this session.
2. Mobile extendedApi uses nonexistent `/student/test-series`, `/test-series/packages`, `/question-bank/questions`, `/multimodal/parse-doc`, and other routes. Branding expects a flat object although server returns `{branding}`.
3. Native video modal simulates playback with a timer; native admin file selection and sample-question handlers contain simulations. Existing native source is retained, but must not be represented as release parity.
4. Native exam autosave debounce depends on the ticking seconds value, so it can be continuously postponed. Progress is written but not read; keys omit tenant/attempt. Duplicate submission produces a fabricated zero score. Start is invoked before instructions. These are material parity gaps.
5. API 34/RN 0.73, debug signing fallback, missing production environment enforcement, and no verified AAB/device run. Current Play requirements must be checked against official documentation at release.
6. Authenticated file/media delivery, CORS, background transitions, offline submission, server timer enforcement, legacy tenant ownership, and Android upload/download need integration testing. These are not considered passed by inspection.

## Approved implementation plan (stage 4)

1. Preserve native source and the web design. Add a separate Android release target which packages the actual web build. User approved shared web UI with retained native screens/source. Native project remains separately buildable; it is not silently replaced or deleted.
2. Hash new passwords and migrate legacy values after successful verification; stop resetting privileged credentials. Issue signed, expiring, revocable sessions; use HttpOnly cookies for web/Android WebView and secure native storage for native bearer tokens. Update both clients together.
3. Bind server role/identity/tenant to the authenticated session. Audit and test collection scoping and direct resource ownership. Fail closed instead of trusting supplied headers.
4. Bundle the web assets, preserve all routes/design/assets, handle Android navigation, file chooser/downloads, HTTPS restrictions, privacy/settings, lifecycle and safe insets. Keep API payloads/methods and backend business rules.
5. Add meaningful auth/tenant regression checks, route/feature inventory, frontend regression/build checks and Android build/release gates. Never publish, modify production infrastructure, or create/disclose signing material.

## Validation and completion policy

Source parity, unit checks, integration checks, device checks, and signed release validation are separate evidence levels. A bundled component is not marked runtime-tested merely because its source is reused. Production release remains blocked until every critical/high workflow is tested with a test database, authorized role accounts, Android devices (including 16 KB), an HTTPS environment and owner-provided signing configuration. Existing backend startup auto-seeds an empty database; do not import the app against production for tests.

Official references: https://developer.android.com/google/play/requirements/target-sdk ; https://developer.android.com/guide/practices/page-sizes ; https://reactnative.dev/blog/2025/01/21/version-0.77

## Branding evidence

`frontend/public/assets/shine-logo.png` is actually the existing Victory Study Circle artwork, and the static HTML also contains that name. The Android launcher copies that original bitmap to honor the instruction to preserve existing artwork. Dynamic in-app tenant branding remains the web implementation. The Android application label is `SHINE Exam Portal`; Play listing artwork/ownership must be checked with the owner rather than inventing a replacement logo.
