import { describe, expect, it } from "vitest";
import {
  evaluateBlockStatus,
  isMeterActiveAt,
  isRuleActiveAt,
  isWinterOvernightBanActiveAt,
} from "./statusEngine";
import type { ParkingBlockProps, ZoneHoursEntry } from "./types";

const sampleBlock: ParkingBlockProps = {
  id: "123-L",
  st: "W ARMITAGE AVE",
  sd: "O",
  lo: 2001,
  hi: 2059,
  zn: "143",
  wd: "32",
  bf: 0,
};

describe("isRuleActiveAt", () => {
  it("handles same-day daytime windows", () => {
    const rule = { days: ["Mon", "Tue", "Wed", "Thu", "Fri"] as const, start: "06:00", end: "18:00" };
    // Wed Dec 9 2026 10:00
    expect(isRuleActiveAt({ ...rule, days: [...rule.days] }, new Date(2026, 11, 9, 10, 0))).toBe(true);
    // Wed Dec 9 2026 19:00
    expect(isRuleActiveAt({ ...rule, days: [...rule.days] }, new Date(2026, 11, 9, 19, 0))).toBe(false);
  });

  it("handles overnight wrap-around rules across midnight", () => {
    const rule = { days: ["Mon", "Tue", "Wed", "Thu", "Fri"] as const, start: "18:00", end: "06:00" };
    // Fri Dec 11 2026 22:00 -> active
    expect(isRuleActiveAt({ ...rule, days: [...rule.days] }, new Date(2026, 11, 11, 22, 0))).toBe(true);
    // Sat Dec 12 2026 03:00 -> active because Fri night wraps into Sat morning
    expect(isRuleActiveAt({ ...rule, days: [...rule.days] }, new Date(2026, 11, 12, 3, 0))).toBe(true);
    // Sat Dec 12 2026 07:00 -> inactive
    expect(isRuleActiveAt({ ...rule, days: [...rule.days] }, new Date(2026, 11, 12, 7, 0))).toBe(false);
  });
});

describe("isMeterActiveAt", () => {
  it("treats neighborhood meters as free on Sundays and after 10pm", () => {
    // Logan Square (west of Halsted, north of North Ave)
    const lng = -87.706;
    const lat = 41.923;
    // Sun Dec 6 2026 14:00 -> free
    expect(isMeterActiveAt(lng, lat, new Date(2026, 11, 6, 14, 0)).active).toBe(false);
    // Mon Dec 7 2026 14:00 -> active
    expect(isMeterActiveAt(lng, lat, new Date(2026, 11, 7, 14, 0)).active).toBe(true);
    // Mon Dec 7 2026 22:15 -> free after 10pm
    expect(isMeterActiveAt(lng, lat, new Date(2026, 11, 7, 22, 15)).active).toBe(false);
  });

  it("treats downtown/central meters as paid on Sundays", () => {
    // The Loop (inside Roosevelt..North Ave, east of Halsted)
    const lng = -87.629;
    const lat = 41.882;
    expect(isMeterActiveAt(lng, lat, new Date(2026, 11, 6, 14, 0))).toEqual({
      active: true,
      isCentral: true,
    });
  });
});

describe("isWinterOvernightBanActiveAt", () => {
  it("is active 3am-7am between Dec 1 and Apr 1", () => {
    expect(isWinterOvernightBanActiveAt(new Date(2026, 11, 10, 4, 30))).toBe(true);
    expect(isWinterOvernightBanActiveAt(new Date(2026, 11, 10, 8, 0))).toBe(false);
    expect(isWinterOvernightBanActiveAt(new Date(2026, 6, 10, 4, 30))).toBe(false);
  });
});

describe("evaluateBlockStatus", () => {
  it("returns unknown (gray) when a permit zone has no saved hours", () => {
    const res = evaluateBlockStatus({
      props: sampleBlock,
      lng: -87.678,
      lat: 41.918,
      date: new Date(2026, 11, 9, 14, 0),
      zoneHours: {},
      isMetered: false,
    });
    expect(res.status).toBe("unknown");
  });

  it("returns permit_active or free based on saved zone hours", () => {
    const zoneHours: Record<string, ZoneHoursEntry> = {
      "143": {
        zone: "143",
        rule: [{ days: ["Mon", "Tue", "Wed", "Thu", "Fri"], start: "18:00", end: "06:00" }],
        source: "street sign",
        verified_date: "2026-12-05",
      },
    };
    expect(
      evaluateBlockStatus({
        props: sampleBlock,
        lng: -87.678,
        lat: 41.918,
        date: new Date(2026, 11, 9, 20, 0),
        zoneHours,
        isMetered: false,
      }).status,
    ).toBe("permit_active");

    expect(
      evaluateBlockStatus({
        props: sampleBlock,
        lng: -87.678,
        lat: 41.918,
        date: new Date(2026, 11, 9, 14, 0),
        zoneHours,
        isMetered: false,
      }).status,
    ).toBe("free");
  });
});
