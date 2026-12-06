export type DayOfWeek = "Sun" | "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat";

export const ALL_DAYS: DayOfWeek[] = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
];

export interface ZoneRule {
  days: DayOfWeek[];
  start: string; // "HH:MM" 24-hour, e.g. "18:00"
  end: string; // "HH:MM" 24-hour, e.g. "06:00" (end < start means overnight)
}

export interface ZoneHoursEntry {
  zone: string;
  rule: ZoneRule[];
  source: string;
  verified_date: string; // "YYYY-MM-DD"
}

export interface DrawnMeteredBlock {
  id: string;
  label: string;
  coordinates: [number, number][];
  createdAt: string;
}

export interface ParkingBlockProps {
  id: string;
  st: string; // Street display name
  sd: string; // Parity: "O" | "E" | "B"
  lo: number; // Low address
  hi: number; // High address
  zn: string | null; // Permit zone number or null
  wd: string | null; // Ward
  bf: number; // 1 if buffer zone, 0 otherwise
  mt?: number; // 1 if metered block from dataset
  mc?: number; // 1 if inside central/downtown meter boundary
}

export type ParkingStatus =
  | "free"
  | "permit_active"
  | "meter_active"
  | "unknown";

export interface EvaluatedStatus {
  status: ParkingStatus;
  reason: string;
}

export interface ParkingBackupData {
  version: 1;
  exportedAt: string;
  zoneHours: Record<string, ZoneHoursEntry>;
  meteredBlockIds: string[];
  drawnMeteredBlocks: DrawnMeteredBlock[];
}
