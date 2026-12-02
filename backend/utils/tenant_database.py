"""Request-bound defense in depth for legacy collection queries.

All business routes retain their filters. The mandatory tenant predicate is
combined with AND, including object-ID reads, deletes, writes and aggregations.
Non-request scripts still use the raw database for explicit migrations.
"""
from copy import deepcopy
from flask import g, request
from werkzeug.exceptions import Forbidden

from utils.authentication import password_hash
from utils.tenant import DEFAULT_TENANT_ID, PLATFORM_TENANT_IDS, build_tenant_filter


def tenant_predicate(tenant_id, collection_name):
    if tenant_id in PLATFORM_TENANT_IDS:
        raise Forbidden("An organization tenant is required")
    if collection_name == "audit_logs":
        # Audit history can contain platform records written under a legacy tenant.
        return {
            "tenantId": tenant_id,
            "$nor": [
                {"actorRole": "super_admin"},
                {"details.role": "super_admin"},
                {"details.actualRole": "super_admin"},
                {"details.tenantId": {"$in": list(PLATFORM_TENANT_IDS)}},
                {"path": {"$regex": "^/api/super-admin(?:/|$)"}},
                # Legacy Super Admin writers used the reserved bootstrap name
                # without an actor role or a platform tenant on the record.
                {"userId": {"$regex": r"^\s*super[\s_-]*admin\s*$", "$options": "i"}},
            ],
        }
    scope = build_tenant_filter(tenant_id)
    if collection_name == "users":
        scope["role"] = {"$ne": "super_admin"}
    return scope


class TenantCollection:
    def __init__(self, collection, tenant_id, user):
        self._collection = collection
        self._tenant = tenant_id
        self._user = user

    @property
    def name(self):
        return self._collection.name

    def _filter(self, query=None):
        if self._tenant is None:
            return query or {}
        predicates = [query or {}, tenant_predicate(self._tenant, self.name)]
        # Student-owned records cannot be read by another student in the tenant.
        if self._user.get("role") == "answerer" and self.name in {
            "attempts", "results", "series_attempts", "series_evaluations",
            "bookmarks", "current_affair_bookmarks", "current_affair_notes",
            "current_affair_quiz_attempts", "notification_reads", "notification_clears",
            "student_registrations", "student_exam_enrollments", "student_optional_subjects",
            "optional_subject_history", "exam_assignments", "course_assignments",
            "document_assignments", "announcement_assignments", "series_assignments",
            "video_views", "security_sessions",
        }:
            aliases = list(filter(None, [self._user.get("userId"), self._user.get("naxUnid")]))
            predicates.append({"userId": {"$in": aliases}})
        return {"$and": predicates}

    def _document(self, document):
        doc = deepcopy(document)
        if self._tenant is not None and doc.get("tenantId") not in {None, "", self._tenant}:
            raise Forbidden("Tenant access denied")
        if self._tenant is not None:
            doc["tenantId"] = self._tenant
        if self.name == "users":
            if self._user.get("role") != "super_admin" and doc.get("role") == "super_admin":
                raise Forbidden("Super administrator permission required")
            if "password" in doc:
                doc["password"] = password_hash(doc["password"])
        return doc

    def _update(self, update):
        if not isinstance(update, dict):
            raise Forbidden("Update pipelines require explicit tenant review")
        updated = deepcopy(update)
        for operator, values in updated.items():
            if self._tenant is not None and any(key == "tenantId" or key.startswith("tenantId.") for key in values):
                if operator not in {"$set", "$setOnInsert"} or values.get("tenantId") != self._tenant:
                    raise Forbidden("Tenant reassignment requires super administrator permission")
            if self._tenant is not None and operator == "$rename" and "tenantId" in values.values():
                raise Forbidden("Tenant reassignment denied")
        updated.setdefault("$set", {})
        if self._tenant is not None:
            # The mandatory $set stamps both inserts and updates. Keeping the
            # same field in $setOnInsert would cause a Mongo update conflict.
            updated.get("$setOnInsert", {}).pop("tenantId", None)
            updated["$set"]["tenantId"] = self._tenant
        if self.name == "users":
            fields = updated["$set"]
            if self._user.get("role") != "super_admin" and fields.get("role") == "super_admin":
                raise Forbidden("Super administrator permission required")
            if "password" in fields:
                fields["password"] = password_hash(fields["password"])
        return updated

    def find(self, filter=None, *args, **kwargs):
        return self._collection.find(self._filter(filter), *args, **kwargs)

    def find_one(self, filter=None, *args, **kwargs):
        return self._collection.find_one(self._filter(filter), *args, **kwargs)

    def count_documents(self, filter=None, *args, **kwargs):
        return self._collection.count_documents(self._filter(filter), *args, **kwargs)

    def distinct(self, key, filter=None, *args, **kwargs):
        return self._collection.distinct(key, self._filter(filter), *args, **kwargs)

    def insert_one(self, document, *args, **kwargs):
        return self._collection.insert_one(self._document(document), *args, **kwargs)

    def insert_many(self, documents, *args, **kwargs):
        return self._collection.insert_many([self._document(doc) for doc in documents], *args, **kwargs)

    def update_one(self, filter, update, *args, **kwargs):
        return self._collection.update_one(self._filter(filter), self._update(update), *args, **kwargs)

    def update_many(self, filter, update, *args, **kwargs):
        return self._collection.update_many(self._filter(filter), self._update(update), *args, **kwargs)

    def replace_one(self, filter, replacement, *args, **kwargs):
        return self._collection.replace_one(self._filter(filter), self._document(replacement), *args, **kwargs)

    def find_one_and_update(self, filter, update, *args, **kwargs):
        return self._collection.find_one_and_update(self._filter(filter), self._update(update), *args, **kwargs)

    def delete_one(self, filter, *args, **kwargs):
        return self._collection.delete_one(self._filter(filter), *args, **kwargs)

    def delete_many(self, filter, *args, **kwargs):
        return self._collection.delete_many(self._filter(filter), *args, **kwargs)

    def aggregate(self, pipeline, *args, **kwargs):
        if self._tenant is None:
            return self._collection.aggregate(pipeline, *args, **kwargs)
        scoped = [{"$match": self._filter()}]
        for stage in deepcopy(pipeline):
            if any(op in stage for op in ("$out", "$merge", "$unionWith", "$graphLookup")):
                raise Forbidden("Aggregation requires explicit tenant review")
            if "$lookup" in stage:
                lookup = stage["$lookup"]
                lookup.setdefault("pipeline", []).insert(0, {"$match": tenant_predicate(self._tenant, lookup["from"])})
            scoped.append(stage)
        return self._collection.aggregate(scoped, *args, **kwargs)

    def __getattr__(self, name):
        if name in {"create_index", "index_information"}:
            return getattr(self._collection, name)
        raise Forbidden("Collection operation requires explicit tenant review")


class TenantDatabase:
    def __init__(self, database, tenant_id, user):
        self._database, self._tenant, self._user = database, tenant_id, user

    def __getitem__(self, name):
        return TenantCollection(self._database[name], self._tenant, self._user)

    def __getattr__(self, name):
        if name == "command" and self._tenant is None:
            return self._database.command
        if name == "list_collection_names":
            return self._database.list_collection_names
        return self[name]


def request_database(database):
    user = getattr(g, "current_user", None)
    if not user:
        return database
    if user.get("role") == "super_admin" and request.path.startswith("/api/super-admin/"):
        return TenantDatabase(database, None, user)
    if user.get("role") == "super_admin":
        tenant_id = g.get("tenant_id") or "all"
        if tenant_id in PLATFORM_TENANT_IDS:
            return TenantDatabase(database, None, user)
    else:
        tenant_id = user.get("tenantId") or DEFAULT_TENANT_ID
        if tenant_id in PLATFORM_TENANT_IDS:
            raise Forbidden("An organization tenant is required")
    return TenantDatabase(database, tenant_id, user)
