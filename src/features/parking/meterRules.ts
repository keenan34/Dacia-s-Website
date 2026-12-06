import type { DayOfWeek } from "./types";

export interface MeterSchedule {
  days: DayOfWeek[];
  start: string; // "HH:MM"
  end: string; // "HH:MM"
}

export interface MeterRulesConfig {
  /**
   * Central / Downtown area bounding box.
   * Outside this box (south of Roosevelt, west of Halsted, or north of North Ave)
   * is treated as a Neighborhood meter (free on Sundays).
   * Inside this box is treated as Central / Downtown (paid on Sundays).
   */
  centralBounds: {
    southLat: number; // Roosevelt Rd (~1200 S)
    northLat: number; // North Ave (~1600 N)
    westLng: number; // Halsted St (~800 W)
    eastLng: number; // Lakefront
  };
  neighborhoodSchedule: MeterSchedule;
  centralSchedule: MeterSchedule;
  winterOvernightBan: {
    startMonth: number; // 12 (December)
    startDay: number; // 1
    endMonth: number; // 4 (April)
    endDay: number; // 1
    startHour: number; // 3 (3:00 AM)
    endHour: number; // 7 (7:00 AM)
  };
}

/**
 * Editable default Chicago meter and winter ban rules.
 * Update these values to adjust downtown boundaries or meter cutoff times.
 */
export const METER_RULES: MeterRulesConfig = {
  centralBounds: {
    southLat: 41.8673, // W Roosevelt Rd
    northLat: 41.9103, // W North Ave
    westLng: -87.6475, // N/S Halsted St
    eastLng: -87.58, // Lake Michigan
  },
  neighborhoodSchedule: {
    days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], // Free Sundays
    start: "08:00",
    end: "22:00", // 10:00 PM
  },
  centralSchedule: {
    days: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], // Paid Sundays
    start: "08:00",
    end: "22:00",
  },
  winterOvernightBan: {
    startMonth: 12,
    startDay: 1,
    endMonth: 4,
    endDay: 1,
    startHour: 3,
    endHour: 7,
  },
};
