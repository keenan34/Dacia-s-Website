import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Trash2,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { BookDeepLink, SlipLeg } from "./types";

interface BetSlipBarProps {
  legs: SlipLeg[];
  onRemoveLeg: (id: string) => void;
  onClearSlip: () => void;
}

const DK_NBA_URL = "https://sportsbook.draftkings.com/leagues/basketball/nba";
const FD_NBA_URL = "https://sportsbook.fanduel.com/navigation/nba";

function extractFanDuelPair(
  link?: BookDeepLink,
): { marketId: string; selectionId: string } | null {
  if (!link) return null;
  if (link.url) {
    try {
      const u = new URL(link.url);
      const m =
        u.searchParams.get("marketId") ??
        u.searchParams.get("marketId[0]") ??
        u.searchParams.get("marketId0");
      const s =
        u.searchParams.get("selectionId") ??
        u.searchParams.get("selectionId[0]") ??
        u.searchParams.get("selectionId0");
      if (m && s) return { marketId: m, selectionId: s };
    } catch {
      // ignore invalid URL
    }
  }
  if (link.marketSid && link.sid) {
    return { marketId: link.marketSid, selectionId: link.sid };
  }
  return null;
}

function extractDraftKingsOutcomes(link?: BookDeepLink): string[] {
  if (!link) return [];
  if (link.url) {
    try {
      const u = new URL(link.url);
      const raw =
        u.searchParams.get("outcomes") ?? u.searchParams.get("outcome");
      if (raw) {
        return raw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
    } catch {
      // ignore invalid URL
    }
  }
  if (link.sid) return [link.sid];
  return [];
}

function buildSportsbookSlipUrl(
  book: "draftkings" | "fanduel",
  legs: SlipLeg[],
): { url: string; matchedCount: number } {
  if (book === "fanduel") {
    const pairs = legs
      .map((l) => extractFanDuelPair(l.bookLinks?.fanduel))
      .filter((p): p is NonNullable<typeof p> => p !== null);

    if (pairs.length > 0) {
      const params = pairs
        .map(
          (p, i) =>
            `marketId[${i}]=${encodeURIComponent(p.marketId)}&selectionId[${i}]=${encodeURIComponent(p.selectionId)}`,
        )
        .join("&");
      return {
        url: `https://sportsbook.fanduel.com/addToBetslip?${params}`,
        matchedCount: pairs.length,
      };
    }

    // Fallback to direct single-leg URL if present
    const singleUrl = legs.length === 1 ? legs[0].bookLinks?.fanduel?.url : undefined;
    if (singleUrl) return { url: singleUrl, matchedCount: 1 };
    return { url: FD_NBA_URL, matchedCount: 0 };
  }

  // DraftKings
  const outcomes: string[] = [];
  let firstDkUrl: string | undefined;
  let matchedCount = 0;

  for (const leg of legs) {
    const dk = leg.bookLinks?.draftkings;
    if (!dk) continue;
    if (!firstDkUrl && dk.url) firstDkUrl = dk.url;
    const ids = extractDraftKingsOutcomes(dk);
    if (ids.length > 0) {
      outcomes.push(...ids);
      matchedCount += 1;
    }
  }

  if (legs.length === 1 && firstDkUrl) {
    return { url: firstDkUrl, matchedCount: 1 };
  }

  if (outcomes.length > 0) {
    if (firstDkUrl) {
      try {
        const u = new URL(firstDkUrl);
        u.searchParams.set("outcomes", outcomes.join(","));
        return { url: u.toString(), matchedCount };
      } catch {
        // fall through
      }
    }
    return {
      url: `${DK_NBA_URL}?outcomes=${encodeURIComponent(outcomes.join(","))}`,
      matchedCount,
    };
  }

  return { url: DK_NBA_URL, matchedCount: 0 };
}

function formatSlipText(legs: SlipLeg[]): string {
  const header =
    legs.length === 1
      ? "NBA Prop Pick"
      : `NBA ${legs.length}-Leg Parlay`;
  const lines = legs.map((leg) => {
    const dir = leg.direction === "over" ? "O" : "U";
    return `• ${leg.playerName} (${leg.teamAbbr}) ${dir}${leg.line.toFixed(1)} ${leg.stat} [${leg.l5Hits}/${leg.l5Total} L5]`;
  });
  return `${header}\n${lines.join("\n")}`;
}

export function BetSlipBar({
  legs,
  onRemoveLeg,
  onClearSlip,
}: BetSlipBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  if (legs.length === 0) return null;

  async function copySlipToClipboard(label: string) {
    try {
      await navigator.clipboard.writeText(formatSlipText(legs));
      setCopiedMsg(label);
      window.setTimeout(() => setCopiedMsg(null), 2200);
    } catch {
      // Ignore clipboard failures on non-HTTPS contexts
    }
  }

  function openSportsbook(book: "draftkings" | "fanduel") {
    const { url, matchedCount } = buildSportsbookSlipUrl(book, legs);
    const bookName = book === "draftkings" ? "DraftKings" : "FanDuel";
    const status =
      matchedCount > 0
        ? `Adding ${matchedCount}/${legs.length} leg${matchedCount === 1 ? "" : "s"} to ${bookName}`
        : `Slip copied — opening ${bookName}`;
    void copySlipToClipboard(status);
    window.open(url, "_blank", "noopener,noreferrer");
  }

  const previewSummary = legs
    .slice(0, 3)
    .map(
      (l) =>
        `${l.playerName.split(" ").slice(-1)[0]} ${l.direction === "over" ? "O" : "U"}${l.line.toFixed(1)} ${l.stat}`,
    )
    .join(" · ");

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border-strong bg-surface">
      <div className="mx-auto max-w-6xl">
        {/* Expandable legs drawer */}
        <AnimatePresence initial={false}>
          {expanded ? (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden border-b border-border bg-bg"
            >
              <div className="max-h-[45dvh] space-y-2 overflow-y-auto px-4 py-3 sm:px-6">
                <div className="flex items-center justify-between gap-2 pb-1">
                  <span className="font-mono text-xs text-muted">
                    {legs.length === 1
                      ? "1 Straight Pick"
                      : `${legs.length}-Leg Parlay Slip`}
                  </span>
                  <button
                    type="button"
                    onClick={onClearSlip}
                    className="inline-flex cursor-pointer items-center gap-1 font-mono text-xs text-muted transition-colors hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Clear all
                  </button>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {legs.map((leg) => (
                    <div
                      key={leg.id}
                      className="flex items-center justify-between gap-3 border border-border bg-surface px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <img
                          src={leg.headshot}
                          alt={leg.playerName}
                          className="h-9 w-11 shrink-0 border border-border bg-bg object-contain object-bottom"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-text">
                            {leg.playerName}
                          </p>
                          <p className="font-mono text-xs text-accent">
                            {leg.direction === "over" ? "OVER" : "UNDER"}{" "}
                            {leg.line.toFixed(1)} {leg.stat}
                          </p>
                          <p className="font-mono text-[10px] text-muted">
                            {leg.teamAbbr} {leg.isHome ? "vs" : "@"}{" "}
                            {leg.opponentAbbr} · {leg.l5Hits}/{leg.l5Total} L5
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${leg.playerName} ${leg.stat}`}
                        onClick={() => onRemoveLeg(leg.id)}
                        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center border border-border bg-bg text-muted hover:border-border-strong hover:text-text"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* Bottom docked bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
          >
            <span className="inline-flex shrink-0 items-center gap-1.5 bg-accent px-2.5 py-1 font-mono text-xs font-semibold text-accent-text">
              {legs.length} {legs.length === 1 ? "Leg" : "Legs"}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-text">
                {copiedMsg ?? previewSummary}
                {!copiedMsg && legs.length > 3
                  ? ` +${legs.length - 3} more`
                  : ""}
              </p>
              <p className="font-mono text-[10px] text-muted">
                {expanded ? "Hide slip legs" : "Tap to view or edit slip"}
              </p>
            </div>
            {expanded ? (
              <ChevronDown
                className="h-4 w-4 shrink-0 text-muted"
                aria-hidden="true"
              />
            ) : (
              <ChevronUp
                className="h-4 w-4 shrink-0 text-muted"
                aria-hidden="true"
              />
            )}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void copySlipToClipboard("Slip copied to clipboard")}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 border border-border bg-bg px-3 py-1.5 font-mono text-xs text-text transition-colors hover:border-text"
            >
              {copiedMsg ? (
                <Check className="h-3.5 w-3.5 text-[#22c55e]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Copy
            </button>

            <button
              type="button"
              onClick={() => openSportsbook("draftkings")}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 border border-[#53d337] bg-[#53d337] px-3.5 py-1.5 font-mono text-xs font-semibold text-bg transition-opacity hover:opacity-90"
            >
              DraftKings
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => openSportsbook("fanduel")}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 border border-[#1493ff] bg-[#1493ff] px-3.5 py-1.5 font-mono text-xs font-semibold text-white transition-opacity hover:opacity-90"
            >
              FanDuel
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
