export type UserRole = "member" | "admin";

export interface Profile {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  role: UserRole;
  approved: boolean;
  created_at: string;
}
