import type { SlipLeg } from "./types";

const STORAGE_PREFIX = "nba_custom_lines_v1_";
const SLIP_STORAGE_PREFIX = "nba_slip_v1_";

export function loadCustomLines(dateKey: string): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${dateKey}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0.5) {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveCustomLines(
  dateKey: string,
  lines: Record<string, number>,
): void {
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${dateKey}`,
      JSON.stringify(lines),
    );
  } catch {
    // Ignore quota errors
  }
}

export function loadSlip(dateKey: string): SlipLeg[] {
  try {
    const raw = window.localStorage.getItem(`${SLIP_STORAGE_PREFIX}${dateKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SlipLeg[]) : [];
  } catch {
    return [];
  }
}

export function saveSlip(dateKey: string, legs: SlipLeg[]): void {
  try {
    window.localStorage.setItem(
      `${SLIP_STORAGE_PREFIX}${dateKey}`,
      JSON.stringify(legs),
    );
  } catch {
    // Ignore quota errors
  }
}
