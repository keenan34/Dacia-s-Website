import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import type {
  AvailabilitySlot,
  SecretSantaAvailability,
  SecretSantaBundle,
  SecretSantaEvent,
  SecretSantaParticipant,
} from "./types";

export const SECRET_SANTA_QUERY_KEY = ["secret-santa", "active"] as const;

export async function fetchSecretSantaBundle(): Promise<SecretSantaBundle> {
  if (!supabase) {
    return { event: null, participants: [], availability: [], profilesById: {} };
  }

  const { data: events, error: eventError } = await supabase
    .from("secret_santa_events")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(1);

  if (eventError) throw eventError;

  const event = (events?.[0] as SecretSantaEvent | undefined) ?? null;
  if (!event) {
    return { event: null, participants: [], availability: [], profilesById: {} };
  }

  const [participantsRes, availabilityRes, profilesRes] = await Promise.all([
    supabase
      .from("secret_santa_participants")
      .select("event_id, user_id, wishlist, joined_at")
      .eq("event_id", event.id)
      .order("joined_at", { ascending: true }),
    supabase
      .from("secret_santa_availability")
      .select("event_id, user_id, available_date, slot, updated_at")
      .eq("event_id", event.id)
      .order("available_date", { ascending: true }),
    supabase
      .from("profiles")
      .select("id, username, display_name, avatar_url"),
  ]);

  if (participantsRes.error) throw participantsRes.error;
  if (availabilityRes.error) throw availabilityRes.error;
  if (profilesRes.error) throw profilesRes.error;

  const profilesById: SecretSantaBundle["profilesById"] = {};
  for (const row of (profilesRes.data ?? []) as Array<
    Pick<Profile, "id" | "username" | "display_name" | "avatar_url">
  >) {
    profilesById[row.id] = row;
  }

  const participants: SecretSantaParticipant[] = (
    (participantsRes.data ?? []) as Array<{
      event_id: string;
      user_id: string;
      wishlist: string;
      joined_at: string;
    }>
  ).map((row) => ({
    ...row,
    profile: profilesById[row.user_id] ?? {
      id: row.user_id,
      username: "member",
      display_name: null,
      avatar_url: null,
    },
  }));

  return {
    event,
    participants,
    availability: (availabilityRes.data ?? []) as SecretSantaAvailability[],
    profilesById,
  };
}

export async function joinSecretSanta(input: {
  eventId: string;
  userId: string;
  wishlist?: string;
}) {
  if (!supabase) throw new Error("Supabase is not configured");
  const { error } = await supabase.from("secret_santa_participants").upsert(
    {
      event_id: input.eventId,
      user_id: input.userId,
      wishlist: input.wishlist ?? "",
    },
    { onConflict: "event_id,user_id" },
  );
  if (error) throw error;
}

export async function leaveSecretSanta(input: {
  eventId: string;
  userId: string;
}) {
  if (!supabase) throw new Error("Supabase is not configured");
  const [partRes, availRes] = await Promise.all([
    supabase
      .from("secret_santa_participants")
      .delete()
      .eq("event_id", input.eventId)
      .eq("user_id", input.userId),
    supabase
      .from("secret_santa_availability")
      .delete()
      .eq("event_id", input.eventId)
      .eq("user_id", input.userId),
  ]);
  if (partRes.error) throw partRes.error;
  if (availRes.error) throw availRes.error;
}

export async function saveWishlist(input: {
  eventId: string;
  userId: string;
  wishlist: string;
}) {
  if (!supabase) throw new Error("Supabase is not configured");
  const { error } = await supabase
    .from("secret_santa_participants")
    .update({ wishlist: input.wishlist.trim() })
    .eq("event_id", input.eventId)
    .eq("user_id", input.userId);
  if (error) throw error;
}

export async function setDateAvailability(input: {
  eventId: string;
  userId: string;
  date: string;
  slot: AvailabilitySlot | null;
}) {
  if (!supabase) throw new Error("Supabase is not configured");

  if (input.slot === null) {
    const { error } = await supabase
      .from("secret_santa_availability")
      .delete()
      .eq("event_id", input.eventId)
      .eq("user_id", input.userId)
      .eq("available_date", input.date);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from("secret_santa_availability").upsert(
    {
      event_id: input.eventId,
      user_id: input.userId,
      available_date: input.date,
      slot: input.slot,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "event_id,user_id,available_date" },
  );
  if (error) throw error;
}

export async function updateEventSettings(input: {
  eventId: string;
  title: string;
  budget_label: string;
  location_note: string;
  window_start: string;
  window_end: string;
}) {
  if (!supabase) throw new Error("Supabase is not configured");
  const { error } = await supabase
    .from("secret_santa_events")
    .update({
      title: input.title.trim(),
      budget_label: input.budget_label.trim(),
      location_note: input.location_note.trim(),
      window_start: input.window_start,
      window_end: input.window_end,
    })
    .eq("id", input.eventId);
  if (error) throw error;
}

export async function lockEventDate(input: {
  eventId: string;
  lockedDate: string | null;
  lockedSlot: AvailabilitySlot | null;
}) {
  if (!supabase) throw new Error("Supabase is not configured");
  const { error } = await supabase
    .from("secret_santa_events")
    .update({
      locked_date: input.lockedDate,
      locked_slot: input.lockedSlot,
      status: input.lockedDate ? "locked" : "planning",
    })
    .eq("id", input.eventId);
  if (error) throw error;
}
