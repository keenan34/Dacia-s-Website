import type {
  AvailabilitySlot,
  DateOverlapSummary,
  SecretSantaAvailability,
} from "./types";

export interface CalendarCell {
  iso: string;
  day: number;
  inWindow: boolean;
}

export interface CalendarMonthGrid {
  key: string;
  label: string;
  cells: Array<CalendarCell | null>;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parseIsoDate(iso: string): { year: number; month: number; day: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return { year: y, month: m, day: d };
}

function toIso(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getMonthGrids(
  windowStart: string,
  windowEnd: string,
): CalendarMonthGrid[] {
  if (!windowStart || !windowEnd || windowStart > windowEnd) {
    return [];
  }

  const start = parseIsoDate(windowStart);
  const end = parseIsoDate(windowEnd);
  const grids: CalendarMonthGrid[] = [];

  let year = start.year;
  let month = start.month;

  while (year < end.year || (year === end.year && month <= end.month)) {
    const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const cells: Array<CalendarCell | null> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push(null);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = toIso(year, month, day);
      cells.push({
        iso,
        day,
        inWindow: iso >= windowStart && iso <= windowEnd,
      });
    }

    while (cells.length % 7 !== 0) {
      cells.push(null);
    }

    grids.push({
      key: `${year}-${String(month).padStart(2, "0")}`,
      label: `${MONTH_NAMES[month - 1]} ${year}`,
      cells,
    });

    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }

  return grids;
}

export function groupAvailabilityByDate(
  availability: SecretSantaAvailability[],
): Record<string, DateOverlapSummary> {
  const map: Record<string, DateOverlapSummary> = {};

  for (const row of availability) {
    const existing = map[row.available_date];
    if (!existing) {
      map[row.available_date] = {
        date: row.available_date,
        count: 1,
        entries: [{ userId: row.user_id, slot: row.slot }],
        slotCounts: {
          all_day: row.slot === "all_day" ? 1 : 0,
          afternoon: row.slot === "afternoon" ? 1 : 0,
          evening: row.slot === "evening" ? 1 : 0,
        },
      };
    } else {
      existing.count += 1;
      existing.entries.push({ userId: row.user_id, slot: row.slot });
      existing.slotCounts[row.slot] += 1;
    }
  }

  return map;
}

export function rankBestDates(
  availability: SecretSantaAvailability[],
  limit = 5,
): DateOverlapSummary[] {
  const grouped = Object.values(groupAvailabilityByDate(availability));

  return grouped
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.date.localeCompare(b.date);
    })
    .slice(0, limit);
}

export function formatSlot(slot: AvailabilitySlot): string {
  switch (slot) {
    case "all_day":
      return "All day";
    case "afternoon":
      return "Afternoon";
    case "evening":
      return "Evening";
  }
}

export function formatDisplayDate(iso: string): string {
  const { year, month, day } = parseIsoDate(iso);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return `${SHORT_DAYS[weekday]}, ${SHORT_MONTHS[month - 1]} ${day}`;
}

export function pickDominantSlot(
  slotCounts: Record<AvailabilitySlot, number>,
): AvailabilitySlot {
  const { afternoon, evening } = slotCounts;

  if (afternoon === 0 && evening === 0) return "all_day";
  if (afternoon === 0 && evening > 0) return "evening";
  if (evening === 0 && afternoon > 0) return "afternoon";

  return evening >= afternoon ? "evening" : "afternoon";
}

export function summarizeOverlapSlots(
  slotCounts: Record<AvailabilitySlot, number>,
): string {
  const { all_day, afternoon, evening } = slotCounts;
  const total = all_day + afternoon + evening;
  if (total === 0) return "";

  if (afternoon === 0 && evening === 0) {
    return "All day";
  }

  if (afternoon === 0) {
    return "Evening";
  }

  if (evening === 0) {
    return "Afternoon";
  }

  const canAfternoon = all_day + afternoon;
  const canEvening = all_day + evening;
  return `Afternoon (${canAfternoon}) · Evening (${canEvening})`;
}
