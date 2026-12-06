import { X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect } from "react";
import { getStatValue } from "./streakEngine";
import type { EvaluatedProp } from "./types";

interface PlayerLogModalProps {
  prop: EvaluatedProp;
  onClose: () => void;
}

export function PlayerLogModal({ prop, onClose }: PlayerLogModalProps) {
  const { player, stat, line, direction } = prop;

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
              </div>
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

        {/* Last 10 Game Log Table */}
        <div className="flex-1 overflow-auto border border-border bg-bg">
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
              {player.logs.map((g) => {
                const val = getStatValue(g, stat);
                const hit = direction === "over" ? val > line : val < line;
                const cellClass = (col: typeof stat) =>
                  col === stat
                    ? hit
                      ? "font-bold text-[#22c55e]"
                      : "font-bold text-[#ef4444]"
                    : "text-text";

                return (
                  <tr
                    key={g.gameId}
                    className="border-b border-border last:border-b-0 hover:bg-surface"
                  >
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
                );
              })}
            </tbody>
          </table>
        </div>
      </motion.div>
    </motion.div>
  );
}
