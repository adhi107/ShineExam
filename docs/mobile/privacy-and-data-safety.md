# Privacy and Play data-safety preparation

Status: implementation inventory prepared; owner approval and a verified public policy remain outstanding. No policy has been published and no declaration has been submitted to Google Play.

Public lookup on 2026-11-16 did not identify an indexed privacy policy for the configured production domain. Reading its public homepage through the web tool failed. This does not establish that no policy exists. No guessed policy path was used. `privacyPolicyUrl` remains empty. Login displays a policy link only after an explicit HTTPS URL is configured; Android injects the same release configuration into the bundled UI.

## Observed application data

| Data | Observed purpose/storage | Owner declaration still needed |
|---|---|---|
| User identifiers, names, email/contact/profile and institutional details entered into existing forms | Account management, tenant membership, enrollment and communication; backend MongoDB | Required/optional fields, actual production collection and retention |
| Passwords and session credentials | Password verification and access control; new hashes in MongoDB, signed HttpOnly Secure cookies, revocable security sessions | Hosting/access controls and coordinated legacy migration acceptance |
| Exam answers, attempts, timings, scores, reviews, evaluations and reports | Assessment delivery, recovery, grading and institutional reporting | Retention period, institution access and deletion exceptions |
| Uploaded answer sheets, documents, images and videos | Existing upload, assignment, preview, learning and evaluation workflows; backend uploads storage | File retention, processors and institutional sharing |
| Security sessions, violations, audit records, device/browser metadata and network addresses collected by existing security/logging code | Authentication, abuse prevention, screen protection and audit | Exact production logging, retention and lawful access |
| Selected PDF/export files and encrypted drafts on Android | Private bounded preview cache, user-selected download destination, Keystore-protected exam recovery | User-facing explanation and retention wording |
| Linked external video/content providers | Existing remote video/frame links may contact their providers | All actual providers, collected data and third-party terms |

The shared Android target declares Internet permission. Files use Android document pickers. It does not declare camera, microphone, location, contacts, SMS or broad shared-storage permission. Web camera/microphone permission requests are denied by the shell. The retained React Native target is a separate artifact and must be reviewed separately if it is distributed.

No new advertising or analytics SDK was added to the shared target. This is not evidence that production hosting, embedded providers or other clients collect no data. Data Safety answers must cover actual service behavior, not just the Android manifest. The owner must confirm purposes, sharing/processing, optionality, encryption, retention/deletion and the intended audience before submitting the form.

## Policy content requiring owner decisions

- Legal developer/operator identity and a working privacy contact.
- App/institution identity, account provisioning and institutional access.
- Actual collected fields, purposes, hosting and third-party processors/providers.
- Retention periods for accounts, assessments, uploads, backups and security logs; applicable deletion exceptions.
- A working account/data deletion process and any external request resource required by the app's account-creation behavior. Admin-created accounts do not establish that the full policy requirement is inapplicable; confirm the distributed app's workflows.
- Intended age groups and any child-directed operation.
- A publicly accessible HTML policy and approved HTTPS URL. No invented contact, legal assertion, retention period or URL is supplied here.

Google requires a privacy policy accessible in the app and in Play Console. Account-creation flows can also require in-app and external deletion options. Review the current [User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en), [Data Safety guidance](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en-EN), and [account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en-EN) before owner approval.
