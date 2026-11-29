import { apiClient } from "./client";

export interface VideoLecture {
  id: string;
  title: string;
  description?: string;
  category?: string;
  duration?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  uploadDate?: string;
  views?: number;
}

export interface LearningDocument {
  id: string;
  title: string;
  category?: string;
  description?: string;
  fileUrl: string;
  fileSize?: string;
  uploadDate?: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  date?: string;
  createdAt?: string;
  priority?: "normal" | "urgent" | "high";
  targetRole?: string;
}

export const learningApi = {
  // Video Lectures
  async getVideos(): Promise<{ videos: VideoLecture[] }> {
    return apiClient.get<{ videos: VideoLecture[] }>("/answerer/classes");
  },

  // Learning Documents
  async getDocuments(): Promise<{ documents: LearningDocument[] }> {
    return apiClient.get<{ documents: LearningDocument[] }>("/answerer/documents");
  },

  // Announcements
  async getAnnouncements(): Promise<{ announcements: AnnouncementItem[] }> {
    return apiClient.get<{ announcements: AnnouncementItem[] }>("/answerer/announcements");
  },

  // Bookmarks
  async getBookmarks(userId: string): Promise<{ bookmarks: any[] }> {
    return apiClient.get<{ bookmarks: any[] }>("/answerer/bookmarks", { params: { userId } });
  },

  async toggleBookmark(payload: {
    userId: string;
    type: "test" | "question";
    testId: string;
    questionId?: string;
    title?: string;
    question?: string;
  }): Promise<{ bookmarked: boolean }> {
    return apiClient.post("/answerer/bookmarks/toggle", payload);
  },

  async addBookmark(payload: { userId: string; questionId?: string; testId: string; title?: string; type?: string }): Promise<any> {
    return apiClient.post("/answerer/bookmarks/toggle", {
      type: "question",
      ...payload,
    });
  },

  async removeBookmark(bookmarkId: string, userId: string): Promise<any> {
    return apiClient.delete(`/answerer/bookmarks/${bookmarkId}`, { params: { userId } }).catch(() => {
      // If direct delete not supported, use toggle
      return apiClient.post("/answerer/bookmarks/toggle", { userId, testId: bookmarkId });
    });
  },

  // Change Student Password
  async changePassword(payload: { userId: string; oldPassword?: string; currentPassword?: string; newPassword: string; role?: string }): Promise<any> {
    return apiClient.post("/auth/change-password", {
      role: "answerer",
      oldPassword: payload.oldPassword || payload.currentPassword,
      ...payload,
    });
  },
};
