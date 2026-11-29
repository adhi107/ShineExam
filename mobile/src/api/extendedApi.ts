import { apiClient } from "./client";

export interface TestSeriesPackage {
  id: string;
  title: string;
  description: string;
  category?: string;
  examCount: number;
  enrolledCount?: number;
  thumbnailUrl?: string;
  validityDays?: number;
  isEnrolled?: boolean;
  exams?: Array<{
    id: string;
    testName: string;
    duration: number;
    totalQuestions: number;
    totalMarks: number;
    attempted?: boolean;
    score?: number;
    status: "active" | "completed" | "upcoming";
  }>;
}

export interface CurrentAffairsItem {
  id: string;
  title: string;
  content: string;
  category: string;
  date: string;
  source?: string;
  pdfUrl?: string;
  tags?: string[];
}

export interface QuestionBankItem {
  id: string;
  question: string;
  options: string[];
  correctAnswer: string | string[];
  type: "mcq" | "msq" | "numeric" | "descriptive";
  category: string;
  difficulty: "easy" | "medium" | "hard";
  marks: number;
  negativeMarks?: number;
  explanation?: string;
}

export const extendedApi = {
  // ── Test Series APIs ──
  async getStudentTestSeries(): Promise<{ packages: TestSeriesPackage[] }> {
    try {
      return await apiClient.get("/student/test-series");
    } catch {
      return await apiClient.get("/test-series/packages");
    }
  },

  async getAdminTestSeries(): Promise<{ packages: TestSeriesPackage[] }> {
    return apiClient.get("/test-series/admin/packages");
  },

  async createTestSeriesPackage(data: Partial<TestSeriesPackage>): Promise<{ package: TestSeriesPackage; message: string }> {
    return apiClient.post("/test-series/admin/packages", data);
  },

  async deleteTestSeriesPackage(id: string): Promise<{ message: string }> {
    return apiClient.delete(`/test-series/admin/packages/${id}`);
  },

  // ── Current Affairs & PYQ APIs ──
  async getCurrentAffairs(params?: { category?: string; month?: string; page?: number }): Promise<{ items: CurrentAffairsItem[]; total?: number }> {
    try {
      return await apiClient.get("/current-affairs/daily", { params });
    } catch {
      return await apiClient.get("/pyq/current-affairs", { params });
    }
  },

  async getMonthlyCapsules(): Promise<{ capsules: Array<{ id: string; title: string; month: string; pdfUrl: string }> }> {
    return apiClient.get("/current-affairs/capsules");
  },

  async getPYQQuestions(params?: { topic?: string; year?: number }): Promise<{ questions: any[] }> {
    return apiClient.get("/pyq/questions", { params });
  },

  async createCurrentAffairsItem(data: Partial<CurrentAffairsItem>): Promise<{ message: string }> {
    return apiClient.post("/current-affairs/publish", data);
  },

  async deleteCurrentAffairsItem(id: string): Promise<{ message: string }> {
    return apiClient.delete(`/current-affairs/${id}`);
  },

  // ── Question Bank APIs ──
  async getQuestionBank(params?: { category?: string; difficulty?: string; search?: string }): Promise<{ questions: QuestionBankItem[] }> {
    return apiClient.get("/question-bank/questions", { params });
  },

  async addQuestionToBank(data: Partial<QuestionBankItem>): Promise<{ question: QuestionBankItem; message: string }> {
    return apiClient.post("/question-bank/questions", data);
  },

  async deleteQuestionFromBank(id: string): Promise<{ message: string }> {
    return apiClient.delete(`/question-bank/questions/${id}`);
  },

  // ── Student Enrollments & Batch Management ──
  async getEnrollmentBatches(): Promise<{ batches: Array<{ id: string; name: string; studentCount: number; assignedExams: string[] }> }> {
    try {
      return await apiClient.get("/enrollment/batches");
    } catch {
      return await apiClient.get("/admin/users/batches");
    }
  },

  async assignExamToBatch(data: { batchId: string; examIds: string[] }): Promise<{ message: string }> {
    return apiClient.post("/enrollment/assign", data);
  },

  // ── Candidate Performance Analytics ──
  async getCandidatePerformance(userId: string): Promise<{
    history: any[];
    subjectPerformance: Record<string, { total: number; scored: number; accuracy: number }>;
    recentActivity: Array<{ date: string; count: number; score: number }>;
  }> {
    try {
      return await apiClient.get(`/answerer/performance-metrics?userId=${encodeURIComponent(userId)}`);
    } catch {
      const history: any = await apiClient.get(`/answerer/history?userId=${encodeURIComponent(userId)}`);
      return {
        history: history?.history || [],
        subjectPerformance: {},
        recentActivity: [],
      };
    }
  },

  // ── Multimodal Document Parser for Exams ──
  async parseDocumentForQuestions(formData: FormData): Promise<{ questions: any[]; message: string }> {
    return apiClient.post("/multimodal/parse-doc", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },

  // ── Descriptive / Essay Answer Sheet Upload ──
  async uploadDescriptiveAnswer(formData: FormData): Promise<{ fileUrl: string; message: string }> {
    return apiClient.post("/descriptive/upload-answer", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
};
