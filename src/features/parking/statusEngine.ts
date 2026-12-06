import { METER_RULES, type MeterRulesConfig } from "./meterRules";
import {
  ALL_DAYS,
  type DayOfWeek,
  type EvaluatedStatus,
  type ParkingBlockProps,
  type ZoneHoursEntry,
  type ZoneRule,
} from "./types";

export function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number.parseInt(hStr ?? "0", 10);
  const m = Number.parseInt(mStr ?? "0", 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function getDayOfWeek(date: Date): DayOfWeek {
  return ALL_DAYS[date.getDay()];
}

function getPreviousDay(day: DayOfWeek): DayOfWeek {
  const idx = ALL_DAYS.indexOf(day);
  return ALL_DAYS[(idx + 6) % 7];
}

export function isRuleActiveAt(rule: ZoneRule, date: Date): boolean {
  if (!rule.days || rule.days.length === 0) return false;

  const day = getDayOfWeek(date);
  const prevDay = getPreviousDay(day);
  const nowMin = date.getHours() * 60 + date.getMinutes();

  const startMin = parseTimeToMinutes(rule.start);
  const endMin = parseTimeToMinutes(rule.end);

  // Full 24h ("00:00" to "24:00" or equal start/end like "00:00"-"00:00")
  if (startMin === endMin || (startMin === 0 && endMin >= 1440)) {
    return rule.days.includes(day);
  }

  // Same-day window (e.g. 06:00 - 18:00)
  if (startMin < endMin) {
    return rule.days.includes(day) && nowMin >= startMin && nowMin < endMin;
  }

  // Overnight wrap-around window (e.g. 18:00 - 06:00)
  const inLatePart = rule.days.includes(day) && nowMin >= startMin;
  const inEarlyPart = rule.days.includes(prevDay) && nowMin < endMin;
  return inLatePart || inEarlyPart;
}

export function isZoneRestrictedAt(
  entry: ZoneHoursEntry | undefined,
  date: Date,
): "active" | "inactive" | "unknown" {
  if (!entry || !entry.rule || entry.rule.length === 0) {
    return "unknown";
  }
  const active = entry.rule.some((r) => isRuleActiveAt(r, date));
  return active ? "active" : "inactive";
}

export function isInCentralMeterArea(
  lng: number,
  lat: number,
  config: MeterRulesConfig = METER_RULES,
): boolean {
  const { southLat, northLat, westLng, eastLng } = config.centralBounds;
  return (
    lat >= southLat && lat <= northLat && lng >= westLng && lng <= eastLng
  );
}

export function isMeterActiveAt(
  lng: number,
  lat: number,
  date: Date,
  config: MeterRulesConfig = METER_RULES,
): { active: boolean; isCentral: boolean } {
  const isCentral = isInCentralMeterArea(lng, lat, config);
  const schedule = isCentral
    ? config.centralSchedule
    : config.neighborhoodSchedule;
  const active = isRuleActiveAt(schedule, date);
  return { active, isCentral };
}

export function isWinterOvernightBanActiveAt(
  date: Date,
  config: MeterRulesConfig = METER_RULES,
): boolean {
  const { startMonth, startDay, endMonth, endDay, startHour, endHour } =
    config.winterOvernightBan;
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hour = date.getHours();

  const inSeason =
    month > startMonth ||
    (month === startMonth && day >= startDay) ||
    month < endMonth ||
    (month === endMonth && day <= endDay);

  if (!inSeason) return false;
  return hour >= startHour && hour < endHour;
}

export function evaluateBlockStatus(input: {
  props: ParkingBlockProps;
  lng: number;
  lat: number;
  date: Date;
  zoneHours: Record<string, ZoneHoursEntry>;
  isMetered: boolean;
  config?: MeterRulesConfig;
}): EvaluatedStatus {
  const { props, lng, lat, date, zoneHours, isMetered, config = METER_RULES } =
    input;

  if (isMetered) {
    const meter = isMeterActiveAt(lng, lat, date, config);
    if (meter.active) {
      return {
        status: "meter_active",
        reason: meter.isCentral
          ? "Downtown paid meter active now"
          : "Neighborhood paid meter active now",
      };
    }
    return {
      status: "free",
      reason: meter.isCentral
        ? "Free now (outside downtown meter hours)"
        : "Free now (outside neighborhood meter hours / Sunday)",
    };
  }

  if (props.zn) {
    const entry = zoneHours[props.zn];
    const zoneState = isZoneRestrictedAt(entry, date);
    if (zoneState === "unknown") {
      return {
        status: "unknown",
        reason: `Zone ${props.zn} hours not recorded yet — check street sign`,
      };
    }
    if (zoneState === "active") {
      const isAnytime = entry?.rule.some(
        (r) =>
          r.days.length === 7 &&
          (r.start === r.end || (r.start === "00:00" && r.end === "24:00")),
      );
      return {
        status: "permit_active",
        reason: isAnytime
          ? `Zone ${props.zn} — No parking anytime except permit`
          : `Zone ${props.zn} permit required right now`,
      };
    }
    return {
      status: "free",
      reason: `Free now (Zone ${props.zn} restriction inactive)`,
    };
  }

  return {
    status: "free",
    reason: "Free street parking (no permit zone or meter)",
  };
}
