import { supabase } from "@/lib/supabase";
import type { Profile, UserRole } from "@/lib/types";

export const ADMIN_PROFILES_QUERY_KEY = ["admin", "profiles"] as const;

export async function fetchAllProfiles(): Promise<Profile[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, username, display_name, avatar_url, bio, custom_title, socials, role, approved, created_at",
    )
    .order("created_at", { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []) as Profile[];
}

export async function updateMemberProfile(input: {
  id: string;
  role?: UserRole;
  approved?: boolean;
  custom_title?: string;
}) {
  if (!supabase) {
    throw new Error("Supabase is not configured");
  }

  const patch: Partial<Pick<Profile, "role" | "approved" | "custom_title">> =
    {};
  if (input.role !== undefined) patch.role = input.role;
  if (input.approved !== undefined) patch.approved = input.approved;
  if (input.custom_title !== undefined) {
    patch.custom_title = input.custom_title.trim();
  }

  const { error } = await supabase
    .from("profiles")
    .update(patch)
    .eq("id", input.id);

  if (error) {
    throw error;
  }
}

export async function deleteMemberProfile(id: string) {
  if (!supabase) {
    throw new Error("Supabase is not configured");
  }

  const { error } = await supabase.from("profiles").delete().eq("id", id);

  if (error) {
    throw error;
  }
}
