import type { NbaStatKey, SlipLeg } from "./types";

const STORAGE_PREFIX = "nba_custom_lines_v1_";
const SLIP_STORAGE_PREFIX = "nba_slip_v1_";
const PREGAME_SNAPSHOT_PREFIX = "nba_pregame_snapshot_v1_";
const PREGAME_ODDS_PREFIX = "nba_pregame_odds_v1_";

export type PregameOddsSnapshot = Record<
  string,
  Partial<Record<NbaStatKey, { over?: number; under?: number }>>
>;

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

export function loadPregameSnapshot(
  dateKey: string,
): Record<string, Partial<Record<NbaStatKey, number>>> {
  try {
    const raw = window.localStorage.getItem(
      `${PREGAME_SNAPSHOT_PREFIX}${dateKey}`,
    );
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, Partial<Record<NbaStatKey, number>>>)
      : {};
  } catch {
    return {};
  }
}

export function savePregameSnapshot(
  dateKey: string,
  snapshot: Record<string, Partial<Record<NbaStatKey, number>>>,
): void {
  try {
    if (Object.keys(snapshot).length === 0) return;
    const existing = loadPregameSnapshot(dateKey);
    const merged: Record<string, Partial<Record<NbaStatKey, number>>> = {
      ...existing,
    };
    for (const [playerId, lines] of Object.entries(snapshot)) {
      merged[playerId] = { ...(merged[playerId] ?? {}), ...lines };
    }
    window.localStorage.setItem(
      `${PREGAME_SNAPSHOT_PREFIX}${dateKey}`,
      JSON.stringify(merged),
    );
  } catch {
    // Ignore quota errors
  }
}

export function loadPregameOddsSnapshot(dateKey: string): PregameOddsSnapshot {
  try {
    const raw = window.localStorage.getItem(
      `${PREGAME_ODDS_PREFIX}${dateKey}`,
    );
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as PregameOddsSnapshot)
      : {};
  } catch {
    return {};
  }
}

export function savePregameOddsSnapshot(
  dateKey: string,
  snapshot: PregameOddsSnapshot,
): void {
  try {
    if (Object.keys(snapshot).length === 0) return;
    const existing = loadPregameOddsSnapshot(dateKey);
    const merged: PregameOddsSnapshot = { ...existing };
    for (const [playerId, stats] of Object.entries(snapshot)) {
      const prevPlayer = merged[playerId] ?? {};
      const nextPlayer = { ...prevPlayer };
      for (const [statKey, dirs] of Object.entries(stats)) {
        const st = statKey as NbaStatKey;
        if (!dirs) continue;
        nextPlayer[st] = { ...(nextPlayer[st] ?? {}), ...dirs };
      }
      merged[playerId] = nextPlayer;
    }
    window.localStorage.setItem(
      `${PREGAME_ODDS_PREFIX}${dateKey}`,
      JSON.stringify(merged),
    );
  } catch {
    // Ignore quota errors
  }
}
