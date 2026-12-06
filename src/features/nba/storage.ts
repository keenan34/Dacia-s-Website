const STORAGE_PREFIX = "nba_custom_lines_v1_";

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
