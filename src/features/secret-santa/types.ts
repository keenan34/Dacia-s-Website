import type { Profile } from "@/lib/types";

export type AvailabilitySlot = "all_day" | "afternoon" | "evening";

export type SecretSantaStatus = "planning" | "locked" | "drawn" | "completed";

export interface SecretSantaEvent {
  id: string;
  title: string;
  budget_label: string;
  location_note: string;
  window_start: string;
  window_end: string;
  locked_date: string | null;
  locked_slot: AvailabilitySlot | null;
  status: SecretSantaStatus;
  created_at: string;
}

export interface SecretSantaParticipant {
  event_id: string;
  user_id: string;
  wishlist: string;
  joined_at: string;
  profile: Pick<Profile, "id" | "username" | "display_name" | "avatar_url">;
}

export interface SecretSantaAvailability {
  event_id: string;
  user_id: string;
  available_date: string;
  slot: AvailabilitySlot;
  updated_at: string;
}

export interface SecretSantaBundle {
  event: SecretSantaEvent | null;
  participants: SecretSantaParticipant[];
  availability: SecretSantaAvailability[];
  profilesById: Record<
    string,
    Pick<Profile, "id" | "username" | "display_name" | "avatar_url">
  >;
}

export interface DateOverlapEntry {
  userId: string;
  slot: AvailabilitySlot;
}

export interface DateOverlapSummary {
  date: string;
  count: number;
  entries: DateOverlapEntry[];
  slotCounts: Record<AvailabilitySlot, number>;
}
