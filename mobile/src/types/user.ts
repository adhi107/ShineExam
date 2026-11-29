export type UserRole = "answerer" | "admin" | "super_admin";

export interface UserCandidate {
  id?: string;
  _id?: string;
  userId: string;
  name: string;
  email: string;
  collegeEmail?: string;
  role: UserRole;
  courseStream?: string;
  isActive: boolean;
  statusReason?: string;
  validUntil?: string;
  lastLoginAt?: string;
  createdAt?: string;
}
