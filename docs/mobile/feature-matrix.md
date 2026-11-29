# Web versus Android inventory

Initial audit, 2026-11-16. Shared Android target packages these actual web components; all runtime/device statuses start **not verified**. Native columns describe the retained React Native project before fixes. No row implies a successful device test.

| Feature/workflows | Web source | Existing native gap/status | Shared Android runtime |
|---|---|---|---|
| Login, role selection, organization branding, assisted recovery | Login, TenantContext | Branding envelope wrong; unsigned identity | Not verified |
| Logout, suspension, inactivity, change password, account validity | App, security, AnswererDashboard | Token insecure if populated; navigation state survives logout | Not verified |
| Global overview, organization CRUD/logo/quotas | SuperAdminDashboard | Partial | Not verified |
| Admin provisioning, access controls, module flags, presets, security matrix | SuperAdminDashboard | Partial/missing advanced workflows | Not verified |
| Growth/cohort analytics, diagnostics, isolation audit, cross-tenant summary | SuperAdminDashboard | Missing/partial | Not verified |
| Global security, lockdown, broadcasts, templates/clone, extensibility/API keys | SuperAdminDashboard | Missing/partial | Not verified |
| Admin dashboard and analytics | AdminDashboard, TestResults | Partial analytics | Not verified |
| Candidates CRUD, validity/status/password reset, filters/sort, bulk import/template/delete | UserManagement | Partial; password API mismatch | Not verified |
| Batches, batch assignment, streams/college filters | UserManagement | Partial | Not verified |
| Enrollment, optional subjects/history/eligibility, profile | StudentEnrollmentManager | Wrong endpoints, partial | Not verified |
| Category/subcategory/stage CRUD and validation | ExamCategoryManagement | Partial | Not verified |
| Course CRUD, assigned students, materials/lessons/slides | CourseManagement, StudentCourses, courseContent | Missing course experience | Not verified |
| Exam creation/edit/delete/publish/assign, scheduling/validity/cutoffs/negative marking | TestBuilder, TestEditor, TestList | Partial fields, incorrect status endpoint | Not verified |
| Question bank CRUD/filter/bulk, syllabus, exam configurations | QuestionBankDashboard and backend route groups | Wrong endpoints, partial | Not verified |
| Document ingestion PDF/DOCX/PPTX/XLSX/CSV/TXT/images, parser preview/edit/approve | DocumentQuestionUploader, ParserPreviewModal | Simulated/native partial, parser path mismatch | Not verified |
| Shared passages, bilingual/image/table/chart/visual questions | QuestionPanel, VisualContentRenderer, VisualChartRenderer | Rendering incomplete | Not verified |
| Student tests, categories, search/filter/bookmarks, exam details/instructions | AnswererDashboard, TestDetails, TestInstructions | Starts attempt before instructions | Not verified |
| MCQ/MSQ/numeric/descriptive entry, attachments, navigation, review marks, palette, timing | TestInterface, QuestionPanel, QuestionNavigator, EssayAnswerUploader | Attachment/rendering gaps | Not verified |
| Autosave/pause/resume, background, recovery, expiry, duplicate submission | TestInterface and answerer routes | Debounce starvation, unread drafts, fabricated duplicate result | Not verified |
| Test-series CRUD/papers/presets/documents/assignment/leaderboard/publish-all | AdminTestSeriesDashboard | Wrong endpoints, partial | Not verified |
| Series student optional selection, MCQ attempts, descriptive upload/history/results | StudentTestSeriesView | Wrong endpoints/workflow | Not verified |
| Manual/AI evaluation, annotated submissions, grade/publish results | AdminTestSeriesDashboard, descriptive_evaluation | Missing | Not verified |
| Results/scorecards/solutions, per-question speed/review, candidate/admin reports | ResultsPage, TestResults, AnswererDashboard | Partial and wrong result list route | Not verified |
| Performance analytics/heatmap/revision pool | PerformanceHeatmap, learning-hub API | Fallback discards analytics | Not verified |
| Video upload/chunks/links/edit/delete/assignment, tracking/streaming | AdminVideos, StudentClasses | Fake native player/file choice; tracking path wrong | Not verified |
| Document upload/assignment/view/download/bookmarks | DocumentManagement, CandidateResources | Partial, unsupported edit route | Not verified |
| Announcements/images/priority/scheduling/assignment | AnnouncementManagement, CandidateResources | Partial | Not verified |
| In-app notifications/read/clear/navigation | AnswererDashboard | Partial | Not verified |
| Current affairs article CRUD/parse/attachments, filters, visibility/batches | CurrentAffairsHub | Wrong endpoints | Not verified |
| Affairs bookmarks/notes/quizzes/attempts/results and PYQ/year explorer | CurrentAffairsHub, learning-hub | Missing/partial | Not verified |
| Audit logs/filter/pagination/export, violation incidents/unblock | AuditLogs, SecurityViolations | Partial | Not verified |
| Screen protection, tenant watermark, security policy, retention/wipeout | security/*, AdminSecurityControls | Native secure-window enforcement absent | Not verified |
| Registration, independent teacher/examiner roles, native push/offline exam sync | No implemented web flow found | Do not invent | Not applicable |

Endpoint inventory is generated separately from Flask source, including blueprint prefixes and HTTP methods. Automated source inventory does not establish endpoint authorization or successful integration.
