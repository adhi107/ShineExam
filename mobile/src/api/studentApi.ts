import { apiClient } from "./client";

export interface StudentDashboardInsights {
  testsTaken: number;
  testsPassed: number;
  avgScore: number;
  bestScore: number;
  streak: number;
}

export interface StudentNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  createdAt?: string;
  read: boolean;
  target?: string;
}

export interface StudentDocument {
  id: string;
  title: string;
  category?: string;
  description?: string;
  fileUrl?: string;
  size?: number;
  originalName?: string;
}

export interface StudentVideoClass {
  id: string;
  title: string;
  description?: string;
  category?: string;
  duration?: string;
  videoUrl?: string;
  embedUrl?: string;
  originalUrl?: string;
  uploadDate?: string;
  views?: number;
  viewCount?: number;
}

export type StudentVideo = StudentVideoClass;

export const studentApi = {
  async getDashboardInsights(userId: string): Promise<{ insights: StudentDashboardInsights }> {
    try {
      return await apiClient.get<{ insights: StudentDashboardInsights }>(`/answerer/insights?userId=${encodeURIComponent(userId)}`);
    } catch {
      // Calculate insights from history if dedicated insights route is unavailable
      const hist = await apiClient.get<{ history: any[] }>(`/answerer/history?userId=${encodeURIComponent(userId)}`).catch(() => ({ history: [] }));
      const list = hist.history || [];
      const taken = list.length;
      const passed = list.filter((h: any) => h.passed).length;
      const avg = taken > 0 ? list.reduce((acc: number, h: any) => acc + (h.percentage || 0), 0) / taken : 0;
      const best = taken > 0 ? Math.max(...list.map((h: any) => h.percentage || 0)) : 0;
      return {
        insights: {
          testsTaken: taken,
          testsPassed: passed,
          avgScore: avg,
          bestScore: best,
          streak: 1,
        },
      };
    }
  },

  async getNotifications(userId: string): Promise<{ notifications: StudentNotification[]; unreadCount: number }> {
    try {
      return await apiClient.get<{ notifications: StudentNotification[]; unreadCount: number }>(`/answerer/notifications?userId=${encodeURIComponent(userId)}`);
    } catch {
      return { notifications: [], unreadCount: 0 };
    }
  },

  async markNotificationRead(userId: string, notificationId: string): Promise<any> {
    try {
      return await apiClient.post("/answerer/notifications/read", { userId, notificationId });
    } catch {
      return { success: true };
    }
  },

  async getCategories(userId: string): Promise<{ categories: any[] }> {
    try {
      return await apiClient.get<{ categories: any[] }>("/answerer/exam-categories");
    } catch {
      return { categories: [] };
    }
  },

  async getDocuments(userId?: string): Promise<{ documents: StudentDocument[] }> {
    try {
      return await apiClient.get<{ documents: StudentDocument[] }>("/answerer/documents");
    } catch {
      return { documents: [] };
    }
  },

  async getVideos(userId?: string): Promise<{ videos: StudentVideo[] }> {
    try {
      return await apiClient.get<{ videos: StudentVideo[] }>("/answerer/classes");
    } catch {
      return { videos: [] };
    }
  },

  async getClasses(
    userId?: string,
    params?: { search?: string; category?: string }
  ): Promise<{ classes: StudentVideoClass[]; categories?: string[] }> {
    try {
      const res = await apiClient.get<any>("/answerer/classes", { params });
      return {
        classes: res.classes || res.videos || [],
        categories: res.categories || [],
      };
    } catch {
      return { classes: [], categories: [] };
    }
  },

  async trackVideoView(videoId: string, userId: string): Promise<any> {
    try {
      return await apiClient.post(`/answerer/classes/${videoId}/view`, { userId });
    } catch {
      return { success: true };
    }
  },
};
