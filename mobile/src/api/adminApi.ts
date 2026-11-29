import { apiClient } from "./client";

export const adminApi = {
  // ── Dashboard Stats ──
  async getDashboardStats(): Promise<any> {
    try {
      const res = await apiClient.get("/admin/dashboard-stats");
      return res;
    } catch {
      return apiClient.get("/admin/dashboard");
    }
  },

  // ── Users / Students CRUD ──
  async getUsers(params?: { role?: string; search?: string }): Promise<{ users: any[] }> {
    return apiClient.get("/admin/users", { params });
  },

  async createUser(data: {
    name: string;
    email: string;
    userId: string;
    password: string;
    role?: string;
    courseStream?: string;
    validUntil?: string;
  }): Promise<{ user: any; message: string }> {
    return apiClient.post("/admin/users", { ...data, role: data.role || "answerer" });
  },

  async updateUser(
    userIdOrDbId: string,
    data: { name?: string; email?: string; courseStream?: string; validUntil?: string; password?: string }
  ): Promise<{ user: any; message: string }> {
    return apiClient.put(`/admin/users/${userIdOrDbId}`, data);
  },

  async deleteUser(userIdOrDbId: string): Promise<{ message: string }> {
    return apiClient.delete(`/admin/users/${userIdOrDbId}`);
  },

  async toggleUserStatus(
    userIdOrDbId: string,
    isActive: boolean
  ): Promise<{ message: string }> {
    return apiClient.put(`/admin/users/${userIdOrDbId}/status`, { isActive });
  },

  async unblockUser(userId: string): Promise<{ message: string }> {
    return apiClient.put(`/admin/users/${userId}/unblock`);
  },

  async resetUserPassword(userId: string, newPassword?: string): Promise<{ message: string }> {
    return apiClient.post(`/admin/users/${userId}/reset-password`, { newPassword });
  },

  async getBatches(): Promise<{ batches: any[] }> {
    return apiClient.get("/admin/users/batches");
  },

  // ── Exams / Tests CRUD ──
  async getExams(): Promise<{ exams: any[] }> {
    return apiClient.get("/admin/exams");
  },

  async getExam(examId: string): Promise<{ exam?: any; test?: any; questions?: any[]; sections?: string[] }> {
    return apiClient.get(`/admin/exams/${examId}`);
  },

  async createExam(data: any): Promise<{ exam: any; message: string }> {
    return apiClient.post("/admin/exams", data);
  },

  async updateExam(examId: string, data: any): Promise<{ exam: any; message: string }> {
    return apiClient.put(`/admin/exams/${examId}`, data);
  },

  async deleteExam(examId: string): Promise<{ message: string }> {
    return apiClient.delete(`/admin/exams/${examId}`);
  },

  async toggleExamStatus(
    examId: string,
    status: string
  ): Promise<{ message: string }> {
    return apiClient.put(`/admin/exams/${examId}/status`, { status });
  },

  async assignExam(examId: string, data: { userIds?: string[]; batches?: string[] }): Promise<{ message: string }> {
    return apiClient.post(`/admin/exams/${examId}/assign`, data);
  },

  async parseDocument(formData: FormData): Promise<{
    success: boolean;
    filename: string;
    sections: string[];
    questions: any[];
    totalParsed: number;
    validation: any;
    stats: any;
  }> {
    return apiClient.postForm("/admin/exams/parse-document", formData);
  },

  async aiGenerateQuestions(data: {
    topic: string;
    numQuestions: number;
    difficulty?: string;
    questionType?: string;
    section?: string;
  }): Promise<{ questions: any[] }> {
    return apiClient.post("/admin/exams/ai-generate-questions", data);
  },

  // ── Exam Categories CRUD ──
  async getCategories(): Promise<{ categories: any[] }> {
    return apiClient.get("/admin/exam-categories");
  },

  async createCategory(data: { name: string; description?: string; subcategories?: any[] }): Promise<{ category: any }> {
    return apiClient.post("/admin/exam-categories", data);
  },

  async updateCategory(categoryId: string, data: any): Promise<{ category: any }> {
    return apiClient.put(`/admin/exam-categories/${categoryId}`, data);
  },

  async deleteCategory(categoryId: string): Promise<{ message: string }> {
    return apiClient.delete(`/admin/exam-categories/${categoryId}`);
  },

  // ── Videos CRUD ──
  async getVideos(params?: { search?: string; category?: string }): Promise<{ videos: any[]; stats?: any }> {
    return apiClient.get("/admin/videos", { params });
  },

  async createVideo(data: {
    title: string;
    description?: string;
    videoUrl?: string;
    sourceType?: "link" | "file";
    category?: string;
    duration?: string;
    assignedTo?: string | string[];
    tags?: string | string[];
  }): Promise<{ video: any; message: string }> {
    return apiClient.post("/admin/videos", data);
  },

  async uploadVideoFile(formData: FormData): Promise<{ video: any; message: string }> {
    return apiClient.postForm("/admin/videos", formData);
  },

  async updateVideo(videoId: string, data: any): Promise<{ video: any; message: string }> {
    return apiClient.put(`/admin/videos/${videoId}`, data);
  },

  async deleteVideo(videoId: string): Promise<{ message: string }> {
    return apiClient.delete(`/admin/videos/${videoId}`);
  },

  async assignVideo(videoId: string, data: { userIds?: string[]; batches?: string[] }): Promise<{ message: string }> {
    return apiClient.post(`/admin/videos/${videoId}/assign`, data);
  },

  // ── Documents CRUD ──
  async getDocuments(params?: { search?: string; category?: string }): Promise<{ documents: any[] }> {
    return apiClient.get("/admin/documents", { params });
  },

  async createDocument(data: {
    title: string;
    description?: string;
    fileUrl?: string;
    category?: string;
    assignedTo?: string | string[];
  }): Promise<{ document: any; message: string }> {
    return apiClient.post("/admin/documents", data);
  },

  async uploadDocumentFile(formData: FormData): Promise<{ document: any; message: string }> {
    return apiClient.postForm("/admin/documents", formData);
  },

  async updateDocument(docId: string, data: any): Promise<{ document: any; message: string }> {
    return apiClient.put(`/admin/documents/${docId}`, data);
  },

  async deleteDocument(docId: string): Promise<{ message: string }> {
    return apiClient.delete(`/admin/documents/${docId}`);
  },

  async assignDocument(docId: string, data: { userIds?: string[]; batches?: string[] }): Promise<{ message: string }> {
    return apiClient.post(`/admin/documents/${docId}/assign`, data);
  },

  // ── Announcements CRUD ──
  async getAnnouncements(): Promise<{ announcements: any[] }> {
    return apiClient.get("/admin/announcements");
  },

  async createAnnouncement(data: {
    title: string;
    message: string;
    priority?: string;
    assignedTo?: string | string[];
  }): Promise<{ announcement: any; message: string }> {
    return apiClient.post("/admin/announcements", data);
  },

  async updateAnnouncement(annId: string, data: any): Promise<{ announcement: any; message: string }> {
    return apiClient.put(`/admin/announcements/${annId}`, data);
  },

  async deleteAnnouncement(annId: string): Promise<{ message: string }> {
    return apiClient.delete(`/admin/announcements/${annId}`);
  },

  // ── Violations ──
  async getViolations(): Promise<{ violations: any[]; stats?: any }> {
    return apiClient.get("/admin/violations");
  },

  async getViolationIncidents(userId: string): Promise<{ incidents: any[] }> {
    return apiClient.get(`/admin/violations/${userId}/incidents`);
  },

  async clearViolation(userId: string): Promise<{ message: string }> {
    try {
      return await apiClient.put(`/admin/violations/${userId}/unblock`);
    } catch {
      return apiClient.put(`/admin/violations/${userId}/clear`);
    }
  },

  // ── Audit Logs ──
  async getAuditLogs(params?: { search?: string; action?: string; limit?: number }): Promise<{ logs: any[]; total?: number }> {
    return apiClient.get("/admin/audit-logs", { params });
  },

  // ── Security Settings ──
  async getSecuritySettings(): Promise<{ settings: any }> {
    return apiClient.get("/admin/security-settings");
  },

  async updateSecuritySettings(settings: any): Promise<{ settings: any; message: string }> {
    return apiClient.put("/admin/security-settings", settings);
  },

  // ── Results / Analytics ──
  async getResults(params?: { search?: string; examId?: string }): Promise<{ results: any[] }> {
    return apiClient.get("/admin/results", { params });
  },

  async getResultDetail(resultId: string): Promise<{ result: any }> {
    return apiClient.get(`/admin/results/${resultId}`);
  },
};
