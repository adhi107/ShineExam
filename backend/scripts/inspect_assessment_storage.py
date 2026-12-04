"""Read-only counts for the MongoDB used by the deployed backend."""

import argparse
from collections import Counter
import json
from pathlib import Path
import sys

from bson.json_util import loads
from pymongo import MongoClient
from pymongo.errors import PyMongoError
from config.settings import settings


MAX_TIME_MS = 15_000
ASSESSMENT_COLLECTIONS = (
    "exams", "tests", "questions", "exam_assignments", "attempts", "results",
    "test_series", "series_papers", "series_assignments", "series_attempts",
)
LINKS = {
    "questions": ("examId", ("exams", "tests")),
    "exam_assignments": ("examId", ("exams", "tests")),
    "attempts": ("examId", ("exams", "tests")),
    "results": ("examId", ("exams", "tests", "series_papers")),
    "series_papers": ("seriesId", ("test_series",)),
    "series_assignments": ("seriesId", ("test_series",)),
    "series_attempts": ("paperId", ("series_papers",)),
}
SNAPSHOT_COLLECTIONS = ("exams", "tests", "questions", "exam_assignments", "attempts", "results",
                        "test_series", "series_papers", "series_attempts")


def scope(value):
    if value is None or value == "":
        return "legacy (missing or blank)"
    return f"{value} [{type(value).__name__}]"


def by_tenant(collection, query=None):
    stages = [
        {"$match": query or {}},
        {"$group": {"_id": "$tenantId", "count": {"$sum": 1}}},
    ]
    totals = Counter()
    for row in collection.aggregate(stages, maxTimeMS=MAX_TIME_MS):
        totals[scope(row["_id"])] += row["count"]
    return dict(totals)


def linked_records(db, collection, field, parents):
    parent_tenants = {}
    for parent in parents:
        cursor = db[parent].find({}, {"tenantId": 1}).max_time_ms(MAX_TIME_MS)
        for row in cursor:
            parent_tenants.setdefault(str(row["_id"]), set()).add(scope(row.get("tenantId")))

    stages = [
        {"$group": {"_id": {"tenant": "$tenantId", "reference": "$" + field},
                    "count": {"$sum": 1}}},
    ]
    totals = Counter()
    legacy_default = {scope(None), scope("default")}
    for row in db[collection].aggregate(stages, maxTimeMS=MAX_TIME_MS):
        key = row["_id"]
        tenant = scope(key.get("tenant"))
        owners = parent_tenants.get(str(key.get("reference")), set())
        if not owners:
            group = "no matching parent"
        elif tenant in owners or (tenant in legacy_default and owners & legacy_default):
            group = "parent in same tenant"
        else:
            group = "parent in different tenant"
        totals[group] += row["count"]
    return dict(totals)


def snapshot_overlap(db, path):
    snapshot = loads(path.read_text(encoding="utf-8"))
    counts = {}
    for name in SNAPSHOT_COLLECTIONS:
        ids = [row["_id"] for row in snapshot.get(name, []) if "_id" in row]
        if not ids:
            continue
        present = sum(db[name].count_documents({"_id": {"$in": ids[start:start + 1000]}},
                                               maxTimeMS=MAX_TIME_MS)
                      for start in range(0, len(ids), 1000))
        counts[name] = {"snapshot_records": len(ids), "same_id_present": present, "same_id_absent": len(ids) - present}
    return counts


def inspect(client, snapshot=None):
    db = client[settings.DB_NAME]
    report = {
        "backend_database": db.name,
        "mongo_uri_database": client.get_default_database(default=db.name).name,
        "records_by_tenant": {name: by_tenant(db[name]) for name in ASSESSMENT_COLLECTIONS},
        "organizations_by_tenant": by_tenant(db.organizations),
        "admins_by_tenant": by_tenant(db.users, {"role": "admin"}),
        "students_by_tenant": by_tenant(db.users, {"role": "answerer"}),
        "assessment_links": {name: linked_records(db, name, *link) for name, link in LINKS.items()},
        "content_by_tenant": {
            "exams_with_embedded_questions": by_tenant(db.exams, {"questions.0": {"$exists": True}}),
            "tests_with_embedded_questions": by_tenant(db.tests, {"questions.0": {"$exists": True}}),
            "series_papers_with_embedded_questions": by_tenant(db.series_papers, {"questions.0": {"$exists": True}}),
            "questions_with_answer_keys": by_tenant(
                db.questions, {"correctAnswer": {"$exists": True, "$nin": [None, "", []]}}),
            "attempts_with_saved_answers": by_tenant(
                db.attempts, {"answers": {"$exists": True, "$nin": [None, [], {}]}}),
            "results_with_question_review": by_tenant(db.results, {"questionReview.0": {"$exists": True}}),
            "series_attempts_with_saved_answers": by_tenant(
                db.series_attempts, {"answers": {"$exists": True, "$nin": [None, [], {}]}}),
        },
    }
    try:
        names = set(client.list_database_names())
    except PyMongoError:
        names = set()
        report["database_listing"] = "unavailable with this connection"

    names.add(report["mongo_uri_database"])
    report["other_databases_with_assessments"] = {}
    for name in sorted(names - {db.name, "admin", "config", "local"}):
        try:
            other = client[name]
            counts = {col: other[col].count_documents({}, maxTimeMS=MAX_TIME_MS)
                      for col in ("exams", "tests", "questions", "test_series")}
            if any(counts.values()):
                report["other_databases_with_assessments"][name] = counts
        except PyMongoError:
            report.setdefault("databases_not_readable", []).append(name)

    if snapshot is not None:
        report["snapshot_overlap_in_backend_database"] = snapshot_overlap(db, snapshot)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot", type=Path, help="Optional Extended JSON snapshot to compare by exact MongoDB ID")
    args = parser.parse_args()
    try:
        with MongoClient(settings.MONGO_URI, serverSelectionTimeoutMS=5000) as client:
            print(json.dumps(inspect(client, args.snapshot), indent=2, sort_keys=True))
    except (PyMongoError, OSError, ValueError) as error:
        print(f"Assessment storage check failed ({type(error).__name__}).", file=sys.stderr)
        sys.exit(1)
