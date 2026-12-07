import { supabase } from "@/lib/supabase";
import type { TrackedSlip, TrackedSlipLeg } from "./types";

const LOCAL_KEY = "nba_tracked_slips_v1";

interface TrackedSlipRow {
  id: string;
  user_id: string;
  slate_date: string;
  projected_odds: number | null;
  legs: TrackedSlipLeg[];
  created_at: string;
}

export function loadLocalTrackedSlips(): TrackedSlip[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TrackedSlip[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalTrackedSlips(slips: TrackedSlip[]): void {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(slips));
  } catch {
    // Ignore quota errors
  }
}

export async function fetchTrackedSlips(
  userId: string,
): Promise<TrackedSlip[] | null> {
  if (!supabase || !userId) return null;
  const { data, error } = await supabase
    .from("nba_tracked_slips")
    .select("id, user_id, slate_date, projected_odds, legs, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error || !data) return null;
  return (data as TrackedSlipRow[]).map((row) => ({
    id: row.id,
    slateDate: row.slate_date,
    projectedOdds: row.projected_odds,
    legs: Array.isArray(row.legs) ? row.legs : [],
    createdAt: row.created_at,
  }));
}

export async function upsertTrackedSlip(
  userId: string,
  slip: TrackedSlip,
): Promise<boolean> {
  if (!supabase || !userId) return false;
  const { error } = await supabase.from("nba_tracked_slips").upsert(
    {
      id: slip.id,
      user_id: userId,
      slate_date: slip.slateDate,
      projected_odds: slip.projectedOdds,
      legs: slip.legs,
      created_at: slip.createdAt,
    },
    { onConflict: "id" },
  );
  return !error;
}

export async function deleteTrackedSlip(
  userId: string,
  id: string,
): Promise<boolean> {
  if (!supabase || !userId) return false;
  const { error } = await supabase
    .from("nba_tracked_slips")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
  return !error;
}
