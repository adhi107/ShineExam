# Checking missing assessments

Run these checks from the server’s Git checkout. They inspect the running backend’s MongoDB configuration and record counts. The report contains no database credentials, names of students or tests, question text, or answers.

```sh
git fetch origin main
git show origin/main:backend/scripts/inspect_assessment_storage.py |
  docker exec -i exam_app_backend python - --snapshot /app/seed_data.json
docker volume inspect exam_app_mongodb_data --format '{{.Name}} {{.Driver}}'
```

Omit `--snapshot /app/seed_data.json` if the image does not contain that file. The commands require no rebuild, restart, data import, or application login.

- Compare `backend_database` with `mongo_uri_database`. The running app selects the configured `DB_NAME` and defaults to `shine`. If the older catalog appears under `other_databases_with_assessments`, compare its organization counts with the expected account before changing any connection settings.
- Compare the counts in `exams`, `questions`, `exam_assignments`, `attempts`, and `results` by tenant. Online tests use `exams` and `questions`. The Super Admin template-clone route used `tests`, a separate collection. Test Series uses `test_series`, `series_papers`, and `series_attempts`.
- If the report shows records with a parent in a different tenant, verify the intended ownership using a trusted backup or organization history. One historical script moved unstamped assessment records to tenant `100` but skipped exam assignments. Keep tenant filters in place while comparing records.
- If the previous Docker volume exists, take a consistent snapshot or copy of it and inspect the copy in a separate MongoDB instance. The stack switched from `exam_app_mongodb_data` to host MongoDB in commit `9506bbd`. Inspecting an old volume may find records outside the running backend’s MongoDB connection.

## Choosing a recovery source

Prefer a verified production snapshot or point-in-time backup from before the records stopped appearing. Restore the backup to an isolated MongoDB instance and compare the assessment records against production by BSON `_id`, tenant, and parent references. The August 21, 2026 repository snapshot contains 26 exams, 2,385 question documents, 29 attempts, and 24 result documents. The overlap report indicates which exact snapshot IDs still exist in the active database. It cannot establish the scope of records created after that snapshot.

If a paper’s questions are absent, check its result records for `questionReview`. Reviews can retain question text, answer keys, and submitted answers, depending on the version that recorded them. Treat review data as partial evidence until it matches a verified paper or backup. A previous exam editor deleted the current questions before validating their replacements. Reassignment also deleted the student’s attempt records, while leaving separately stored results in place.

Keep the current database and each backup intact. Produce a candidate list of missing records and test it against a clone of current production. Preserve all source IDs and the links between exams, questions, assignments, attempts, and results. Verify visibility with the correct organization’s admin and an assigned student. If a later restore is approved, use insert-only recovery for confirmed missing records and skip every existing ID. Investigate records with conflicting IDs or ownership separately.

Avoid running `python seed.py` during recovery because it drops collections by default. The `--no-drop` option replaces documents with matching IDs and can overwrite newer data.
