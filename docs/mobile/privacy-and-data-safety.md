# Victory Study Circle Vizag privacy and Google Play Data safety

## App content URLs

| Play Console field | URL |
|---|---|
| Privacy policy | https://skillscanjobs.site/privacy |
| Account deletion | https://skillscanjobs.site/privacy#account-deletion |

The public page identifies the app and lets a student start an email request without signing in. In the app, the links appear below sign-in and in the student profile menu under Settings & Password. On the hosted portal, the links use the public policy URL. The bundled Android target can also receive it through `SHINE_PRIVACY_POLICY_URL` or `privacyPolicyUrl`.

## Account deletion operations

1. Confirm that the published mailbox receives requests and assign a staff member to track and respond to them. Verify account ownership against the student's institution and account before accessing or deleting records. Ask for the student ID and institution, and keep passwords and one-time codes out of the process.
2. Confirm scope and expected timing after verification. Process full account requests for the verified tenant and account, including sessions, enrollment, assignments, attempts, results, submissions, uploaded answer files, notes, bookmarks, and other associated records across app storage, exports, and service providers where applicable. Check backups against the applicable retention and restore procedures. The current administrator delete actions cover only some record types, so an operator must verify and complete the rest.
3. Record the justification and retention period for any data that must be kept for a legitimate purpose. Confirm completion and explain any exceptions to the requester. A fixed response or completion deadline requires a confirmed operational commitment.

The source includes staff-managed candidate creation and enrollment. Verify the shipped sign-in experience and any linked registration flows before answering Play Console's account-creation questions. [Google Play account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111)

## Data safety review

Use the actual distributed Android bundle, its hosted WebView pages, and its production services to confirm whether each type is collected or shared, whether collection is required, and what purposes apply. These mappings reflect the repository.

| Play data type | Implementation evidence and purpose |
|---|---|
| Personal info → Name, Email address, User IDs, Phone number | Account and enrollment records contain name, user or student ID, email and, when supplied, phone number. Uses include sign-in, account management, enrollment, and support. The staff account creation form requires an email. Confirm optionality by user flow. |
| Personal info → Address, Other info, and Photos and videos → Photos | The enrollment API accepts address, state, date of birth, academic details, enrollment category, and a profile photo URL. Confirm which fields and actual photo files the shipped workflow collects, including the sensitivity and purpose of any enrollment category. |
| App activity → Other user-generated content | Exam responses and study notes are stored for grading, recovery, and study. |
| Files and docs, Photos and videos | The service stores submitted answer sheets and attachments. Confirm which formats are accepted and declared for each upload flow, including images, and whether staff uploads are available in the released app. |
| App activity → App interactions | Assessment attempts, timing and status, study bookmarks, reading activity, and reported screen-capture events. Uses include assessment, progress reports, and exam security. Capture reports contain event metadata. |
| Device or other IDs | The portal assigns a random signed browser cookie and stores a derived identifier with sessions and device slots for account security and device management. The persistent cookie can last up to one year. |
| App info and performance → Crash logs or Diagnostics | Server-side error diagnostics are configurable. Confirm the active production setup, including whether data transmitted from the app or any crash reporting service falls into these categories. |
| Location | The shared Android manifest declares Internet permission. The portal can log IP addresses for security. Confirm whether any production service, WebView content, or provider derives and uses location from IP or other signals. A user-entered postal address has its own data category. |
| Financial info | No payment flow was found in the reviewed portal source. Verify live enrollment, connected services, and the distributed app for any collection of payment information or purchase history before answering. |

Exam results and feedback are stored with student accounts and shown to authorized users. Drafts, preview caches, and downloaded copies that stay on the device are distinct from submitted responses and files sent to the service. Confirm transport encryption across all production endpoints and content providers.

### Third-party browser and Android services

- The hosted and bundled web UI requests Google Fonts. YouTube thumbnails can load in the class list. YouTube, Vimeo, and institution-selected hosts can serve embedded or linked lessons. Review their off-device data and the actual production host list. Include WebView content controlled by the app in the review. [Google Fonts privacy FAQ](https://developers.google.com/fonts/faq/privacy)
- The shared Android Gradle module on this branch uses the platform WebView and Keystore and declares no third-party Android library dependency. The backend includes an optional Play Integrity verification path. If the distributed bundle calls Play Integrity, check its app, licensing, and device data and any enabled environment signals. Review the merged manifest and runtime dependencies of the actual artifact. The legacy React Native build has a different dependency set. [Play Integrity data handling](https://developer.android.com/google/play/integrity/terms)
- Check the production hosting and storage providers and which institutions can access student records. Use Google's service-provider and other sharing exceptions only when they match the actual processing and agreements. [Google Play Data safety instructions](https://support.google.com/googleplay/android-developer/answer/10787469)

## Store listing draft

**Short description**

Practice tests, test series, and learning resources for competitive exams.

**Full description**

Victory Study Circle Vizag helps students prepare for competitive exams. Sign in with your institution-issued student account to access assigned practice tests, timed assessments, results and feedback, and available classes and study materials.

**Government affiliation disclaimer**

Victory Study Circle Vizag is an independent, privately operated educational platform. The app does not represent any government entity and has no government affiliation or endorsement.

For authoritative exam notifications, eligibility, recruitment updates, and schedules, consult the relevant exam authority.

- UPSC — https://www.upsc.gov.in/
- APPSC — https://psc.ap.gov.in/
- TGPSC — https://www.tgpsc.gov.in/
- TNPSC — https://www.tnpsc.gov.in/
- SSC — https://ssc.gov.in/
- Railway Recruitment Boards — https://rrb.indianrailways.gov.in/
- IBPS — https://www.ibps.in/

Check which official sources correspond to the information actually displayed in the production app. Include the relevant source URLs and the disclaimer directly in the Play description and use the official notice link when publishing a government update. [Google Play requirements for apps that communicate government information](https://support.google.com/googleplay/android-developer/answer/9514050)
