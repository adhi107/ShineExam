# Compatibility release for future question imports

This is a separate, additive release candidate. It is not a production deployment and has not been certified against the actual live installation. Do not deploy the entire development working tree as this compatibility release: that tree also contains earlier authentication, tenant/media, submission and Android changes which need their own coordinated acceptance and approval.

## Existing application and records

The package excludes authentication, password migration, session secrets, application startup, database configuration, tenant filters, upload ownership, submission/scoring changes, Docker configuration, environment files and uploaded media. Those deployed files keep their existing versions. There is no database connection, migration, backfill, password conversion, record deletion or service restart in the installer.

Existing parser callers keep their original implementation and response contract. The new upload screen explicitly requests `parserVersion=2`. Only these newly imported questions receive `sourceFormatVersion=2`; new image-option/table rendering is gated by that marker. Unversioned records retain legacy rendering. Save/read/edit operations retain the optional marker for new questions and omit it for older questions. Normal deliberate user edit/delete/replace actions retain their existing application behavior.

The installer checks the expected original hash of every existing target source file before writing anything. If the deployed revision differs, it stops for review. It must not be forced past a mismatch. This is necessary because the checked-out baseline has not been established as an exact copy of the current server. It backs up modified source files on apply and skips already applied files. It never backs up, rewrites or deletes database records or documents.

## Build and check locally

Preflight also verifies ten unchanged core authentication, storage, tenant, test-series and client-contract source files against the tested baseline. It stops on a mismatch without replacing those files. Environment values are never included in these checks or the package.

```powershell
python deploy/compatibility/build_overlay.py
python deploy/compatibility/check_overlay.py
```

The second command uses a new workspace copy of the tracked backend/frontend, synthetic old uploads/configuration, and no running application or MongoDB. It checks syntax, unchanged files outside the allowlist, preservation of those uploads/configuration, idempotence and rejection of an unrelated server edit. Results are in `build/compatibility-check.json`.

Output: `build/deliverables/parser-compatibility-upgrade.zip`. The package contains its manifest, source payload and `apply_overlay.py`. Its default CLI operation is read-only:

```text
python apply_overlay.py --package parser-compatibility-upgrade.zip --target PATH_TO_APPROVED_TEST_CHECKOUT
```

Use an isolated checkout and synthetic data for installation, frontend rebuild and all-role workflow acceptance. Production requires separate approval, current source/version checks, backups and a planned rollout. The package does not build frontend assets or restart services automatically. No zero-downtime or universal compatibility guarantee is made from source-level tests alone. It preserves the existing backend's security behavior; it does not resolve the earlier authentication audit.
