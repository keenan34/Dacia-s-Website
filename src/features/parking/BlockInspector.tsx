import { ExternalLink, Plus, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/Button";
import {
  ALL_DAYS,
  type DayOfWeek,
  type EvaluatedStatus,
  type ParkingBlockProps,
  type ZoneHoursEntry,
  type ZoneRule,
} from "./types";

interface BlockInspectorProps {
  block: ParkingBlockProps;
  lat: number;
  lng: number;
  status: EvaluatedStatus;
  existingHours?: ZoneHoursEntry;
  isMetered: boolean;
  onToggleMetered: (blockId: string) => void;
  onSaveZoneHours: (entry: ZoneHoursEntry) => void;
  onDeleteZoneHours: (zone: string) => void;
  onClose: () => void;
}

const STATUS_META: Record<
  EvaluatedStatus["status"],
  { label: string; colorClass: string }
> = {
  free: { label: "Free right now", colorClass: "bg-[#22c55e]" },
  permit_active: { label: "Permit required now", colorClass: "bg-[#eab308]" },
  meter_active: { label: "Paid meter active", colorClass: "bg-[#3b82f6]" },
  unknown: { label: "Unknown hours", colorClass: "bg-[#71717a]" },
};

const PRESETS: Array<{ label: string; rule: ZoneRule[]; isFree?: boolean }> = [
  {
    label: "Free Parking (Always Free)",
    rule: [{ days: [], start: "00:00", end: "00:00" }],
    isFree: true,
  },
  {
    label: "No Parking Anytime (Permit Only)",
    rule: [{ days: [...ALL_DAYS], start: "00:00", end: "24:00" }],
  },
  {
    label: "6pm–6am Daily",
    rule: [{ days: [...ALL_DAYS], start: "18:00", end: "06:00" }],
  },
  {
    label: "6am–6pm Daily",
    rule: [{ days: [...ALL_DAYS], start: "06:00", end: "18:00" }],
  },
  {
    label: "Mon–Fri 8am–6pm",
    rule: [
      {
        days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
        start: "08:00",
        end: "18:00",
      },
    ],
  },
];

function isFreeParkingRules(rules: ZoneRule[]): boolean {
  return rules.length === 1 && rules[0].days.length === 0;
}

function formatRuleSummary(r: ZoneRule): string {
  if (r.days.length === 0) {
    return "Free parking (no permit required)";
  }
  const isAllDays = r.days.length === 7;
  const is24h =
    r.start === r.end || (r.start === "00:00" && r.end === "24:00");
  if (isAllDays && is24h) {
    return "No parking anytime except permit";
  }
  const dayLabel = isAllDays ? "All Days" : r.days.join(", ");
  return is24h ? `${dayLabel} · 24 hours` : `${dayLabel} · ${r.start}–${r.end}`;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function BlockInspector({
  block,
  lat,
  lng,
  status,
  existingHours,
  isMetered,
  onToggleMetered,
  onSaveZoneHours,
  onDeleteZoneHours,
  onClose,
}: BlockInspectorProps) {
  const [editingHours, setEditingHours] = useState(false);
  const [rules, setRules] = useState<ZoneRule[]>([]);
  const [source, setSource] = useState("Street sign");
  const [verifiedDate, setVerifiedDate] = useState(todayIso());

  useEffect(() => {
    setEditingHours(false);
    if (existingHours) {
      setRules(existingHours.rule.map((r) => ({ ...r, days: [...r.days] })));
      setSource(existingHours.source || "Street sign");
      setVerifiedDate(existingHours.verified_date || todayIso());
    } else {
      setRules([{ days: [...ALL_DAYS], start: "18:00", end: "06:00" }]);
      setSource("Street sign");
      setVerifiedDate(todayIso());
    }
  }, [block.id, existingHours]);

  const meta = STATUS_META[status.status];
  const sideLabel =
    block.sd === "O" ? "Odd side" : block.sd === "E" ? "Even side" : "Both";
  const streetViewUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lng.toFixed(6)}`;

  function toggleDay(ruleIdx: number, day: DayOfWeek) {
    setRules((prev) =>
      prev.map((r, i) => {
        if (i !== ruleIdx) return r;
        const has = r.days.includes(day);
        return {
          ...r,
          days: has ? r.days.filter((d) => d !== day) : [...r.days, day],
        };
      }),
    );
  }

  function handleSave() {
    if (!block.zn) return;
    const isFree = isFreeParkingRules(rules);
    const validRules = isFree
      ? [{ days: [], start: "00:00", end: "00:00" }]
      : rules.filter((r) => r.days.length > 0);
    if (validRules.length === 0) return;

    onSaveZoneHours({
      zone: block.zn,
      rule: validRules,
      source: source.trim() || "Street sign",
      verified_date: verifiedDate || todayIso(),
    });
    setEditingHours(false);
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 max-h-[75dvh] overflow-y-auto border-t border-border-strong bg-surface p-4 sm:inset-x-auto sm:top-4 sm:right-4 sm:bottom-auto sm:w-96 sm:max-h-[calc(100dvh-2rem)] sm:border">
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 className="truncate text-base font-semibold text-text">
              {block.st}
            </h2>
            <p className="font-mono text-xs text-muted">
              {block.lo}–{block.hi} · {sideLabel}
              {block.wd ? ` · Ward ${block.wd}` : ""}
            </p>
          </div>

          <button
            type="button"
            aria-label="Close block inspector"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center border border-border bg-bg text-muted hover:text-text"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-3 border border-border bg-bg p-3">
          <span className={`h-3 w-3 shrink-0 ${meta.colorClass}`} />
          <div className="min-w-0">
            <p className="text-sm font-medium text-text">{meta.label}</p>
            <p className="text-xs text-muted">{status.reason}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="border border-border bg-bg p-2.5">
            <span className="block text-muted">Permit Zone</span>
            <span className="font-mono text-sm font-semibold text-text">
              {block.zn ? `Zone ${block.zn}` : "None"}
            </span>
          </div>
          <div className="border border-border bg-bg p-2.5">
            <span className="block text-muted">Metered Block</span>
            <span className="font-mono text-sm font-semibold text-text">
              {isMetered ? "Yes (manual)" : "No"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => onToggleMetered(block.id)}
            className="flex-1 text-xs"
          >
            {isMetered ? "Unmark metered" : "Mark as metered"}
          </Button>

          {block.zn ? (
            <Button
              type="button"
              variant="primary"
              onClick={() => setEditingHours((prev) => !prev)}
              className="flex-1 text-xs"
            >
              {editingHours
                ? "Close hours"
                : existingHours
                  ? "Edit zone hours"
                  : "Add zone hours"}
            </Button>
          ) : null}
        </div>

        <a
          href={streetViewUrl}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-[40px] w-full items-center justify-center gap-2 border border-border bg-bg px-3 py-2 text-xs font-medium text-text transition-colors duration-150 hover:border-border-strong hover:bg-surface-hover"
        >
          <ExternalLink className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
          <span>Check sign in Street View</span>
        </a>

        {block.zn && existingHours && !editingHours ? (
          <div className="space-y-1.5 border border-border bg-bg p-3 text-xs">
            <p className="font-medium text-text">
              Recorded Zone {block.zn} hours
            </p>
            {existingHours.rule.map((r, idx) => (
              <p key={idx} className="font-mono text-muted">
                {formatRuleSummary(r)}
              </p>
            ))}
            <p className="text-[11px] text-muted">
              Source: {existingHours.source} ({existingHours.verified_date})
            </p>
          </div>
        ) : null}

        {block.zn && editingHours ? (
          <div className="space-y-4 border-t border-border pt-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-text">
                Quick sign presets (Zone {block.zn})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setRules(
                        preset.rule.map((r) => ({ ...r, days: [...r.days] })),
                      )
                    }
                    className={`cursor-pointer border px-2.5 py-1 text-xs transition-colors ${
                      preset.isFree
                        ? "border-[#22c55e] bg-bg text-[#22c55e] hover:bg-[#22c55e] hover:text-bg"
                        : "border-border bg-bg text-muted hover:border-border-strong hover:text-text"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {isFreeParkingRules(rules) ? (
              <div className="border border-[#22c55e] bg-bg p-3 text-xs text-[#22c55e]">
                Marked as <strong>Free Parking</strong> — no permit required at
                any hour. Click Save to apply to all Zone {block.zn} blocks.
              </div>
            ) : (
            <div className="space-y-3">
              {rules.map((r, idx) => (
                <div
                  key={idx}
                  className="space-y-2.5 border border-border bg-bg p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted">
                      Rule {idx + 1}
                    </span>
                    {rules.length > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setRules((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="cursor-pointer text-xs text-danger hover:underline"
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {ALL_DAYS.map((day) => {
                      const active = r.days.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => toggleDay(idx, day)}
                          className={`cursor-pointer border py-1 font-mono text-[11px] transition-colors ${
                            active
                              ? "border-accent bg-accent text-accent-text"
                              : "border-border bg-surface text-muted hover:text-text"
                          }`}
                        >
                          {day.slice(0, 2)}
                        </button>
                      );
                    })}
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
                    <input
                      type="checkbox"
                      checked={
                        r.start === r.end ||
                        (r.start === "00:00" && r.end === "24:00")
                      }
                      onChange={(e) =>
                        setRules((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? e.target.checked
                                ? { ...item, start: "00:00", end: "24:00" }
                                : { ...item, start: "18:00", end: "06:00" }
                              : item,
                          ),
                        )
                      }
                      className="accent-accent"
                    />
                    <span>Anytime (24 hours — no parking except permit)</span>
                  </label>

                  {!(
                    r.start === r.end ||
                    (r.start === "00:00" && r.end === "24:00")
                  ) ? (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1 text-xs text-muted">
                        <span>Start</span>
                        <input
                          type="time"
                          value={r.start}
                          onChange={(e) =>
                            setRules((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, start: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          className="w-full border border-border bg-surface px-2 py-1.5 font-mono text-xs text-text"
                        />
                      </label>
                      <label className="space-y-1 text-xs text-muted">
                        <span>End</span>
                        <input
                          type="time"
                          value={r.end}
                          onChange={(e) =>
                            setRules((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, end: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          className="w-full border border-border bg-surface px-2 py-1.5 font-mono text-xs text-text"
                        />
                      </label>
                    </div>
                  ) : null}
                </div>
              ))}

              <button
                type="button"
                onClick={() =>
                  setRules((prev) => [
                    ...prev,
                    { days: [...ALL_DAYS], start: "18:00", end: "06:00" },
                  ])
                }
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-accent hover:text-accent-hover"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add another rule</span>
              </button>
            </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-xs text-muted">
                <span>Source</span>
                <input
                  type="text"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  className="w-full border border-border bg-bg px-2.5 py-1.5 text-xs text-text"
                />
              </label>
              <label className="space-y-1 text-xs text-muted">
                <span>Verified date</span>
                <input
                  type="date"
                  value={verifiedDate}
                  onChange={(e) => setVerifiedDate(e.target.value)}
                  className="w-full border border-border bg-bg px-2.5 py-1.5 font-mono text-xs text-text"
                />
              </label>
            </div>

            <div className="flex gap-2">
              <Button
                type="button"
                variant="primary"
                onClick={handleSave}
                className="flex-1 text-xs"
              >
                Save Zone {block.zn}
              </Button>
              {existingHours ? (
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => {
                    onDeleteZoneHours(block.zn!);
                    setEditingHours(false);
                  }}
                  className="px-3 text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
