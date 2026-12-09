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
import { analyzeSlipCorrelations } from "./slipCorrelation";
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
  const correlations = analyzeSlipCorrelations(legs);
  const conflictCount = correlations.filter((c) => c.kind === "conflict").length;
  const positiveCount = correlations.filter((c) => c.kind === "positive").length;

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

                {/* SGP Correlation & Conflict Insights */}
                {correlations.length > 0 ? (
                  <div className="space-y-1.5 border border-border bg-surface p-2.5 font-mono text-[11px]">
                    {correlations.map((c) => (
                      <div
                        key={c.id}
                        className={`flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-l-2 pl-2 ${
                          c.kind === "conflict"
                            ? "border-[#f97316]"
                            : "border-[#22c55e]"
                        }`}
                      >
                        <span
                          className={`text-[10px] font-semibold ${
                            c.kind === "conflict"
                              ? "text-[#f97316]"
                              : "text-[#22c55e]"
                          }`}
                        >
                          {c.kind === "conflict" ? "CONFLICT" : "CORR +"}
                        </span>
                        <span className="font-semibold text-text">
                          {c.title}
                        </span>
                        <span className="text-[10px] text-muted">
                          — {c.detail}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}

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

                {/* Mobile quick actions inside expanded drawer */}
                <div className="grid grid-cols-2 gap-2 pt-1 sm:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      onTrackSlip(projectedSlipOdds);
                      setCopiedMsg("Saved to Tracked");
                      window.setTimeout(() => setCopiedMsg(null), 2200);
                    }}
                    className="flex h-9 cursor-pointer items-center justify-center gap-1.5 border border-accent bg-surface font-mono text-xs font-semibold text-accent"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    Track Slip
                  </button>
                  <button
                    type="button"
                    onClick={() => void copySlipToClipboard()}
                    className="flex h-9 cursor-pointer items-center justify-center gap-1.5 border border-border bg-surface font-mono text-xs text-text"
                  >
                    {copiedMsg ? (
                      <Check
                        className="h-3.5 w-3.5 text-[#22c55e]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Copy Slip
                  </button>
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* Bottom docked bar (always 1 clean row on mobile) */}
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:gap-3 sm:px-6 sm:py-3">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left sm:gap-3"
          >
            <span className="inline-flex shrink-0 items-center gap-1 bg-accent px-2 py-1 font-mono text-xs font-semibold text-accent-text sm:px-2.5">
              {legs.length}
              <span className="hidden sm:inline">
                {legs.length === 1 ? "Leg" : "Legs"}
              </span>
              {projectedSlipOdds !== null
                ? ` · ${isBookParlayOdds ? "" : "~"}${formatAmericanOdds(projectedSlipOdds)}`
                : ""}
            </span>

            {conflictCount > 0 ? (
              <span
                title="Conflicting legs in slip — tap to inspect"
                className="shrink-0 border border-[#f97316] bg-bg px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#f97316]"
              >
                {conflictCount} Clash
              </span>
            ) : positiveCount > 0 ? (
              <span
                title="Positively correlated SGP legs — tap to inspect"
                className="shrink-0 border border-[#22c55e] bg-bg px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#22c55e]"
              >
                +{positiveCount} Corr
              </span>
            ) : null}

            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-text">
                {copiedMsg ?? previewSummary}
                {!copiedMsg && legs.length > 3
                  ? ` +${legs.length - 3}`
                  : ""}
              </p>
              <p className="hidden font-mono text-[10px] text-muted sm:block">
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

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Compact icon-only Track on mobile, full button on desktop */}
            <button
              type="button"
              aria-label="Track slip"
              title="Track slip"
              onClick={() => {
                onTrackSlip(projectedSlipOdds);
                setCopiedMsg("Saved to Tracked");
                window.setTimeout(() => setCopiedMsg(null), 2200);
              }}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center border border-accent bg-bg font-mono text-xs font-semibold text-accent transition-colors hover:bg-accent hover:text-accent-text sm:w-auto sm:gap-1.5 sm:px-3"
            >
              <BookmarkPlus className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Track</span>
            </button>

            <button
              type="button"
              onClick={() => void copySlipToClipboard()}
              className="hidden h-9 cursor-pointer items-center gap-1.5 border border-border bg-bg px-3 font-mono text-xs text-text transition-colors hover:border-text sm:inline-flex"
            >
              {copiedMsg ? (
                <Check className="h-3.5 w-3.5 text-[#22c55e]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Copy
            </button>

            {/* Real <a href> links for DraftKings & FanDuel (compact DK/FD on mobile, full on desktop) */}
            {dkUrl ? (
              anyGameStarted ? (
                <span
                  aria-disabled="true"
                  title="A game in your slip has already started"
                  className="inline-flex h-9 cursor-not-allowed items-center gap-1 border border-border bg-bg px-2.5 font-mono text-xs font-semibold text-muted sm:px-3.5"
                >
                  <span className="sm:hidden">DK</span>
                  <span className="hidden sm:inline">Open in DraftKings</span>
                </span>
              ) : (
                <a
                  href={dkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1 border border-[#53d337] bg-[#53d337] px-2.5 font-mono text-xs font-semibold text-bg transition-opacity hover:opacity-90 sm:gap-1.5 sm:px-3.5"
                >
                  <span className="sm:hidden">DK</span>
                  <span className="hidden sm:inline">Open in DraftKings</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )
            ) : null}

            {fdResult ? (
              anyGameStarted ? (
                <span
                  aria-disabled="true"
                  title="A game in your slip has already started"
                  className="inline-flex h-9 cursor-not-allowed items-center gap-1 border border-border bg-bg px-2.5 font-mono text-xs font-semibold text-muted sm:px-3.5"
                >
                  <span className="sm:hidden">FD</span>
                  <span className="hidden sm:inline">Open in FanDuel</span>
                </span>
              ) : (
                <a
                  href={fdResult.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1 border border-[#1493ff] bg-[#1493ff] px-2.5 font-mono text-xs font-semibold text-white transition-opacity hover:opacity-90 sm:gap-1.5 sm:px-3.5"
                >
                  <span className="sm:hidden">FD</span>
                  <span className="hidden sm:inline">Open in FanDuel</span>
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
