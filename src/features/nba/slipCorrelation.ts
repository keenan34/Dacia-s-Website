import type { SlipLeg } from "./types";

export interface SlipCorrelationInsight {
  id: string;
  kind: "positive" | "conflict";
  title: string;
  detail: string;
}

function lastName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length >= 2 ? parts[parts.length - 1] : name;
}

function sameGameKey(leg: SlipLeg): string {
  return [leg.teamAbbr.toUpperCase(), leg.opponentAbbr.toUpperCase()]
    .sort()
    .join("-");
}

/**
 * Analyzes a multi-leg slip for Same-Game Parlay (SGP) positive correlations
 * (e.g., teammate AST Over + scorer PTS Over, game shootout stacks) and
 * negative correlations / conflicts (e.g., conflicting same-player stats or
 * teammates competing for the same rebounds).
 */
export function analyzeSlipCorrelations(
  legs: SlipLeg[],
): SlipCorrelationInsight[] {
  if (legs.length < 2) return [];
  const insights: SlipCorrelationInsight[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: SlipCorrelationInsight) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    insights.push(item);
  };

  for (let i = 0; i < legs.length; i++) {
    for (let j = i + 1; j < legs.length; j++) {
      const a = legs[i];
      const b = legs[j];

      // 1. Same player checks
      if (a.playerId === b.playerId) {
        const pair = [a, b].sort((x, y) => x.stat.localeCompare(y.stat));
        const [p1, p2] = pair;
        const name = lastName(a.playerName);

        if (a.stat === b.stat && a.direction !== b.direction) {
          pushUnique({
            id: `same-stat-conflict:${a.playerId}:${a.stat}`,
            kind: "conflict",
            title: `${name} opposite ${a.stat} sides`,
            detail: `Both Over and Under ${a.stat} are in your slip.`,
          });
          continue;
        }

        const involvesPra = a.stat === "PRA" || b.stat === "PRA";
        const otherOfPra = a.stat === "PRA" ? b : a;
        if (
          involvesPra &&
          (otherOfPra.stat === "PTS" ||
            otherOfPra.stat === "REB" ||
            otherOfPra.stat === "AST")
        ) {
          if (a.direction !== b.direction) {
            pushUnique({
              id: `pra-conflict:${a.playerId}:${p1.stat}:${p2.stat}`,
              kind: "conflict",
              title: `${name} ${a.stat} vs ${b.stat} conflict`,
              detail: `Opposite directions on ${a.stat} and ${b.stat} work against each other.`,
            });
          } else {
            pushUnique({
              id: `pra-corr:${a.playerId}:${p1.stat}:${p2.stat}`,
              kind: "positive",
              title: `${name} ${a.direction === "over" ? "Over" : "Under"} stack`,
              detail: `${a.stat} and ${b.stat} move in the same direction.`,
            });
          }
          continue;
        }

        const involvesStocks = a.stat === "STL+BLK" || b.stat === "STL+BLK";
        const otherOfStocks = a.stat === "STL+BLK" ? b : a;
        if (
          involvesStocks &&
          (otherOfStocks.stat === "STL" || otherOfStocks.stat === "BLK")
        ) {
          if (a.direction !== b.direction) {
            pushUnique({
              id: `stocks-conflict:${a.playerId}:${p1.stat}:${p2.stat}`,
              kind: "conflict",
              title: `${name} ${a.stat} vs ${b.stat} conflict`,
              detail: `Opposite directions on ${a.stat} and ${b.stat} clash.`,
            });
          }
          continue;
        }

        continue;
      }

      // 2. Same team checks
      if (a.teamAbbr.toUpperCase() === b.teamAbbr.toUpperCase()) {
        const na = lastName(a.playerName);
        const nb = lastName(b.playerName);

        // Passer (AST Over) + Teammate Scorer (PTS / 3PM / PRA Over)
        const aPass = a.stat === "AST" && a.direction === "over";
        const bPass = b.stat === "AST" && b.direction === "over";
        const aScore =
          (a.stat === "PTS" || a.stat === "3PM" || a.stat === "PRA") &&
          a.direction === "over";
        const bScore =
          (b.stat === "PTS" || b.stat === "3PM" || b.stat === "PRA") &&
          b.direction === "over";

        if ((aPass && bScore) || (bPass && aScore)) {
          const passer = aPass ? na : nb;
          const scorer = aPass ? nb : na;
          const scoreStat = aPass ? b.stat : a.stat;
          pushUnique({
            id: `ast-pts:${[a.playerId, b.playerId].sort().join(":")}`,
            kind: "positive",
            title: `${a.teamAbbr} SGP stack: ${passer} AST + ${scorer} ${scoreStat}`,
            detail: `Assists and teammate scoring positively correlate on the same team.`,
          });
        }

        // Competing for rebounds on the same team
        if (
          a.stat === "REB" &&
          b.stat === "REB" &&
          a.direction === "over" &&
          b.direction === "over"
        ) {
          pushUnique({
            id: `reb-clash:${[a.playerId, b.playerId].sort().join(":")}`,
            kind: "conflict",
            title: `${a.teamAbbr} rebound clash: ${na} + ${nb}`,
            detail: `Teammates on REB Overs compete for the same boards.`,
          });
        }

        continue;
      }

      // 3. Same game, opposing teams (game script correlation)
      if (sameGameKey(a) === sameGameKey(b)) {
        const scoringStats = new Set(["PTS", "PRA", "3PM"]);
        if (scoringStats.has(a.stat) && scoringStats.has(b.stat)) {
          const gameLabel = `${a.teamAbbr}/${b.teamAbbr}`;
          if (a.direction === "over" && b.direction === "over") {
            pushUnique({
              id: `shootout:${sameGameKey(a)}`,
              kind: "positive",
              title: `${gameLabel} shootout stack`,
              detail: `Opposing scoring Overs benefit from a fast, close, high-scoring game.`,
            });
          } else if (a.direction === "under" && b.direction === "under") {
            pushUnique({
              id: `slugfest:${sameGameKey(a)}`,
              kind: "positive",
              title: `${gameLabel} slow-pace Under stack`,
              detail: `Opposing scoring Unders align if this game turns into a defensive grind.`,
            });
          }
        }
      }
    }
  }

  // Conflicts first so warnings are never missed
  return insights.sort((a, b) =>
    a.kind === b.kind ? 0 : a.kind === "conflict" ? -1 : 1,
  );
}
