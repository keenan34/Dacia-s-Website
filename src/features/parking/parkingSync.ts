import { supabase } from "@/lib/supabase";
import type { ZoneHoursEntry, ZoneRule } from "./types";

interface ParkingZoneRow {
  zone: string;
  rule: ZoneRule[];
  source: string;
  verified_date: string;
}

export async function fetchSharedZoneHours(): Promise<
  Record<string, ZoneHoursEntry> | null
> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("parking_zone_hours")
    .select("zone, rule, source, verified_date");

  if (error || !data) {
    return null;
  }

  const map: Record<string, ZoneHoursEntry> = {};
  for (const row of data as ParkingZoneRow[]) {
    if (row.zone && Array.isArray(row.rule)) {
      map[row.zone] = {
        zone: row.zone,
        rule: row.rule,
        source: row.source || "Street sign",
        verified_date: row.verified_date || "",
      };
    }
  }
  return map;
}

export async function upsertSharedZoneHours(
  entry: ZoneHoursEntry,
): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("parking_zone_hours").upsert(
    {
      zone: entry.zone,
      rule: entry.rule,
      source: entry.source,
      verified_date: entry.verified_date,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "zone" },
  );
  return !error;
}

export async function upsertManySharedZoneHours(
  entries: ZoneHoursEntry[],
): Promise<boolean> {
  if (entries.length === 0) return true;
  if (!supabase) return false;
  const now = new Date().toISOString();
  const rows = entries.map((entry) => ({
    zone: entry.zone,
    rule: entry.rule,
    source: entry.source,
    verified_date: entry.verified_date,
    updated_at: now,
  }));
  const { error } = await supabase
    .from("parking_zone_hours")
    .upsert(rows, { onConflict: "zone" });
  return !error;
}

export async function deleteSharedZoneHours(zone: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase
    .from("parking_zone_hours")
    .delete()
    .eq("zone", zone);
  return !error;
}
