"""
backend/utils/tenant.py
───────────────────────
Multi-tenancy helpers for tenant isolation, organization resolution,
and automatic provisioning of the default organization and Super Admin.
"""

from datetime import datetime
from flask import request, g
from config.db import get_db

DEFAULT_TENANT_ID = "default"
DEFAULT_ORG_NAME = "Main Organization"
PLATFORM_TENANT_IDS = {"all", "global"}


def get_request_tenant_id(user_doc=None) -> str:
    """
    Extract active tenant ID from request context or user document.
    Priority:
      1. User's assigned tenantId (if user is regular admin or student)
      2. Super Admin requested tenantId from header 'X-Tenant-Id' or query param 'tenantId'
      3. Default fallback
    """
    if getattr(g, "current_user", None):
        return g.tenant_id
    if g.get("verified_tenant_id"):
        return g.verified_tenant_id
    if user_doc:
        user_role = user_doc.get("role", "")
        # If user is admin or answerer, their tenant is strictly fixed
        if user_role in ("admin", "answerer"):
            return user_doc.get("tenantId") or DEFAULT_TENANT_ID
        # If super_admin, they can switch between tenants or view all
        if user_role == "super_admin":
            req_tid = (
                request.headers.get("X-Tenant-Id")
                or request.args.get("tenantId")
                or (request.is_json and (request.get_json(silent=True) or {}).get("tenantId"))
                or "all"
            )
            return req_tid

    # From request directly
    req_tid = (
        request.headers.get("X-Tenant-Id")
        or request.args.get("tenantId")
        or (request.is_json and (request.get_json(silent=True) or {}).get("tenantId"))
        or ""
    )
    return req_tid.strip() if req_tid else DEFAULT_TENANT_ID


def build_tenant_filter(tenant_id: str, field_name: str = "tenantId") -> dict:
    """
    Build a MongoDB query filter dict for tenant isolation.
    - If tenant_id is 'all' or empty for super_admin: matches all
    - If tenant_id is 'default': matches 'default', missing, or null
    - Otherwise: matches specific tenant_id
    """
    if not tenant_id or tenant_id == "all" or tenant_id == "global":
        return {}

    if tenant_id == DEFAULT_TENANT_ID:
        return {
            "$or": [
                {field_name: DEFAULT_TENANT_ID},
                {field_name: {"$exists": False}},
                {field_name: None},
                {field_name: ""},
            ]
        }

    return {field_name: tenant_id}


DEFAULT_ORG_MODULES = {
    "enrollment": True,          # Student enrollment and optional subjects
    "testSeries": True,          # Test Series & Descriptive Assessments
    "onlineExams": True,         # Online Objective Examination Tests
    "videoClasses": True,        # Video Lecture Classes & Streaming
    "currentAffairs": True,      # Current Affairs Articles & Daily Quizzes
    "pyqBank": True,             # Previous Year Questions Explorer
    "learningDocuments": True,   # Study Notes & PDF Documents
    "performanceAnalytics": True,# Student Performance & Accuracy Heatmap
    "announcements": True,       # Notices & Candidate Broadcasts
    "aiQuestionGenerator": True, # AI PDF Question Extraction
    "essayEvaluation": True,     # Descriptive / Essay Grading
}

DEFAULT_TENANT_FEATURES = {
    # Core Examination & Authoring Modules
    "testSeries": True,
    "onlineExams": True,
    "examCategories": True,
    "aiQuestionGenerator": True,
    "bilingualQuestions": True,
    "codingSandbox": False,
    "automatedStudentFeedback": True,
    "essayEvaluation": True,
    # Classroom, LMS & Content Modules
    "videoClasses": True,
    "learningDocuments": True,
    "currentAffairs": True,
    "pyqBank": True,
    "performanceAnalytics": True,
    "announcements": True,
    "certificateGeneration": True,
    "leaderboardGamification": False,
    # Security, Anti-Cheat & DRM
    "screenProtection": True,
    "auditLogs": True,
    "customWatermark": True,
    "aiProctoring": False,
    "strictDeviceLock": True,
    # Extensibility & Future Resiliency
    "offlineExamSync": False,
    "biometricVerification": False,
    "webhookIntegrations": False,
}


def enabled_org_modules(org):
    org = org or {}
    features = org.get("features")
    configured = org.get("enabledModules")
    legacy = {key: features[key] for key in DEFAULT_ORG_MODULES if key in features} if isinstance(features, dict) else {}
    return {**DEFAULT_ORG_MODULES, **legacy, **(configured if isinstance(configured, dict) else {})}


def get_tenant_branding(tenant_id: str) -> dict:
    """Fetch branding, feature flags, and module governance for a given tenant ID with strict tenant isolation."""
    db = get_db()
    if not tenant_id or tenant_id == "all" or tenant_id == "global":
        tenant_id = DEFAULT_TENANT_ID

    org = db.organizations.find_one({
        "$or": [{"tenantId": tenant_id}, {"slug": tenant_id}]
    })

    if not org and tenant_id == DEFAULT_TENANT_ID:
        org = ensure_default_organization(db)

    org_features = (org.get("features") if org and isinstance(org.get("features"), dict) else {}) or {}
    custom_modules = (org.get("customModuleFlags") if org and isinstance(org.get("customModuleFlags"), dict) else {}) or {}
    enabled_modules = enabled_org_modules(org)
    features = {**DEFAULT_TENANT_FEATURES, **org_features, **custom_modules, **enabled_modules}

    if org:
        org_name = org.get("name", DEFAULT_ORG_NAME)
        org_brand = org.get("brandTitle", org_name)
        if "shine" in str(org_name).lower():
            org_name = org_name.replace("Shine", "").replace("shine", "").strip() or DEFAULT_ORG_NAME
        if "shine" in str(org_brand).lower():
            org_brand = org_brand.replace("Shine", "").replace("shine", "").strip() or "Examination Portal"
        return {
            "tenantId": org.get("tenantId", DEFAULT_TENANT_ID),
            "name": org_name,
            "brandTitle": org_brand,
            "logoUrl": org.get("logoUrl", ""),
            "primaryColor": org.get("primaryColor", "#2563eb"),
            "accentColor": org.get("accentColor", "#38bdf8"),
            "status": org.get("status", "active"),
            "features": features,
            "enabledModules": enabled_modules,
            "permissions": org.get("permissions", {}),
            "securityPolicy": org.get("securityPolicy", {}),
            "customModuleFlags": custom_modules,
        }

    return {
        "tenantId": DEFAULT_TENANT_ID,
        "name": DEFAULT_ORG_NAME,
        "brandTitle": "Examination Portal",
        "logoUrl": "",
        "primaryColor": "#2563eb",
        "accentColor": "#38bdf8",
        "status": "active",
        "features": DEFAULT_TENANT_FEATURES,
        "enabledModules": DEFAULT_ORG_MODULES,
        "permissions": {},
        "securityPolicy": {},
        "customModuleFlags": {},
    }


def is_module_enabled(tenant_id: str, module_name: str) -> bool:
    """Check if a specific platform module is enabled for a given tenant."""
    branding = get_tenant_branding(tenant_id)
    modules = branding.get("enabledModules") or branding.get("features") or {}
    return bool(modules.get(module_name, True))


def is_tenant_feature_enabled(tenant_id: str, feature_name: str) -> bool:
    """Check if a specific feature or custom dynamic module is enabled for a given tenant."""
    branding = get_tenant_branding(tenant_id)
    features = branding.get("features", {})
    return bool(features.get(feature_name, False))


def ensure_default_organization(db):
    """Ensure at least one default organization exists in the system."""
    if db.organizations.count_documents({}) > 0:
        return db.organizations.find_one({})

    now = datetime.utcnow()
    default_org = {
        "tenantId": DEFAULT_TENANT_ID,
        "slug": "default",
        "name": DEFAULT_ORG_NAME,
        "brandTitle": "Examination Portal",
        "logoUrl": "",
        "primaryColor": "#2563eb",
        "accentColor": "#38bdf8",
        "contactEmail": "admin@examinationportal.com",
        "contactPhone": "+1 (555) 019-2834",
        "address": "Headquarters, Main Campus",
        "status": "active",
        "allowedMaxAdmins": 25,
        "allowedMaxCandidates": 5000,
        "createdAt": now,
        "updatedAt": now,
    }
    db.organizations.insert_one(default_org)
    return default_org


def ensure_super_admin(db):
    """Provision once only with explicitly supplied infrastructure credentials."""
    import os
    from utils.authentication import password_hash
    super_admin = db.users.find_one({
        "$or": [
            {"userId": "superadmin"},
            {"userId": "super admin"},
            {"role": "super_admin"},
        ]
    })
    now = datetime.utcnow()
    if not super_admin:
        initial_password = os.getenv("SHINE_BOOTSTRAP_ADMIN_PASSWORD", "")
        if len(initial_password) < 12:
            return
        db.users.insert_one({
            "userId": "superadmin",
            "name": "Super Admin",
            "email": "superadmin@shineexam.com",
            "password": password_hash(initial_password),
            "role": "super_admin",
            "tenantId": "global",
            "isActive": True,
            "createdAt": now,
            "lastLoginAt": None,
        })
