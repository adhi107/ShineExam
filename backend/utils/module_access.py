"""Match protected module routes for web, portal, and native clients."""

MODULE_ROUTES = {
    "enrollment": ("/api/admin/enrollments", "/api/answerer/enrollments"),
    "pyqBank": ("/api/admin/question-bank", "/api/answerer/learning-hub/pyq", "/api/answerer/learning-hub/revision"),
    "currentAffairs": ("/api/admin/current-affairs", "/api/answerer/current-affairs",
                       "/api/answerer/learning-hub/current-affairs", "/api/uploads/current_affairs", "/uploads/current_affairs"),
    "testSeries": ("/api/admin/test-series", "/api/answerer/test-series", "/api/admin/evaluations"),
    "onlineExams": ("/api/admin/exams", "/api/admin/exam-categories", "/api/admin/exam-config",
                    "/api/answerer/exam-categories", "/api/answerer/tests", "/api/answerer/attempts",
                    "/api/answerer/upload-answer-document"),
    "videoClasses": ("/api/admin/videos", "/api/answerer/classes", "/api/uploads/videos", "/uploads/videos"),
    "learningDocuments": ("/api/admin/documents", "/api/answerer/documents", "/api/admin/courses",
                          "/api/answerer/courses", "/api/uploads/documents", "/uploads/documents"),
    "announcements": ("/api/admin/announcements", "/api/answerer/announcements", "/api/uploads/announcements",
                      "/uploads/announcements", "/admin/announcements", "/answerer/announcements"),
    "performanceAnalytics": ("/api/admin/results", "/api/answerer/learning-hub/performance"),
    "essayEvaluation": ("/api/admin/evaluations",),
    "aiQuestionGenerator": ("/api/admin/exams/parse-document",),
}


def modules_for_path(path):
    return [key for key, prefixes in MODULE_ROUTES.items()
            if any(path == prefix or path.startswith(prefix + "/") for prefix in prefixes)]
