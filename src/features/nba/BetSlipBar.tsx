import {
  BookmarkPlus,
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
import {
  buildDraftKingsSlipUrl,
  buildFanDuelSlipUrl,
  computeParlayOdds,
  computeProjectedFairOdds,
  formatAmericanOdds,
} from "./sportsbookLinks";
import type { SlipLeg } from "./types";

interface BetSlipBarProps {
  legs: SlipLeg[];
  onRemoveLeg: (id: string) => void;
  onClearSlip: () => void;
  onTrackSlip: (projectedOdds: number | null) => void;
}

function formatSlipText(legs: SlipLeg[]): string {
  const header =
    legs.length === 1 ? "NBA Prop Pick" : `NBA ${legs.length}-Leg Parlay`;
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
  onTrackSlip,
}: BetSlipBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  if (legs.length === 0) return null;

  const anyGameStarted = legs.some((l) => l.gameState !== "pre");

  // Only build a book's deep link when EVERY leg in the slip is matched (never half-matched)
  const fdResult = buildFanDuelSlipUrl(
    legs.map((l) => ({ fanduel: l.bookMatches?.fanduel, line: l.line })),
  );
  const dkUrl = buildDraftKingsSlipUrl(
    legs.map((l) => ({ draftkings: l.bookMatches?.draftkings, line: l.line })),
  );

  // Projected combined slip odds (from real FD/DK leg odds when available, else L10 fair projection)
  const fdLegOdds = legs
    .map((l) =>
      l.bookMatches?.fanduel &&
      Math.abs(l.bookMatches.fanduel.line - l.line) <= 0.001
        ? l.bookMatches.fanduel.odds
        : undefined,
    )
    .filter((o): o is number => typeof o === "number");
  const dkLegOdds = legs
    .map((l) =>
      l.bookMatches?.draftkings &&
      Math.abs(l.bookMatches.draftkings.line - l.line) <= 0.001
        ? l.bookMatches.draftkings.odds
        : undefined,
    )
    .filter((o): o is number => typeof o === "number");

  const fdParlayOdds =
    fdLegOdds.length === legs.length ? computeParlayOdds(fdLegOdds) : null;
  const dkParlayOdds =
    dkLegOdds.length === legs.length ? computeParlayOdds(dkLegOdds) : null;

  const fallbackLegOdds = legs
    .map((l) => {
      const bookOdd =
        (l.bookMatches?.draftkings &&
        Math.abs(l.bookMatches.draftkings.line - l.line) <= 0.001
          ? l.bookMatches.draftkings.odds
          : undefined) ??
        (l.bookMatches?.fanduel &&
        Math.abs(l.bookMatches.fanduel.line - l.line) <= 0.001
          ? l.bookMatches.fanduel.odds
          : undefined);
      return bookOdd ?? computeProjectedFairOdds(l.l5Hits, l.l5Total) ?? -110;
    });
  const projectedSlipOdds =
    dkParlayOdds ?? fdParlayOdds ?? computeParlayOdds(fallbackLegOdds);
  const isBookParlayOdds = dkParlayOdds !== null || fdParlayOdds !== null;

  async function copySlipToClipboard() {
    try {
      await navigator.clipboard.writeText(formatSlipText(legs));
      setCopiedMsg("Slip copied to clipboard");
      window.setTimeout(() => setCopiedMsg(null), 2200);
    } catch {
      // Ignore clipboard failures
    }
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
                    {anyGameStarted ? " · A game in this slip has started" : ""}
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
                  {legs.map((leg) => {
                    const hasFd =
                      leg.bookMatches?.fanduel &&
                      Math.abs(leg.bookMatches.fanduel.line - leg.line) <= 0.001;
                    const hasDk =
                      leg.bookMatches?.draftkings &&
                      Math.abs(leg.bookMatches.draftkings.line - leg.line) <= 0.001;

                    return (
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
                              {hasFd ? " · FD" : ""}
                              {hasDk ? " · DK" : ""}
                              {leg.gameState !== "pre" ? " · Started" : ""}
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
                    );
                  })}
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
              {projectedSlipOdds !== null
                ? ` · ${isBookParlayOdds ? "" : "~"}${formatAmericanOdds(projectedSlipOdds)}`
                : ""}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-text">
                {copiedMsg ?? previewSummary}
                {!copiedMsg && legs.length > 3
                  ? ` +${legs.length - 3} more`
                  : ""}
              </p>
              <p className="font-mono text-[10px] text-muted">
                {anyGameStarted
                  ? "Game started — sportsbook links locked"
                  : fdResult?.hasStateOnlyLeg
                    ? "FanDuel link uses a state-specific ID (works only in that state)"
                    : expanded
                      ? "Hide slip legs"
                      : "Tap to view or edit slip"}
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
              onClick={() => {
                onTrackSlip(projectedSlipOdds);
                setCopiedMsg("Slip saved to Tracked");
                window.setTimeout(() => setCopiedMsg(null), 2200);
              }}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 border border-accent bg-bg px-3 py-1.5 font-mono text-xs font-semibold text-accent transition-colors hover:bg-accent hover:text-accent-text"
            >
              <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Track
            </button>

            <button
              type="button"
              onClick={() => void copySlipToClipboard()}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 border border-border bg-bg px-3 py-1.5 font-mono text-xs text-text transition-colors hover:border-text"
            >
              {copiedMsg ? (
                <Check className="h-3.5 w-3.5 text-[#22c55e]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Copy
            </button>

            {/* Real <a href> links for DraftKings & FanDuel (no window.open after await; iOS Safari friendly) */}
            {dkUrl ? (
              anyGameStarted ? (
                <span
                  aria-disabled="true"
                  title="A game in your slip has already started"
                  className="inline-flex min-h-[38px] cursor-not-allowed items-center gap-1.5 border border-border bg-bg px-3.5 py-1.5 font-mono text-xs font-semibold text-muted"
                >
                  Open in DraftKings
                </span>
              ) : (
                <a
                  href={dkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#53d337] bg-[#53d337] px-3.5 py-1.5 font-mono text-xs font-semibold text-bg transition-opacity hover:opacity-90"
                >
                  Open in DraftKings
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )
            ) : null}

            {fdResult ? (
              anyGameStarted ? (
                <span
                  aria-disabled="true"
                  title="A game in your slip has already started"
                  className="inline-flex min-h-[38px] cursor-not-allowed items-center gap-1.5 border border-border bg-bg px-3.5 py-1.5 font-mono text-xs font-semibold text-muted"
                >
                  Open in FanDuel
                </span>
              ) : (
                <a
                  href={fdResult.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#1493ff] bg-[#1493ff] px-3.5 py-1.5 font-mono text-xs font-semibold text-white transition-opacity hover:opacity-90"
                >
                  Open in FanDuel
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
