import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { motion } from "motion/react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { getStatValue } from "./streakEngine";
import type {
  EvaluatedProp,
  H2hRotationPlayer,
  NbaH2hResponse,
  NbaPlayerSlateData,
} from "./types";

interface PlayerLogModalProps {
  prop: EvaluatedProp;
  slatePlayers?: NbaPlayerSlateData[];
  onClose: () => void;
}

type LogSplit = "all" | "venue" | "h2h";

interface H2hLineupDiff {
  sameCore: boolean;
  teamOutFromThen: string[];
  teamNewTonight: string[];
  oppOutFromThen: string[];
  oppNewTonight: string[];
}

async function fetchH2hLineups(gameIds: string[]): Promise<NbaH2hResponse> {
  const res = await fetch(
    `/api/nba/h2h?gameIds=${encodeURIComponent(gameIds.join(","))}`,
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} loading H2H lineups`);
  }
  return (await res.json()) as NbaH2hResponse;
}

function lastName(full: string): string {
  const parts = full.trim().split(/\s+/);
  return parts.length >= 2 ? parts[parts.length - 1] : full;
}

function compareTeamLineup(
  priorRotation: H2hRotationPlayer[] | undefined,
  tonightActive: NbaPlayerSlateData[],
): { outFromThen: string[]; newTonight: string[] } {
  if (!priorRotation || priorRotation.length === 0) {
    return { outFromThen: [], newTonight: [] };
  }
  const tonightIds = new Set(tonightActive.map((p) => p.id));
  const priorIds = new Set(priorRotation.map((p) => p.id));

  // Core players (18+ min) from that prior H2H game who are NOT active tonight
  const outFromThen = priorRotation
    .filter((p) => p.min >= 18 && !tonightIds.has(p.id))
    .slice(0, 4)
    .map((p) => `${lastName(p.name)} (${p.min}m)`);

  // Core players active tonight (18+ proj/avg min) who didn't play 15+ min in that prior H2H game
  const newTonight = tonightActive
    .filter((p) => (p.projMin ?? p.avgMin) >= 18 && !priorIds.has(p.id))
    .sort((a, b) => (b.projMin ?? b.avgMin) - (a.projMin ?? a.avgMin))
    .slice(0, 4)
    .map((p) => lastName(p.name));

  return { outFromThen, newTonight };
}

export function PlayerLogModal({
  prop,
  slatePlayers = [],
  onClose,
}: PlayerLogModalProps) {
  const { player, stat, line, direction } = prop;
  const [split, setSplit] = useState<LogSplit>("all");

  const h2hGameIds = useMemo(
    () => (player.h2hLogs ?? []).map((g) => g.gameId).filter(Boolean),
    [player.h2hLogs],
  );

  const { data: h2hData, isLoading: h2hLoading } = useQuery({
    queryKey: ["nba", "h2h", h2hGameIds.join(",")],
    queryFn: () => fetchH2hLineups(h2hGameIds),
    enabled: split === "h2h" && h2hGameIds.length > 0,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });

  const h2hDiffByGameId = useMemo(() => {
    const map = new Map<string, H2hLineupDiff>();
    if (!h2hData?.games || slatePlayers.length === 0) return map;

    const teamKey = player.teamAbbr.toUpperCase();
    const oppKey = player.opponentAbbr.toUpperCase();
    const tonightTeam = slatePlayers.filter(
      (p) => p.teamAbbr.toUpperCase() === teamKey,
    );
    const tonightOpp = slatePlayers.filter(
      (p) => p.teamAbbr.toUpperCase() === oppKey,
    );

    for (const gameId of h2hGameIds) {
      const gameRotations = h2hData.games[gameId];
      if (!gameRotations) continue;
      const teamCmp = compareTeamLineup(gameRotations[teamKey], tonightTeam);
      const oppCmp = compareTeamLineup(gameRotations[oppKey], tonightOpp);
      if (
        !gameRotations[teamKey]?.length &&
        !gameRotations[oppKey]?.length
      ) {
        continue;
      }
      const sameCore =
        teamCmp.outFromThen.length === 0 &&
        teamCmp.newTonight.length === 0 &&
        oppCmp.outFromThen.length === 0 &&
        oppCmp.newTonight.length === 0;
      map.set(gameId, {
        sameCore,
        teamOutFromThen: teamCmp.outFromThen,
        teamNewTonight: teamCmp.newTonight,
        oppOutFromThen: oppCmp.outFromThen,
        oppNewTonight: oppCmp.newTonight,
      });
    }
    return map;
  }, [h2hData, h2hGameIds, player.opponentAbbr, player.teamAbbr, slatePlayers]);

  const visibleLogs = useMemo(() => {
    if (split === "venue") {
      return player.logs.filter((g) => g.isHome === player.isHome);
    }
    if (split === "h2h") {
      return player.h2hLogs ?? [];
    }
    return player.logs;
  }, [player.h2hLogs, player.isHome, player.logs, split]);

  const splitSummary = useMemo(() => {
    if (visibleLogs.length === 0) return null;
    const vals = visibleLogs.map((g) => getStatValue(g, stat));
    const hits = vals.filter((v) =>
      direction === "over" ? v > line : v < line,
    ).length;
    const avg = Number(
      (vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(1),
    );
    return {
      hits,
      total: visibleLogs.length,
      pct: Math.round((hits / visibleLogs.length) * 100),
      avg,
    };
  }, [direction, line, stat, visibleLogs]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-bg p-3 sm:p-6"
    >
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 4 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-3xl flex-col space-y-5 border border-border-strong bg-surface p-4 sm:p-6"
      >
        {/* Header with headshot + team logos */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-16 w-20 shrink-0 overflow-hidden border border-border-strong bg-bg">
              <img
                src={player.headshot}
                alt={player.name}
                className="h-full w-full object-contain object-bottom"
              />
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold text-text">
                  {player.name}
                </h2>
                {player.jersey ? (
                  <span className="font-mono text-xs text-muted">
                    #{player.jersey}
                  </span>
                ) : null}
                {player.position ? (
                  <span className="font-mono text-xs text-muted">
                    {player.position}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="inline-flex items-center gap-1 font-mono text-text">
                  <img
                    src={player.teamLogo}
                    alt={player.teamAbbr}
                    className="h-4 w-4 object-contain"
                  />
                  {player.teamAbbr}
                </span>
                <span>{player.isHome ? "vs" : "@"}</span>
                <span className="inline-flex items-center gap-1 font-mono text-text">
                  <img
                    src={player.opponentLogo}
                    alt={player.opponentAbbr}
                    className="h-4 w-4 object-contain"
                  />
                  {player.opponentAbbr}
                </span>
                <span>·</span>
                <span className="font-mono text-accent">
                  {direction.toUpperCase()} {line.toFixed(1)} {stat}
                </span>
                {player.projMin !== undefined ? (
                  <>
                    <span>·</span>
                    <span className="font-mono text-text">
                      Proj {player.projMin}m
                    </span>
                  </>
                ) : null}
              </div>
              {player.gameStakes || player.recentTrade ? (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 font-mono text-[10px]">
                  {player.gameStakes ? (
                    <span className="border border-[#eab308] bg-bg px-1.5 py-0.5 font-semibold text-[#eab308]">
                      {player.gameStakes}
                    </span>
                  ) : null}
                  {player.recentTrade ? (
                    <span className="border border-[#a855f7] bg-bg px-1.5 py-0.5 font-semibold text-[#a855f7]">
                      Traded from {player.recentTrade.prevTeamAbbr} (
                      {player.recentTrade.gamesWithNewTeam === 0
                        ? "debut"
                        : `${player.recentTrade.gamesWithNewTeam}G w/ ${player.teamAbbr}`}
                      )
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            aria-label="Close player log"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center border border-border bg-bg text-muted hover:text-text"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Opponent Matchup & DvP Breakdown */}
        {prop.matchup ? (
          <div className="grid grid-cols-2 gap-2 border border-border bg-bg p-3 font-mono text-xs">
            <div>
              <span className="block text-[10px] text-muted">
                {prop.matchup.opponentAbbr} vs{" "}
                {prop.matchup.position ?? "Position"} ({stat})
              </span>
              <span
                className={`font-semibold tabular-nums ${
                  prop.matchup.grade === "smash" || prop.matchup.grade === "good"
                    ? "text-[#22c55e]"
                    : prop.matchup.grade === "tough"
                      ? "text-[#ef4444]"
                      : "text-text"
                }`}
              >
                {prop.matchup.dvpRank
                  ? `#${prop.matchup.dvpRank} · ${prop.matchup.dvpAllowedPer36}/36m`
                  : "N/A"}
              </span>
            </div>
            <div>
              <span className="block text-[10px] text-muted">
                {prop.matchup.opponentAbbr} Team Overall ({stat})
              </span>
              <span className="font-semibold tabular-nums text-text">
                #{prop.matchup.overallRank} · {prop.matchup.overallAllowed}/G
                allowed
              </span>
            </div>
          </div>
        ) : null}

        {/* Split filter: All L10 | Home/Away | vs Opponent (H2H) */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: "all", label: `All L10 (${player.logs.length})` },
                {
                  id: "venue",
                  label: `${player.isHome ? "Home" : "Away"} (${player.logs.filter((g) => g.isHome === player.isHome).length})`,
                },
                {
                  id: "h2h",
                  label: `vs ${player.opponentAbbr} (${player.h2hLogs?.length ?? 0})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSplit(tab.id)}
                className={`cursor-pointer border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  split === tab.id
                    ? "border-text bg-text text-bg font-semibold"
                    : "border-border bg-bg text-muted hover:text-text"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {splitSummary ? (
            <span className="font-mono text-xs tabular-nums text-muted">
              <strong className="text-text">
                {splitSummary.hits}/{splitSummary.total} ({splitSummary.pct}%)
              </strong>{" "}
              · {splitSummary.avg} avg
            </span>
          ) : (
            <span className="font-mono text-xs text-muted">
              No games in this split
            </span>
          )}
        </div>

        {/* Mobile zero-scroll stacked game cards */}
        <div className="flex-1 space-y-2 overflow-y-auto sm:hidden">
          {player.todayResult && !player.todayResult.didNotPlay ? (() => {
            const tr = player.todayResult;
            const val = getStatValue(tr, stat);
            const hit = direction === "over" ? val > line : val < line;
            return (
              <div
                className={`space-y-2 border p-3 ${
                  hit
                    ? "border-[#06b6d4] bg-bg"
                    : "border-[#f97316] bg-bg"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-xs">
                    <span
                      className={`font-bold ${
                        hit ? "text-[#06b6d4]" : "text-[#f97316]"
                      }`}
                    >
                      FINAL
                    </span>
                    <span className="text-muted">
                      {player.isHome ? "vs" : "@"}
                    </span>
                    <img
                      src={player.opponentLogo}
                      alt={player.opponentAbbr}
                      className="h-4 w-4 object-contain"
                    />
                    <span className="text-text">{player.opponentAbbr}</span>
                    <span className="text-muted">· {tr.min}m</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <span
                      className={`font-bold tabular-nums ${
                        hit ? "text-[#06b6d4]" : "text-[#f97316]"
                      }`}
                    >
                      {val} {stat}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-semibold ${
                        hit
                          ? "bg-[#06b6d4] text-bg"
                          : "bg-[#f97316] text-bg"
                      }`}
                    >
                      {hit ? "HIT" : "MISS"}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-6 gap-1 border-t border-border pt-2 text-center font-mono text-[11px]">
                  {[
                    { k: "PTS", v: tr.pts },
                    { k: "REB", v: tr.reb },
                    { k: "AST", v: tr.ast },
                    { k: "3PM", v: tr.tpm },
                    { k: "STL", v: tr.stl },
                    { k: "BLK", v: tr.blk },
                  ].map((s) => (
                    <div key={s.k}>
                      <span className="block text-[9px] text-muted">{s.k}</span>
                      <span className="tabular-nums text-text">{s.v}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })() : null}

          {visibleLogs.map((g) => {
            const val = getStatValue(g, stat);
            const hit = direction === "over" ? val > line : val < line;
            const diff = split === "h2h" ? h2hDiffByGameId.get(g.gameId) : undefined;
            return (
              <div
                key={g.gameId}
                className="space-y-2 border border-border bg-bg p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-xs">
                    <span className="text-muted">{g.date.slice(5)}</span>
                    <span className="text-muted">
                      {g.isHome ? "vs" : "@"}
                    </span>
                    <img
                      src={g.opponentLogo}
                      alt={g.opponent}
                      className="h-4 w-4 object-contain"
                    />
                    <span className="text-text">{g.opponent}</span>
                    <span className="text-muted">· {g.min}m</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <span
                      className={`font-bold tabular-nums ${
                        hit ? "text-[#22c55e]" : "text-[#ef4444]"
                      }`}
                    >
                      {val} {stat}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-semibold ${
                        hit
                          ? "bg-[#22c55e] text-bg"
                          : "bg-[#ef4444] text-white"
                      }`}
                    >
                      {hit ? "HIT" : "MISS"}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-6 gap-1 border-t border-border pt-2 text-center font-mono text-[11px]">
                  {[
                    { k: "PTS", v: g.pts },
                    { k: "REB", v: g.reb },
                    { k: "AST", v: g.ast },
                    { k: "3PM", v: g.tpm },
                    { k: "STL", v: g.stl ?? 0 },
                    { k: "BLK", v: g.blk ?? 0 },
                  ].map((s) => (
                    <div key={s.k}>
                      <span className="block text-[9px] text-muted">{s.k}</span>
                      <span
                        className={`tabular-nums ${
                          s.k === stat
                            ? hit
                              ? "font-bold text-[#22c55e]"
                              : "font-bold text-[#ef4444]"
                            : "text-text"
                        }`}
                      >
                        {s.v}
                      </span>
                    </div>
                  ))}
                </div>
                {split === "h2h" ? (
                  <div className="space-y-1 border-t border-border pt-2 font-mono text-[10px]">
                    {h2hLoading ? (
                      <span className="text-muted">
                        Comparing lineups vs tonight...
                      </span>
                    ) : diff ? (
                      <>
                        <span
                          className={`inline-block border px-1.5 py-0.5 font-semibold ${
                            diff.sameCore
                              ? "border-[#22c55e] text-[#22c55e]"
                              : "border-[#eab308] text-[#eab308]"
                          }`}
                        >
                          {diff.sameCore
                            ? "Same core lineup as tonight"
                            : "Different lineup vs tonight"}
                        </span>
                        {!diff.sameCore ? (
                          <div className="space-y-0.5 text-muted">
                            {diff.teamOutFromThen.length > 0 ? (
                              <p>
                                <span className="text-[#ef4444]">
                                  {player.teamAbbr} OUT since then:
                                </span>{" "}
                                {diff.teamOutFromThen.join(", ")}
                              </p>
                            ) : null}
                            {diff.teamNewTonight.length > 0 ? (
                              <p>
                                <span className="text-[#06b6d4]">
                                  {player.teamAbbr} NEW/BACK tonight:
                                </span>{" "}
                                {diff.teamNewTonight.join(", ")}
                              </p>
                            ) : null}
                            {diff.oppOutFromThen.length > 0 ? (
                              <p>
                                <span className="text-[#ef4444]">
                                  {player.opponentAbbr} OUT since then:
                                </span>{" "}
                                {diff.oppOutFromThen.join(", ")}
                              </p>
                            ) : null}
                            {diff.oppNewTonight.length > 0 ? (
                              <p>
                                <span className="text-[#06b6d4]">
                                  {player.opponentAbbr} NEW/BACK tonight:
                                </span>{" "}
                                {diff.oppNewTonight.join(", ")}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Desktop full Last 10 Game Log Table */}
        <div className="hidden flex-1 overflow-auto border border-border bg-bg sm:block">
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead className="sticky top-0 bg-surface text-muted">
              <tr>
                <th className="border-b border-border px-3 py-2.5 font-medium">
                  Date
                </th>
                <th className="border-b border-border px-3 py-2.5 font-medium">
                  Opp
                </th>
                <th className="border-b border-border px-3 py-2.5 font-medium">
                  MIN
                </th>
                <th className="border-b border-border px-3 py-2.5 font-medium">
                  PTS
                </th>
                <th className="border-b border-border px-3 py-2.5 font-medium">
                  REB
                </th>
                <th className="border-b border-border px-3 py-2.5 font-medium">
                  AST
                </th>
                <th className="border-b border-border px-3 py-2.5 font-medium">
                  3PM
                </th>
                <th className="border-b border-border px-3 py-2.5 font-medium">
                  PRA
                </th>
                <th className="border-b border-border px-3 py-2.5 font-medium">
                  STL
                </th>
                <th className="border-b border-border px-3 py-2.5 font-medium">
                  BLK
                </th>
                <th className="border-b border-border px-3 py-2.5 font-medium">
                  S+B
                </th>
                <th className="border-b border-border px-3 py-2.5 text-right font-medium">
                  Result
                </th>
              </tr>
            </thead>
            <tbody>
              {player.todayResult && !player.todayResult.didNotPlay ? (() => {
                const tr = player.todayResult;
                const val = getStatValue(tr, stat);
                const hit = direction === "over" ? val > line : val < line;
                const accent = hit ? "text-[#06b6d4]" : "text-[#f97316]";
                const cellClass = (col: typeof stat) =>
                  col === stat ? `font-bold ${accent}` : "text-text";
                return (
                  <tr className="border-b-2 border-border-strong bg-surface">
                    <td className={`px-3 py-2.5 font-bold ${accent}`}>FINAL</td>
                    <td className="px-3 py-2.5 text-text">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="text-muted">
                          {player.isHome ? "vs" : "@"}
                        </span>
                        <img
                          src={player.opponentLogo}
                          alt={player.opponentAbbr}
                          className="h-4 w-4 object-contain"
                        />
                        <span>{player.opponentAbbr}</span>
                      </span>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-muted">
                      {tr.min}
                    </td>
                    <td className={`px-3 py-2.5 tabular-nums ${cellClass("PTS")}`}>
                      {tr.pts}
                    </td>
                    <td className={`px-3 py-2.5 tabular-nums ${cellClass("REB")}`}>
                      {tr.reb}
                    </td>
                    <td className={`px-3 py-2.5 tabular-nums ${cellClass("AST")}`}>
                      {tr.ast}
                    </td>
                    <td className={`px-3 py-2.5 tabular-nums ${cellClass("3PM")}`}>
                      {tr.tpm}
                    </td>
                    <td className={`px-3 py-2.5 tabular-nums ${cellClass("PRA")}`}>
                      {tr.pra}
                    </td>
                    <td className={`px-3 py-2.5 tabular-nums ${cellClass("STL")}`}>
                      {tr.stl}
                    </td>
                    <td className={`px-3 py-2.5 tabular-nums ${cellClass("BLK")}`}>
                      {tr.blk}
                    </td>
                    <td
                      className={`px-3 py-2.5 tabular-nums ${cellClass("STL+BLK")}`}
                    >
                      {tr.stocks}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <span
                        className={`inline-block px-1.5 py-0.5 text-[10px] font-semibold ${
                          hit
                            ? "bg-[#06b6d4] text-bg"
                            : "bg-[#f97316] text-bg"
                        }`}
                      >
                        {hit ? "HIT" : "MISS"}
                      </span>
                    </td>
                  </tr>
                );
              })() : null}
              {visibleLogs.map((g) => {
                const val = getStatValue(g, stat);
                const hit = direction === "over" ? val > line : val < line;
                const diff =
                  split === "h2h" ? h2hDiffByGameId.get(g.gameId) : undefined;
                const cellClass = (col: typeof stat) =>
                  col === stat
                    ? hit
                      ? "font-bold text-[#22c55e]"
                      : "font-bold text-[#ef4444]"
                    : "text-text";

                return (
                  <Fragment key={g.gameId}>
                    <tr className="border-b border-border last:border-b-0 hover:bg-surface">
                      <td className="px-3 py-2.5 text-muted">{g.date}</td>
                      <td className="px-3 py-2.5 text-text">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="text-muted">
                            {g.isHome ? "vs" : "@"}
                          </span>
                          <img
                            src={g.opponentLogo}
                            alt={g.opponent}
                            className="h-4 w-4 object-contain"
                          />
                          <span>{g.opponent}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 tabular-nums text-muted">
                        {g.min}
                      </td>
                      <td className={`px-3 py-2.5 tabular-nums ${cellClass("PTS")}`}>
                        {g.pts}
                      </td>
                      <td className={`px-3 py-2.5 tabular-nums ${cellClass("REB")}`}>
                        {g.reb}
                      </td>
                      <td className={`px-3 py-2.5 tabular-nums ${cellClass("AST")}`}>
                        {g.ast}
                      </td>
                      <td className={`px-3 py-2.5 tabular-nums ${cellClass("3PM")}`}>
                        {g.tpm}
                      </td>
                      <td className={`px-3 py-2.5 tabular-nums ${cellClass("PRA")}`}>
                        {g.pra}
                      </td>
                      <td className={`px-3 py-2.5 tabular-nums ${cellClass("STL")}`}>
                        {g.stl ?? 0}
                      </td>
                      <td className={`px-3 py-2.5 tabular-nums ${cellClass("BLK")}`}>
                        {g.blk ?? 0}
                      </td>
                      <td
                        className={`px-3 py-2.5 tabular-nums ${cellClass("STL+BLK")}`}
                      >
                        {g.stocks ?? (g.stl ?? 0) + (g.blk ?? 0)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <span
                          className={`inline-block px-1.5 py-0.5 text-[10px] font-semibold ${
                            hit
                              ? "bg-[#22c55e] text-bg"
                              : "bg-[#ef4444] text-white"
                          }`}
                        >
                          {hit ? "HIT" : "MISS"}
                        </span>
                      </td>
                    </tr>
                    {split === "h2h" ? (
                      <tr className="border-b border-border bg-surface last:border-b-0">
                        <td
                          colSpan={12}
                          className="px-3 py-2 font-mono text-[11px]"
                        >
                          {h2hLoading ? (
                            <span className="text-muted">
                              Comparing prior H2H lineups vs tonight...
                            </span>
                          ) : diff ? (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span
                                className={`border px-1.5 py-0.5 text-[10px] font-semibold ${
                                  diff.sameCore
                                    ? "border-[#22c55e] text-[#22c55e]"
                                    : "border-[#eab308] text-[#eab308]"
                                }`}
                              >
                                {diff.sameCore
                                  ? "Same core lineup"
                                  : "Different lineup"}
                              </span>
                              {diff.teamOutFromThen.length > 0 ? (
                                <span className="text-muted">
                                  <strong className="text-[#ef4444]">
                                    {player.teamAbbr} OUT since then:
                                  </strong>{" "}
                                  {diff.teamOutFromThen.join(", ")}
                                </span>
                              ) : null}
                              {diff.teamNewTonight.length > 0 ? (
                                <span className="text-muted">
                                  <strong className="text-[#06b6d4]">
                                    {player.teamAbbr} NEW/BACK:
                                  </strong>{" "}
                                  {diff.teamNewTonight.join(", ")}
                                </span>
                              ) : null}
                              {diff.oppOutFromThen.length > 0 ? (
                                <span className="text-muted">
                                  <strong className="text-[#ef4444]">
                                    {player.opponentAbbr} OUT since then:
                                  </strong>{" "}
                                  {diff.oppOutFromThen.join(", ")}
                                </span>
                              ) : null}
                              {diff.oppNewTonight.length > 0 ? (
                                <span className="text-muted">
                                  <strong className="text-[#06b6d4]">
                                    {player.opponentAbbr} NEW/BACK:
                                  </strong>{" "}
                                  {diff.oppNewTonight.join(", ")}
                                </span>
                              ) : null}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </motion.div>
    </motion.div>
  );
}
