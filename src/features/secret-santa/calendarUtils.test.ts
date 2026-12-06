import { describe, expect, it } from "vitest";
import {
  formatDisplayDate,
  formatSlot,
  getMonthGrids,
  pickDominantSlot,
  rankBestDates,
  summarizeOverlapSlots,
} from "./calendarUtils";
import type { SecretSantaAvailability } from "./types";

function makeAvail(
  userId: string,
  date: string,
  slot: SecretSantaAvailability["slot"] = "all_day",
): SecretSantaAvailability {
  return {
    event_id: "evt-1",
    user_id: userId,
    available_date: date,
    slot,
    updated_at: "2026-12-05T00:00:00Z",
  };
}

describe("getMonthGrids", () => {
  it("builds grids across a year boundary with proper inWindow flags", () => {
    const grids = getMonthGrids("2026-12-20", "2027-01-05");
    expect(grids).toHaveLength(2);
    expect(grids[0].label).toBe("December 2026");
    expect(grids[1].label).toBe("January 2027");

    const dec19 = grids[0].cells.find((c) => c?.iso === "2026-12-19");
    const dec20 = grids[0].cells.find((c) => c?.iso === "2026-12-20");
    const jan5 = grids[1].cells.find((c) => c?.iso === "2027-01-05");
    const jan6 = grids[1].cells.find((c) => c?.iso === "2027-01-06");

    expect(dec19?.inWindow).toBe(false);
    expect(dec20?.inWindow).toBe(true);
    expect(jan5?.inWindow).toBe(true);
    expect(jan6?.inWindow).toBe(false);
  });

  it("returns empty array when window is reversed", () => {
    expect(getMonthGrids("2026-12-31", "2026-12-01")).toEqual([]);
  });
});

describe("rankBestDates", () => {
  it("ranks by highest turnout first and breaks ties by earliest date", () => {
    const rows: SecretSantaAvailability[] = [
      makeAvail("u1", "2026-12-22", "evening"),
      makeAvail("u2", "2026-12-22", "evening"),
      makeAvail("u1", "2026-12-19", "all_day"),
      makeAvail("u2", "2026-12-19", "evening"),
      makeAvail("u3", "2026-12-19", "afternoon"),
      makeAvail("u1", "2026-12-18", "all_day"),
      makeAvail("u2", "2026-12-18", "all_day"),
    ];

    const ranked = rankBestDates(rows, 5);
    expect(ranked.map((r) => r.date)).toEqual([
      "2026-12-19",
      "2026-12-18",
      "2026-12-22",
    ]);
    expect(ranked[0].count).toBe(3);
    expect(ranked[0].slotCounts).toEqual({
      all_day: 1,
      afternoon: 1,
      evening: 1,
    });
  });
});

describe("formatters & slot overlap summary", () => {
  it("formats dates and slots cleanly", () => {
    expect(formatDisplayDate("2026-12-19")).toBe("Sat, Dec 19");
    expect(formatSlot("all_day")).toBe("All day");
    expect(formatSlot("evening")).toBe("Evening");
  });

  it("picks the true shared window instead of defaulting to all_day when someone is restricted", () => {
    expect(pickDominantSlot({ all_day: 3, afternoon: 0, evening: 1 })).toBe(
      "evening",
    );
    expect(pickDominantSlot({ all_day: 2, afternoon: 1, evening: 0 })).toBe(
      "afternoon",
    );
    expect(pickDominantSlot({ all_day: 3, afternoon: 0, evening: 0 })).toBe(
      "all_day",
    );
  });

  it("summarizes mixed afternoon/evening availability accurately", () => {
    expect(
      summarizeOverlapSlots({ all_day: 2, afternoon: 0, evening: 1 }),
    ).toBe("Evening");
    expect(
      summarizeOverlapSlots({ all_day: 2, afternoon: 1, evening: 0 }),
    ).toBe("Afternoon");
    expect(
      summarizeOverlapSlots({ all_day: 3, afternoon: 0, evening: 0 }),
    ).toBe("All day");
    expect(
      summarizeOverlapSlots({ all_day: 1, afternoon: 1, evening: 2 }),
    ).toBe("Afternoon (2) · Evening (3)");
  });
});
