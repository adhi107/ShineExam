# Deployment inspection and isolated staging proposal

2026-11-16. **No production host was contacted, changed, restarted or deployed to. No production data was used.** This inspection describes deployment files in the checkout, not verified live-server state. No server credentials or remote-management connection were supplied.

## Observed deployment configuration

- Root `docker-compose.yaml` has separate backend/frontend containers, both using host networking and automatic restart. Backend mounts `backend/uploads` directly into `/app/uploads`; sharing that mount with staging would mix live and test documents.
- Backend image runs Python 3.11/Gunicorn, four workers/four threads, binding port 5001. It installs OCR, LibreOffice, Poppler and FFmpeg. Database and email configuration come from environment files.
- Frontend image builds CRA assets and runs Node `serve` on port 3001. Frontend environment variables are compiled at build time; Compose runtime `env_file` cannot change an already-built API URL.
- MongoDB is external to this Compose definition. Its actual production host, authentication, backups, TLS termination, reverse proxy, DNS routing, monitoring, and deployed image revisions cannot be verified from these files. Existing examples contain inconsistent development ports, so deployment settings must be checked rather than inferred.
- No live environment file was needed or read for testing. The existing example database connection was replaced with a credential-free local example; SMTP configuration keys were retained.

## Proposed staging (requires approval before provisioning)

1. Use a separate host/VM, or an explicitly isolated Compose project with bridge networking, unique container names/ports, and dedicated secrets. Do not reuse the production Compose command, host network, upload bind mount, database URI, database credentials, signing key, or session secret.
2. Provision a separate MongoDB database and least-privilege database user. Prefer a separate MongoDB instance. Use synthetic test fixtures created for staging only; do not copy production data, backups, users or documents.
3. Give staging its own uploads volume, `.ownership` sidecars, mail sandbox, logs and configuration. Disable `SHINE_AUTO_SEED`. Explicitly provision test super-admin, two tenant admins, and students in each tenant; do not use built-in/shared passwords.
4. Choose a real approved staging hostname, route frontend and `/api` through the same HTTPS origin, configure exact CORS origins, secure cookies and a fresh server-side `SHINE_SESSION_SECRET`. No hostname or privacy-policy URL has been invented in this checkout.
5. Build immutable web/backend images from this reviewed commit. Run signed-session/password migration and tenant/media ownership checks in staging first. Legacy records missing tenant ownership must be inventoried and reviewed; do not mass-stamp production records.
6. Exercise every row of the feature matrix with staging accounts and uploads. Test Android API 24+, current target API, 16 KB devices, portrait/landscape, process death, offline edits/reconnect, backgrounding, permissions, video, PDFs, and duplicate requests. Compare the unchanged web experience alongside Android.
7. Only after staging acceptance, prepare a separate reviewed production rollout/rollback plan and ask for explicit deployment approval. Keep production operational throughout development.

## Explicit business decisions

- User approved the signed-session/password-hash migration for local development and review. This is **not production rollout approval**. Older clients trusting unsigned headers will need the coordinated client/backend rollout after staging validation.
- User approved the shared web Android target while retaining the React Native project.
- User chose **preserve pause behavior and flag deadline enforcement**. No new server deadline policy is imposed. Server-authoritative hard deadlines remain a documented unresolved requirement, not a completed feature.
- A privacy policy, production data-safety answers, staging infrastructure, test accounts, release signing and deployment still require owner-provided configuration/approval. Never send private keys or passwords through chat.
