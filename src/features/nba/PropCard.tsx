import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Flame,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";
import { useState } from "react";
import type { H2hLineupDiff } from "./h2hLineup";
import {
  buildDraftKingsSlipUrl,
  buildFanDuelSlipUrl,
  computeProjectedFairOdds,
  computeValueEdge,
  formatAmericanOdds,
} from "./sportsbookLinks";
import { getStatValue } from "./streakEngine";
import type { EvaluatedProp } from "./types";

export interface PropPaceInfo {
  teamPaceRank?: number;
  oppPaceRank?: number;
  gamePace?: number;
}

interface PropCardProps {
  prop: EvaluatedProp;
  isInSlip: boolean;
  h2hDiff?: H2hLineupDiff | null;
  paceInfo?: PropPaceInfo;
  onAdjustLine: (key: string, nextLine: number) => void;
  onResetLine: (key: string) => void;
  onToggleSlip: (prop: EvaluatedProp) => void;
  onInspect: (prop: EvaluatedProp) => void;
}

export function PropCard({
  prop,
  isInSlip,
  h2hDiff,
  paceInfo,
  onAdjustLine,
  onResetLine,
  onToggleSlip,
  onInspect,
}: PropCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [nudgesOpen, setNudgesOpen] = useState(false);
  const { player, stat, line, direction, recentValues } = prop;

  // Display chronologically left -> right (oldest -> newest)
  const ordered = [...recentValues].reverse();
  const finalOutcome =
    prop.todayOutcome && !prop.todayOutcome.didNotPlay
      ? prop.todayOutcome
      : null;
  const maxVal = Math.max(
    line * 1.15,
    ...ordered.map((g) => g.value),
    finalOutcome ? finalOutcome.value : 0,
    1,
  );
  const linePct = Math.min(95, Math.max(5, (line / maxVal) * 100));

  const initials = player.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const bookMatch = player.bookMatches?.[stat]?.[direction];
  const fdResult = buildFanDuelSlipUrl([
    { fanduel: bookMatch?.fanduel, line },
  ]);
  const dkUrl = buildDraftKingsSlipUrl([
    { draftkings: bookMatch?.draftkings, line },
  ]);
  const gameStarted = (player.gameState ?? "pre") !== "pre";

  const fdOdds =
    fdResult && bookMatch?.fanduel?.odds !== undefined
      ? bookMatch.fanduel.odds
      : undefined;
  const dkOdds =
    dkUrl && bookMatch?.draftkings?.odds !== undefined
      ? bookMatch.draftkings.odds
      : undefined;
  const liveBookOdds = dkOdds ?? fdOdds;
  const recentNumericValues = recentValues.map((g) => g.value);
  const projectedOdds = computeProjectedFairOdds(prop.l10Hits, prop.l10Total, {
    values: recentNumericValues,
    line,
    direction,
  });
  const valueEdge =
    liveBookOdds !== undefined
      ? computeValueEdge({
          hits: prop.l10Hits,
          total: prop.l10Total,
          values: recentNumericValues,
          line,
          direction,
          bookOdds: liveBookOdds,
          matchupGrade: prop.matchup?.grade,
        })
      : null;

  return (
    <article className="flex flex-col justify-between gap-4 border border-border bg-surface p-4 transition-colors duration-150 hover:border-border-strong">
      {/* Player header + matchup */}
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => onInspect(prop)}
          className="group flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
        >
          <div className="h-14 w-[72px] shrink-0 overflow-hidden border border-border-strong bg-bg">
            {!imgFailed && player.headshot ? (
              <img
                src={player.headshot}
                alt={player.name}
                loading="lazy"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-contain object-bottom"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center font-mono text-sm font-semibold text-muted">
                {initials}
              </div>
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-sm font-semibold text-text transition-colors group-hover:text-accent">
                {player.name}
              </h3>
              {player.position ? (
                <span className="shrink-0 font-mono text-[11px] text-muted">
                  {player.position}
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
              <span className="inline-flex items-center gap-1 font-mono text-text">
                {player.teamLogo ? (
                  <img
                    src={player.teamLogo}
                    alt={player.teamAbbr}
                    className="h-4 w-4 object-contain"
                  />
                ) : null}
                {player.teamAbbr}
              </span>
              <span>{player.isHome ? "vs" : "@"}</span>
              <span className="inline-flex items-center gap-1 font-mono text-text">
                {player.opponentLogo ? (
                  <img
                    src={player.opponentLogo}
                    alt={player.opponentAbbr}
                    className="h-4 w-4 object-contain"
                  />
                ) : null}
                {player.opponentAbbr}
              </span>
              <span className="font-mono text-[11px] text-muted">
                · {player.avgMin}m L5
              </span>
              {player.projMin !== undefined ? (
                <span
                  title={player.projMinNote ?? "Projected minutes for tonight"}
                  className={`font-mono text-[11px] font-semibold ${
                    player.projMin - player.avgMin >= 1.5
                      ? "text-[#22c55e]"
                      : player.projMin - player.avgMin <= -1.5
                        ? "text-[#f97316]"
                        : "text-text"
                  }`}
                >
                  · Proj {player.projMin}m
                </span>
              ) : null}
            </div>
          </div>
        </button>

        {/* Hot streak badge */}
        <div className="shrink-0 text-right">
          {prop.streak >= 3 ? (
            <span className="inline-flex items-center gap-1 border border-accent bg-accent px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-text">
              <Flame className="h-3 w-3" aria-hidden="true" />
              {prop.streak}G {direction === "over" ? "OVR" : "UND"}
            </span>
          ) : (
            <span className="font-mono text-xs text-muted">
              {prop.streak}G streak
            </span>
          )}
        </div>
      </div>

      {/* Expandable Matchup, Risk & Lineup Nudge Badges */}
      {(() => {
        const isBlowout =
          typeof player.spreadAbs === "number" && player.spreadAbs >= 11;
        const hasTeamRet = (player.teammatesReturning?.length ?? 0) > 0;
        const hasOppRet = (player.opponentReturning?.length ?? 0) > 0;
        const hasTeamAdd = (player.teammatesTradedIn?.length ?? 0) > 0;
        const hasOppAdd = (player.opponentTradedIn?.length ?? 0) > 0;
        const hasOut = (player.teammatesOut?.length ?? 0) > 0;
        const h2hLogs = player.h2hLogs ?? [];
        const h2hSummary =
          h2hLogs.length > 0
            ? (() => {
                const vals = h2hLogs.map((g) => getStatValue(g, stat));
                const hits = vals.filter((v) =>
                  direction === "over" ? v > line : v < line,
                ).length;
                const avg = Number(
                  (vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(1),
                );
                return {
                  hits,
                  total: h2hLogs.length,
                  latest: h2hLogs[0],
                  latestVal: vals[0],
                  avg,
                };
              })()
            : null;
        const stakesShort = player.gameStakes
          ? /cup/i.test(player.gameStakes)
            ? "NBA CUP"
            : /play-in/i.test(player.gameStakes)
              ? "PLAY-IN"
              : "PLAYOFFS"
          : null;
        const hasAnyBadge =
          Boolean(prop.matchup) ||
          Boolean(h2hSummary) ||
          Boolean(stakesShort) ||
          Boolean(player.recentTrade) ||
          hasTeamAdd ||
          hasOppAdd ||
          Boolean(player.isB2B) ||
          isBlowout ||
          player.returningDaysOff !== undefined ||
          Boolean(player.minutesRestriction) ||
          hasTeamRet ||
          hasOppRet ||
          hasOut ||
          Boolean(player.injuryStatus);

        if (!hasAnyBadge) return null;

        const avgPaceRank =
          paceInfo?.teamPaceRank !== undefined &&
          paceInfo?.oppPaceRank !== undefined
            ? (paceInfo.teamPaceRank + paceInfo.oppPaceRank) / 2
            : undefined;
        const paceTag =
          avgPaceRank !== undefined
            ? avgPaceRank <= 10
              ? "Fast Pace"
              : avgPaceRank >= 21
                ? "Slow Pace"
                : null
            : null;
        const hasMatchupOrH2h = Boolean(prop.matchup) || Boolean(h2hSummary);
        const hasContextAlerts =
          Boolean(stakesShort) ||
          Boolean(paceTag) ||
          Boolean(player.recentTrade) ||
          hasTeamAdd ||
          hasOppAdd ||
          Boolean(player.isB2B) ||
          isBlowout ||
          player.returningDaysOff !== undefined ||
          Boolean(player.minutesRestriction) ||
          hasTeamRet ||
          hasOppRet ||
          hasOut ||
          Boolean(player.injuryStatus);

        const hasMinutesSection =
          player.projMin !== undefined ||
          player.teamImpliedTotal !== undefined ||
          paceInfo?.gamePace !== undefined ||
          Boolean(player.gameStakes) ||
          Boolean(player.minutesRestriction) ||
          isBlowout ||
          Boolean(player.isB2B);

        const hasRosterSection =
          Boolean(player.recentTrade) ||
          hasTeamAdd ||
          hasOppAdd ||
          player.returningDaysOff !== undefined ||
          hasTeamRet ||
          hasOppRet ||
          hasOut ||
          Boolean(player.injuryNote);

        const fmtDelta = (n: number) => (n > 0 ? `+${n}` : String(n));

        return (
          <div className="border border-border bg-bg">
            {/* Clickable organized summary box */}
            <button
              type="button"
              onClick={() => setNudgesOpen((prev) => !prev)}
              aria-expanded={nudgesOpen}
              className="w-full cursor-pointer text-left transition-colors hover:bg-surface-hover"
            >
              {/* Tier 1: Matchup & Prior H2H */}
              {hasMatchupOrH2h ? (
                <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                  <div className="grid min-w-0 flex-1 grid-cols-1 gap-1.5 sm:grid-cols-2 sm:gap-2">
                    {prop.matchup ? (
                      <div className="min-w-0">
                        <span className="block font-mono text-[9px] uppercase tracking-wider text-muted">
                          Matchup
                        </span>
                        <span
                          className={`block truncate font-mono text-[11px] font-semibold ${
                            prop.matchup.grade === "smash" ||
                            prop.matchup.grade === "good"
                              ? "text-[#22c55e]"
                              : prop.matchup.grade === "tough"
                                ? "text-[#ef4444]"
                                : "text-text"
                          }`}
                        >
                          {prop.matchup.headline}
                        </span>
                      </div>
                    ) : null}

                    {h2hSummary ? (
                      <div className="min-w-0 sm:border-l sm:border-border sm:pl-2">
                        <span className="block font-mono text-[9px] uppercase tracking-wider text-muted">
                          Prior vs {player.opponentAbbr}
                        </span>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[11px]">
                          <span
                            className={`font-semibold ${
                              h2hSummary.hits / h2hSummary.total >= 0.5
                                ? "text-[#22c55e]"
                                : "text-[#ef4444]"
                            }`}
                          >
                            {h2hSummary.hits}/{h2hSummary.total} (
                            {h2hSummary.total === 1
                              ? h2hSummary.latestVal
                              : `${h2hSummary.avg} avg`}
                            )
                          </span>
                          {h2hDiff ? (
                            <span
                              className={`text-[10px] ${
                                h2hDiff.sameCore
                                  ? "text-[#22c55e]"
                                  : "text-[#eab308]"
                              }`}
                            >
                              · {h2hDiff.sameCore ? "Same lineup" : "Diff lineup"}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {nudgesOpen ? (
                    <ChevronUp
                      className="h-3.5 w-3.5 shrink-0 text-muted"
                      aria-hidden="true"
                    />
                  ) : (
                    <ChevronDown
                      className="h-3.5 w-3.5 shrink-0 text-muted"
                      aria-hidden="true"
                    />
                  )}
                </div>
              ) : null}

              {/* Tier 2: Compact Context & Alert Strip */}
              {hasContextAlerts ? (
                <div
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 ${
                    hasMatchupOrH2h ? "border-t border-border bg-surface" : ""
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {stakesShort ? (
                      <span className="inline-flex items-center border-l-2 border-[#eab308] bg-bg px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#eab308]">
                        {stakesShort}
                      </span>
                    ) : null}

                    {paceTag ? (
                      <span
                        className={`inline-flex items-center border-l-2 bg-bg px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          paceTag === "Fast Pace"
                            ? "border-[#22c55e] text-[#22c55e]"
                            : "border-[#eab308] text-[#eab308]"
                        }`}
                      >
                        {paceTag}
                      </span>
                    ) : null}

                    {player.minutesRestriction ? (
                      <span className="inline-flex items-center border-l-2 border-[#f97316] bg-bg px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#f97316]">
                        {player.minutesRestriction}
                      </span>
                    ) : null}

                    {isBlowout ? (
                      <span className="inline-flex items-center border-l-2 border-[#f97316] bg-bg px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#f97316]">
                        Blowout
                      </span>
                    ) : null}

                    {player.isB2B ? (
                      <span className="inline-flex items-center border-l-2 border-[#eab308] bg-bg px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#eab308]">
                        B2B
                      </span>
                    ) : null}

                    {player.recentTrade ? (
                      <span className="inline-flex items-center border-l-2 border-[#a855f7] bg-bg px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#a855f7]">
                        NEW TEAM ({player.recentTrade.prevTeamAbbr})
                      </span>
                    ) : null}

                    {hasTeamAdd ? (
                      <span className="inline-flex items-center border-l-2 border-[#a855f7] bg-bg px-1.5 py-0.5 font-mono text-[10px] text-[#a855f7]">
                        TEAM ADD
                      </span>
                    ) : null}

                    {hasOppAdd ? (
                      <span className="inline-flex items-center border-l-2 border-[#a855f7] bg-bg px-1.5 py-0.5 font-mono text-[10px] text-[#a855f7]">
                        OPP ADD
                      </span>
                    ) : null}

                    {player.returningDaysOff !== undefined ? (
                      <span className="inline-flex items-center border-l-2 border-[#06b6d4] bg-bg px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#06b6d4]">
                        RET {player.returningDaysOff}d
                      </span>
                    ) : null}

                    {hasTeamRet ? (
                      <span className="inline-flex items-center border-l-2 border-[#06b6d4] bg-bg px-1.5 py-0.5 font-mono text-[10px] text-[#06b6d4]">
                        TEAM RET
                      </span>
                    ) : null}

                    {hasOppRet ? (
                      <span className="inline-flex items-center border-l-2 border-[#eab308] bg-bg px-1.5 py-0.5 font-mono text-[10px] text-[#eab308]">
                        OPP RET
                      </span>
                    ) : null}

                    {hasOut ? (
                      <span className="inline-flex items-center border-l-2 border-border-strong bg-bg px-1.5 py-0.5 font-mono text-[10px] text-muted">
                        {player.teammatesOut!.length} OUT
                      </span>
                    ) : null}

                    {player.injuryStatus ? (
                      <span className="inline-flex items-center border-l-2 border-[#eab308] bg-bg px-1.5 py-0.5 font-mono text-[10px] text-[#eab308]">
                        {player.injuryStatus}
                      </span>
                    ) : null}
                  </div>

                  {!hasMatchupOrH2h ? (
                    nudgesOpen ? (
                      <ChevronUp
                        className="h-3.5 w-3.5 shrink-0 text-muted"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronDown
                        className="h-3.5 w-3.5 shrink-0 text-muted"
                        aria-hidden="true"
                      />
                    )
                  ) : null}
                </div>
              ) : null}
            </button>

            {/* Expanded Structured Breakdown */}
            {nudgesOpen ? (
              <div className="divide-y divide-border border-t border-border-strong bg-bg font-mono text-[11px]">
                {/* Section 1: Matchup & Prior H2H */}
                {hasMatchupOrH2h ? (
                  <div className="space-y-1.5 p-2.5">
                    <span className="block text-[9px] uppercase tracking-wider text-muted">
                      Matchup &amp; H2H
                    </span>

                    {prop.matchup ? (
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-muted">
                          <strong className="text-text">Defense:</strong>{" "}
                          {prop.matchup.dvpRank && prop.matchup.position
                            ? `${prop.matchup.opponentAbbr} #${prop.matchup.dvpRank} vs ${prop.matchup.position} (${prop.matchup.dvpAllowedPer36}/36m) · #${prop.matchup.overallRank} Tm (${prop.matchup.overallAllowed}/G)`
                            : `${prop.matchup.opponentAbbr} #${prop.matchup.overallRank} overall (${prop.matchup.overallAllowed}/G allowed)`}
                        </span>
                        <span
                          className={`shrink-0 font-semibold ${
                            prop.matchup.scoreDelta > 0
                              ? "text-[#22c55e]"
                              : prop.matchup.scoreDelta < 0
                                ? "text-[#ef4444]"
                                : "text-muted"
                          }`}
                        >
                          {prop.matchup.scoreDelta !== 0
                            ? `${fmtDelta(prop.matchup.scoreDelta)} score`
                            : "Neutral"}
                        </span>
                      </div>
                    ) : null}

                    {h2hSummary ? (
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-muted">
                            <strong className="text-text">
                              vs {player.opponentAbbr}:
                            </strong>{" "}
                            {h2hSummary.hits}/{h2hSummary.total}{" "}
                            {direction === "over" ? "OVR" : "UND"} · Last{" "}
                            {h2hSummary.latestVal} {stat} (
                            {h2hSummary.latest.min}m on{" "}
                            {h2hSummary.latest.date.slice(5)})
                          </span>
                          {h2hDiff ? (
                            <span
                              className={`shrink-0 font-semibold ${
                                h2hDiff.sameCore
                                  ? "text-[#22c55e]"
                                  : "text-[#eab308]"
                              }`}
                            >
                              {h2hDiff.sameCore ? "Same lineup" : "Diff lineup"}
                            </span>
                          ) : null}
                        </div>

                        {h2hDiff && !h2hDiff.sameCore ? (
                          <div className="space-y-0.5 border-l-2 border-border-strong pl-2 text-[10px] text-muted">
                            {h2hDiff.teamOutFromThen.length > 0 ? (
                              <p>
                                <span className="text-[#ef4444]">
                                  {player.teamAbbr} OUT since then:
                                </span>{" "}
                                {h2hDiff.teamOutFromThen.join(", ")}
                              </p>
                            ) : null}
                            {h2hDiff.teamNewTonight.length > 0 ? (
                              <p>
                                <span className="text-[#06b6d4]">
                                  {player.teamAbbr} NEW/BACK:
                                </span>{" "}
                                {h2hDiff.teamNewTonight.join(", ")}
                              </p>
                            ) : null}
                            {h2hDiff.oppOutFromThen.length > 0 ? (
                              <p>
                                <span className="text-[#ef4444]">
                                  {player.opponentAbbr} OUT since then:
                                </span>{" "}
                                {h2hDiff.oppOutFromThen.join(", ")}
                              </p>
                            ) : null}
                            {h2hDiff.oppNewTonight.length > 0 ? (
                              <p>
                                <span className="text-[#06b6d4]">
                                  {player.opponentAbbr} NEW/BACK:
                                </span>{" "}
                                {h2hDiff.oppNewTonight.join(", ")}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {/* Section 2: Minutes & Game Context */}
                {hasMinutesSection ? (
                  <div className="space-y-1.5 p-2.5">
                    <span className="block text-[9px] uppercase tracking-wider text-muted">
                      Minutes &amp; Game Context
                    </span>

                    {player.projMin !== undefined ? (
                      <div className="text-muted">
                        <strong className="text-text">Projected Min:</strong>{" "}
                        {player.projMin}m (vs {player.avgMin}m L5)
                        {player.projMinNote ? ` · ${player.projMinNote}` : ""}
                      </div>
                    ) : null}

                    {player.teamImpliedTotal !== undefined ? (
                      <div className="text-muted">
                        <strong className="text-text">Implied Score:</strong>{" "}
                        <span
                          className={
                            player.teamImpliedTotal >= 118
                              ? "font-semibold text-[#22c55e]"
                              : player.teamImpliedTotal <= 106
                                ? "font-semibold text-[#eab308]"
                                : "text-text"
                          }
                        >
                          {player.teamAbbr} {player.teamImpliedTotal}
                        </span>
                        {player.oppImpliedTotal !== undefined
                          ? ` · ${player.opponentAbbr} ${player.oppImpliedTotal}`
                          : ""}
                        {player.gameTotal !== undefined
                          ? ` (O/U ${player.gameTotal})`
                          : ""}
                      </div>
                    ) : null}

                    {paceInfo?.gamePace !== undefined ? (
                      <div className="text-muted">
                        <strong className="text-text">Tempo / Pace:</strong>{" "}
                        {paceInfo.gamePace} poss/g (
                        {player.teamAbbr} #{paceInfo.teamPaceRank ?? "—"} ·{" "}
                        {player.opponentAbbr} #{paceInfo.oppPaceRank ?? "—"})
                      </div>
                    ) : null}

                    {player.gameStakes ? (
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[#eab308]">
                          <strong>Stakes:</strong> {player.gameStakes} (more
                          starter min,{" "}
                          {direction === "over" ? "helps Over" : "hurts Under"})
                        </span>
                        {(player.projMin ?? player.avgMin) >= 28 ? (
                          <span className="shrink-0 font-semibold text-muted">
                            {direction === "over" ? "+1.5 score" : "-1 score"}
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    {player.minutesRestriction ? (
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[#f97316]">
                          <strong>Minutes cap:</strong>{" "}
                          {player.minutesRestriction}
                        </span>
                        <span className="shrink-0 font-semibold text-muted">
                          {direction === "over" ? "-5 score" : "+3 score"}
                        </span>
                      </div>
                    ) : null}

                    {isBlowout ? (
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[#f97316]">
                          <strong>Blowout risk:</strong> {player.spreadAbs}-pt
                          spread (4Q bench risk)
                        </span>
                        <span className="shrink-0 font-semibold text-muted">
                          {direction === "over" ? "-4 score" : "+2.5 score"}
                        </span>
                      </div>
                    ) : null}

                    {player.isB2B ? (
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[#eab308]">
                          <strong>Back-to-Back:</strong> 0 days rest (played
                          yesterday)
                        </span>
                        <span className="shrink-0 font-semibold text-muted">
                          {direction === "over" ? "-1 score" : "+0.5 score"}
                        </span>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {/* Section 3: Roster, Trades & Injuries */}
                {hasRosterSection ? (
                  <div className="space-y-1.5 p-2.5">
                    <span className="block text-[9px] uppercase tracking-wider text-muted">
                      Roster &amp; Injuries
                    </span>

                    {player.recentTrade ? (
                      <div className="text-[#a855f7]">
                        <strong>Recent Trade:</strong> Joined {player.teamAbbr}{" "}
                        from {player.recentTrade.prevTeamAbbr} (
                        {player.recentTrade.gamesWithNewTeam === 0
                          ? "team debut"
                          : `${player.recentTrade.gamesWithNewTeam}G with team`}
                        )
                        {player.projMin !== undefined
                          ? ` · Proj ${player.projMin}m`
                          : ""}
                      </div>
                    ) : null}

                    {hasTeamAdd ? (
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[#a855f7]">
                          <strong>Teammate added:</strong>{" "}
                          {player.teammatesTradedIn!
                            .map(
                              (t) =>
                                `${t.name} (from ${t.prevTeamAbbr}, Proj ${t.projMin}m)`,
                            )
                            .join(", ")}
                        </span>
                        {player.teammatesTradedIn!.some(
                          (t) => t.projMin >= 24 && t.gamesWithNewTeam <= 3,
                        ) ? (
                          <span className="shrink-0 font-semibold text-muted">
                            {direction === "over" ? "-2 score" : "+1.5 score"}
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    {hasOppAdd ? (
                      <div className="text-[#a855f7]">
                        <strong>Opponent added:</strong>{" "}
                        {player.opponentTradedIn!
                          .map(
                            (t) =>
                              `${t.name} (from ${t.prevTeamAbbr}, Proj ${t.projMin}m)`,
                          )
                          .join(", ")}
                      </div>
                    ) : null}

                    {player.returningDaysOff !== undefined ? (
                      <div className="text-[#06b6d4]">
                        <strong>Returning:</strong> First game back after{" "}
                        {player.returningDaysOff} days off
                      </div>
                    ) : null}

                    {hasTeamRet ? (
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[#06b6d4]">
                          <strong>Teammate returning:</strong>{" "}
                          {player.teammatesReturning!
                            .map((r) => `${r.name} (${r.daysOff}d)`)
                            .join(", ")}
                        </span>
                        <span className="shrink-0 font-semibold text-muted">
                          {direction === "over" ? "-3 score" : "+2 score"}
                        </span>
                      </div>
                    ) : null}

                    {hasOppRet ? (
                      <div className="text-[#eab308]">
                        <strong>Opponent returning:</strong>{" "}
                        {player.opponentReturning!
                          .map((r) => `${r.name} (${r.daysOff}d)`)
                          .join(", ")}
                      </div>
                    ) : null}

                    {hasOut ? (
                      <div className="text-muted">
                        <strong className="text-text">Teammates OUT:</strong>{" "}
                        {player.teammatesOut!.join(", ")}
                      </div>
                    ) : null}

                    {player.injuryNote ? (
                      <div className="border-t border-border pt-1.5 font-sans text-[11px] leading-snug text-muted">
                        <strong className="font-mono text-[#eab308]">
                          Note:
                        </strong>{" "}
                        {player.injuryNote}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })()}

      {/* Prop line + inline adjuster */}
      <div className="flex flex-wrap items-center justify-between gap-2 border border-border bg-bg px-3 py-2">
        <div className="flex items-baseline gap-2">
          <span
            className={`font-mono text-xs font-semibold ${
              direction === "over" ? "text-[#22c55e]" : "text-[#06b6d4]"
            }`}
          >
            {direction === "over" ? "OVER" : "UNDER"}
          </span>
          <span className="font-mono text-lg font-semibold tabular-nums text-text">
            {line.toFixed(1)}
          </span>
          <span className="font-mono text-xs font-semibold text-accent">
            {stat}
          </span>
          {liveBookOdds !== undefined ? (
            <>
              <span
                className="font-mono text-xs font-semibold tabular-nums text-text"
                title="Live sportsbook American odds"
              >
                {formatAmericanOdds(liveBookOdds)}
              </span>
              {valueEdge && valueEdge.edgePct >= 3 ? (
                <span
                  title={`Model: ${Math.round(valueEdge.modelProb * 100)}% vs Book implied: ${Math.round(valueEdge.impliedProb * 100)}%`}
                  className="border border-[#22c55e] bg-bg px-1 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[#22c55e]"
                >
                  +{valueEdge.edgePct}% Edge
                </span>
              ) : null}
            </>
          ) : projectedOdds !== null ? (
            <span
              className="font-mono text-[11px] tabular-nums text-muted"
              title="Projected fair odds from L10 hit rate"
            >
              Proj {formatAmericanOdds(projectedOdds)}
            </span>
          ) : null}
          <span className="font-mono text-[10px] text-muted">
            {prop.isCustomLine
              ? "Custom"
              : prop.isLiveBookLine
                ? "Book"
                : "Avg"}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={`Decrease ${player.name} ${stat} line`}
            onClick={() =>
              onAdjustLine(prop.key, Math.max(0.5, Number((line - 0.5).toFixed(1))))
            }
            className="flex h-8 w-8 cursor-pointer items-center justify-center border border-border bg-surface text-text hover:border-border-strong"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`Increase ${player.name} ${stat} line`}
            onClick={() =>
              onAdjustLine(prop.key, Number((line + 0.5).toFixed(1)))
            }
            className="flex h-8 w-8 cursor-pointer items-center justify-center border border-border bg-surface text-text hover:border-border-strong"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          {prop.isCustomLine ? (
            <button
              type="button"
              aria-label="Reset line"
              title="Reset to default line"
              onClick={() => onResetLine(prop.key)}
              className="flex h-8 w-8 cursor-pointer items-center justify-center border border-border bg-surface text-muted hover:text-text"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Final post-game result grade (when slate game is Final) */}
      {prop.todayOutcome ? (
        <div
          className={`flex items-center justify-between border px-3 py-1.5 font-mono text-xs font-semibold ${
            prop.todayOutcome.status === "hit"
              ? "border-[#22c55e] bg-bg text-[#22c55e]"
              : prop.todayOutcome.status === "miss"
                ? "border-[#ef4444] bg-bg text-[#ef4444]"
                : "border-border bg-bg text-muted"
          }`}
        >
          <span>
            {prop.todayOutcome.didNotPlay
              ? "FINAL: DNP"
              : `FINAL: ${prop.todayOutcome.value} ${stat}`}
          </span>
          <span
            className={`px-1.5 py-0.5 text-[10px] ${
              prop.todayOutcome.status === "hit"
                ? "bg-[#22c55e] text-bg"
                : prop.todayOutcome.status === "miss"
                  ? "bg-[#ef4444] text-white"
                  : "bg-surface text-muted"
            }`}
          >
            {prop.todayOutcome.status === "hit"
              ? "HIT"
              : prop.todayOutcome.status === "miss"
                ? "MISS"
                : "DNP"}
          </span>
        </div>
      ) : null}

      {/* Hit rate summary */}
      <div className="grid grid-cols-3 gap-2 font-mono text-xs">
        <div className="border border-border bg-bg px-2.5 py-1.5">
          <span className="block text-[10px] text-muted">L5 Hit</span>
          <span
            className={`font-semibold tabular-nums ${
              prop.l5Rate >= 0.8 ? "text-[#22c55e]" : "text-text"
            }`}
          >
            {prop.l5Hits}/{prop.l5Total} ({Math.round(prop.l5Rate * 100)}%)
          </span>
        </div>
        <div className="border border-border bg-bg px-2.5 py-1.5">
          <span className="block text-[10px] text-muted">L10 Hit</span>
          <span
            className={`font-semibold tabular-nums ${
              prop.l10Rate >= 0.7 ? "text-[#22c55e]" : "text-text"
            }`}
          >
            {prop.l10Hits}/{prop.l10Total} ({Math.round(prop.l10Rate * 100)}%)
          </span>
        </div>
        <div className="border border-border bg-bg px-2.5 py-1.5">
          <span className="block text-[10px] text-muted">L5 Avg / Diff</span>
          <span className="font-semibold tabular-nums text-text">
            {prop.l5Avg}{" "}
            <span
              className={
                prop.avgMarginL5 >= 0 ? "text-[#22c55e]" : "text-[#ef4444]"
              }
            >
              ({prop.avgMarginL5 >= 0 ? `+${prop.avgMarginL5}` : prop.avgMarginL5})
            </span>
          </span>
        </div>
      </div>

      {/* Last 10 visual bar chart */}
      <button
        type="button"
        onClick={() => onInspect(prop)}
        className="w-full cursor-pointer border border-border bg-bg p-3 text-left transition-colors hover:border-border-strong"
      >
        <div className="relative h-24 w-full">
          {/* Dashed prop line threshold */}
          <div
            style={{ bottom: `${linePct}%` }}
            className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-muted"
          />

          <div className="flex h-full items-end gap-1.5">
            {ordered.map((g) => {
              const heightPct = Math.max(8, Math.min(100, (g.value / maxVal) * 100));
              return (
                <div
                  key={g.gameId}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                >
                  <span className="font-mono text-[10px] tabular-nums text-text">
                    {g.value}
                  </span>
                  <div
                    style={{ height: `${heightPct}%` }}
                    className={`w-full transition-all duration-150 ${
                      g.hit ? "bg-[#22c55e]" : "bg-[#ef4444]"
                    }`}
                  />
                </div>
              );
            })}

            {finalOutcome ? (
              <div className="flex h-full flex-1 flex-col items-center justify-end gap-1 border-l border-border-strong pl-1.5">
                <span
                  className={`font-mono text-[10px] font-bold tabular-nums ${
                    finalOutcome.status === "hit"
                      ? "text-[#06b6d4]"
                      : "text-[#f97316]"
                  }`}
                >
                  {finalOutcome.value}
                </span>
                <div
                  style={{
                    height: `${Math.max(8, Math.min(100, (finalOutcome.value / maxVal) * 100))}%`,
                  }}
                  className={`w-full transition-all duration-150 ${
                    finalOutcome.status === "hit"
                      ? "bg-[#06b6d4]"
                      : "bg-[#f97316]"
                  }`}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-1.5 flex gap-1.5">
          {ordered.map((g) => (
            <span
              key={`${g.gameId}-opp`}
              className="flex-1 truncate text-center font-mono text-[9px] text-muted"
            >
              {g.opponent}
            </span>
          ))}
          {finalOutcome ? (
            <span
              className={`flex-1 truncate border-l border-border-strong pl-1.5 text-center font-mono text-[9px] font-bold ${
                finalOutcome.status === "hit"
                  ? "text-[#06b6d4]"
                  : "text-[#f97316]"
              }`}
              title={`Final vs ${player.opponentAbbr}`}
            >
              {player.opponentAbbr}
            </span>
          ) : null}
        </div>
      </button>

      {/* Slip + Sportsbook deep-link actions */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => onToggleSlip(prop)}
          className={`flex min-h-[38px] w-full cursor-pointer items-center justify-center gap-1.5 border px-3 py-2 font-mono text-xs font-semibold transition-colors ${
            isInSlip
              ? "border-accent bg-accent text-accent-text"
              : "border-border bg-bg text-text hover:border-text"
          }`}
        >
          {isInSlip ? (
            <>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              In Slip ({direction === "over" ? "O" : "U"}
              {line.toFixed(1)} {stat})
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add to Slip
            </>
          )}
        </button>

        {fdResult || dkUrl ? (
          <div className="space-y-1">
            <div
              className={`grid gap-2 ${
                fdResult && dkUrl ? "grid-cols-2" : "grid-cols-1"
              }`}
            >
              {fdResult ? (
                gameStarted ? (
                  <span
                    aria-disabled="true"
                    title="Game has already started"
                    className="flex min-h-[34px] cursor-not-allowed items-center justify-center gap-1 border border-border bg-bg px-2.5 py-1.5 font-mono text-[11px] font-semibold text-muted"
                  >
                    Open in FanDuel
                  </span>
                ) : (
                  <a
                    href={fdResult.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[34px] items-center justify-center gap-1 border border-[#1493ff] bg-[#1493ff] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    Open in FanDuel
                    {fdOdds !== undefined
                      ? ` (${formatAmericanOdds(fdOdds)})`
                      : ""}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )
              ) : null}

              {dkUrl ? (
                gameStarted ? (
                  <span
                    aria-disabled="true"
                    title="Game has already started"
                    className="flex min-h-[34px] cursor-not-allowed items-center justify-center gap-1 border border-border bg-bg px-2.5 py-1.5 font-mono text-[11px] font-semibold text-muted"
                  >
                    Open in DraftKings
                  </span>
                ) : (
                  <a
                    href={dkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[34px] items-center justify-center gap-1 border border-[#53d337] bg-[#53d337] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-bg transition-opacity hover:opacity-90"
                  >
                    Open in DraftKings
                    {dkOdds !== undefined
                      ? ` (${formatAmericanOdds(dkOdds)})`
                      : ""}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )
              ) : null}
            </div>

            {fdResult?.hasStateOnlyLeg && !gameStarted ? (
              <p className="font-mono text-[10px] text-muted">
                FanDuel link uses a state-specific ID (works only in that state)
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
