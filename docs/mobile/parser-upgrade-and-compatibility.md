# Parsing and existing-data compatibility

2026-11-16. Implemented locally; no production server/application/database was modified.

## Localhost login

The screenshot's “Authentication is not configured” message came from the signed-session backend's missing/invalid session secret. The ignored `backend/.env` now has a persistent generated secret, local HTTP cookie support and loopback frontend CORS origins. The secret was not displayed. Restart the localhost backend so it loads the settings, then sign in again. Do not copy this local environment file to production.

Automatic legacy-password conversion is now opt-in using `SHINE_MIGRATE_LEGACY_PASSWORDS=true`; it is disabled locally and defaults to false. Existing plaintext and hashed passwords can still be verified. Explicitly creating/changing a password still uses hashing. No password reset or database operation was performed to configure localhost.

## Enhanced parser for new imports

- PDF: line-level extraction, two-column reading order where numbered questions establish columns, actual raster image occurrences, vector-region snapshots, table grids and source page references. It no longer substitutes a full-page screenshot merely because a question says “line” or “direction.”
- Word DOCX: inline images, small embedded images, images in table cells, image-choice grids and basic Office Math fractions/powers remain in source order.
- PowerPoint PPTX: text, embedded images and tables. Complex native Office drawings/charts still need verification or export as PDF; universal slide-rendering fidelity is not claimed.
- Excel XLSX/XLS: sheets are parsed independently with their own headers; XLS uses its actual binary reader. XLSX cell images are retained. CSV/TXT/JSON support UTF-8/BOM, UTF-16 and Windows text decoding rather than silently dropping bytes.
- PNG/JPEG/WEBP/BMP/GIF/TIFF and SVG: OCR is explicit and errors are actionable. Multi-frame image documents retain page references. SVG is rasterized and external references are rejected.
- Legacy DOC/PPT: LibreOffice conversion is used when configured; binary files are not decoded as text. Missing conversion dependencies produce a clear error.
- Image OCR never creates a fabricated sample question, options or answer. Missing answer keys and uncertain extraction are flagged. OCR confidence is a recognition diagnostic, not a guarantee of correctness.
- Original scan previews are available for admin comparison and removed from the import payload. They are not attached to student exam questions, preventing full source pages/answer keys from being exposed through that preview field.
- Image options and table cells display as images. New-format tables retain multiword cells without guessing extra rows. Existing unversioned records keep their current rendering.

The normal upload form opts into version 2 and retains preview/approval before import. Existing API clients without the version field continue using the legacy parser. Parsing itself performs no database writes. Limits include 50 MB per new-parser upload, 100 PDF pages/image frames, bounded OCR calls and time checks. Large or unclear documents should be split and reviewed.

## What remains unchanged in the compatibility package

It does not deploy the development tree's authentication/session migration, database facade, tenant/media access changes, submission/scoring changes, environment files, uploads or Android builds. Existing users, tests, attempts, results and documents are not migrated or rewritten. The only database schema addition is an optional marker written during normal saving of newly imported questions. Existing records receive no automatic backfill.

The [compatibility package instructions](../../deploy/compatibility/README.md) explain the source allowlist, expected-version checks and synthetic-data validation. A successful source/test check is not proof that every live workflow has passed; the actual server revision and all-role acceptance must be checked in an isolated environment before separately approved deployment.

## Validation and practical limits

Final checks passed:

- 53 existing parser regression cases against both the unchanged legacy implementation and the opt-in enhanced implementation.
- 20 document-format, legacy/default-tenant data-preservation and local authentication configuration checks.
- Four new source-image/table rendering checks; the 21 existing frontend cases also passed during the executed regression run.
- Frontend TypeScript verification and an optimized frontend build from the isolated compatibility source candidate. Existing unrelated lint/browser-data warnings remain.
- Package preflight/apply checks in a new local source copy: 15 changed source files, 277 other baseline files unchanged, synthetic old uploads/configuration preserved, idempotence, protected application baseline rejection and target-file mismatch rejection.

Compatibility archive: `build/deliverables/parser-compatibility-upgrade.zip`. SHA-256: `E699A90AEBB77E892CB0E9377E02C0844E5315A0DCC1A88754BF0394ADBF2A47`.

The PDF fixture was rendered and visually inspected for column order, diagrams and table layout. Tests cover real DOCX/PDF/PPTX/XLSX construction, image choices, scan failure behavior, multi-frame images, text encodings, legacy/default-tenant reads, read-only parsing and local secret persistence. OCR integration tests use controlled OCR results: the native Tesseract executable and LibreOffice conversion are not installed/verified on this Windows machine. Install the configured backend dependencies and required language packs in the test environment before scan/legacy-Office acceptance.

No parser can guarantee exact extraction from every scan, equation, complex layout or damaged document. Preserve the original source and review flagged questions and answer keys before publication. New parser settings do not improve or alter previously saved question content automatically.
