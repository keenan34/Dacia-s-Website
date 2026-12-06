import type {
  DrawnMeteredBlock,
  ParkingBackupData,
  ZoneHoursEntry,
} from "./types";

const STORAGE_KEY = "chicago_parking_state_v1";

export interface StoredParkingState {
  zoneHours: Record<string, ZoneHoursEntry>;
  meteredBlockIds: string[];
  drawnMeteredBlocks: DrawnMeteredBlock[];
}

const EMPTY_STATE: StoredParkingState = {
  zoneHours: {},
  meteredBlockIds: [],
  drawnMeteredBlocks: [],
};

export function loadParkingState(): StoredParkingState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<StoredParkingState>;
    return {
      zoneHours: parsed.zoneHours ?? {},
      meteredBlockIds: Array.isArray(parsed.meteredBlockIds)
        ? parsed.meteredBlockIds
        : [],
      drawnMeteredBlocks: Array.isArray(parsed.drawnMeteredBlocks)
        ? parsed.drawnMeteredBlocks
        : [],
    };
  } catch {
    return EMPTY_STATE;
  }
}

export function saveParkingState(state: StoredParkingState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function exportParkingJson(state: StoredParkingState): string {
  const payload: ParkingBackupData = {
    version: 1,
    exportedAt: new Date().toISOString(),
    zoneHours: state.zoneHours,
    meteredBlockIds: state.meteredBlockIds,
    drawnMeteredBlocks: state.drawnMeteredBlocks,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseParkingImportJson(raw: string): StoredParkingState {
  const parsed = JSON.parse(raw) as Partial<ParkingBackupData>;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid backup JSON");
  }
  return {
    zoneHours:
      parsed.zoneHours && typeof parsed.zoneHours === "object"
        ? parsed.zoneHours
        : {},
    meteredBlockIds: Array.isArray(parsed.meteredBlockIds)
      ? parsed.meteredBlockIds.filter((x): x is string => typeof x === "string")
      : [],
    drawnMeteredBlocks: Array.isArray(parsed.drawnMeteredBlocks)
      ? parsed.drawnMeteredBlocks
      : [],
  };
}
