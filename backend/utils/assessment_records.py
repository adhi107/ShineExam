"""Read assessment records written by older versions alongside current records."""
from datetime import datetime, timezone
from math import isfinite

from bson import ObjectId


def reference_values(*references):
    values = set()
    for value in references:
        if isinstance(value, (str, ObjectId)) and value:
            values.add(value)
            if ObjectId.is_valid(value):
                oid = ObjectId(value)
                values.update((oid, str(oid)))
    return list(values)


def stored_datetime(value):
    """Normalize legacy ISO strings and MongoDB datetimes to naive UTC."""
    if isinstance(value, str):
        text = value.strip().replace("Z", "+00:00")
        try:
            value = datetime.fromisoformat(text)
        except ValueError:
            return None
    if not isinstance(value, datetime):
        return None
    return value.astimezone(timezone.utc).replace(tzinfo=None) if value.tzinfo else value


def stored_int(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError, OverflowError):
        return default


def stored_float(value, default=0.0):
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        return default
    return number if isfinite(number) else default


def exam_name(exam):
    return str(exam.get("name") or exam.get("testName") or "Untitled Test")


def review_records(value):
    if not isinstance(value, list):
        return []
    return [item for item in value if isinstance(item, dict)]
