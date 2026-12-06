import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";

export const MEMBERS_QUERY_KEY = ["members", "list"] as const;

export interface MemberDetail {
  profile: Profile;
  secretSantaWishlist: string | null;
  inSecretSanta: boolean;
}

const PROFILE_SELECT =
  "id, username, display_name, avatar_url, bio, custom_title, socials, role, approved, created_at";

export async function fetchApprovedMembers(): Promise<Profile[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("profiles")
    .select(PROFILE_SELECT)
    .or("approved.eq.true,role.eq.admin")
    .order("created_at", { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []) as Profile[];
}

export async function fetchMemberByUsername(
  username: string,
): Promise<MemberDetail | null> {
  if (!supabase) return null;

  const { data: profileData, error: profileError } = await supabase
    .from("profiles")
    .select(PROFILE_SELECT)
    .ilike("username", username)
    .maybeSingle();

  if (profileError) {
    throw profileError;
  }

  if (!profileData) return null;

  const profile = profileData as Profile;

  const { data: ssData } = await supabase
    .from("secret_santa_participants")
    .select("wishlist")
    .eq("user_id", profile.id)
    .limit(1)
    .maybeSingle();

  return {
    profile,
    inSecretSanta: Boolean(ssData),
    secretSantaWishlist:
      (ssData as { wishlist?: string } | null)?.wishlist?.trim() || null,
  };
}
