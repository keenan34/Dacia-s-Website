export type UserRole = "member" | "admin";

export interface SocialLinks {
  instagram?: string;
  discord?: string;
  steam?: string;
  spotify?: string;
}

export interface Profile {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  custom_title: string | null;
  socials: SocialLinks | null;
  role: UserRole;
  approved: boolean;
  created_at: string;
}
