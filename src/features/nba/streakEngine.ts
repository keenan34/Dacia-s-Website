import {
  NBA_STATS,
  type EvaluatedProp,
  type NbaPlayerSlateData,
  type NbaStatKey,
  type PlayerGameLog,
  type PropDirection,
} from "./types";

export function getStatValue(
  log: Pick<PlayerGameLog, "pts" | "reb" | "ast" | "tpm" | "pra" | "stl" | "blk" | "stocks">,
  stat: NbaStatKey,
): number {
  switch (stat) {
    case "PTS":
      return log.pts;
    case "REB":
      return log.reb;
    case "AST":
      return log.ast;
    case "3PM":
      return log.tpm;
    case "PRA":
      return log.pra;
    case "STL":
      return log.stl ?? 0;
    case "BLK":
      return log.blk ?? 0;
    case "STL+BLK":
      return log.stocks ?? (log.stl ?? 0) + (log.blk ?? 0);
  }
}

export function roundToHalf(value: number): number {
  const half = Math.floor(value) + 0.5;
  return Math.max(0.5, half);
}

export function computeBaselineLine(
  logs: PlayerGameLog[],
  stat: NbaStatKey,
): number {
  if (logs.length === 0) return 0.5;
  const sample = logs.slice(0, 10).map((g) => getStatValue(g, stat));
  const avg = sample.reduce((sum, v) => sum + v, 0) / sample.length;
  return roundToHalf(avg);
}

function isHit(value: number, line: number, direction: PropDirection): boolean {
  return direction === "over" ? value > line : value < line;
}

export function evaluateProp(input: {
  player: NbaPlayerSlateData;
  stat: NbaStatKey;
  direction: PropDirection;
  customLine?: number;
}): EvaluatedProp {
  const { player, stat, direction, customLine } = input;
  const bookLine = player.bookLines?.[stat];
  const defaultLine =
    typeof bookLine === "number"
      ? bookLine
      : computeBaselineLine(player.logs, stat);
  const line = typeof customLine === "number" ? customLine : defaultLine;

  const last10 = player.logs.slice(0, 10);

  const recentValues = last10.map((g) => {
    const value = getStatValue(g, stat);
    return {
      gameId: g.gameId,
      date: g.date,
      opponent: g.opponent,
      opponentLogo: g.opponentLogo,
      isHome: g.isHome,
      value,
      hit: isHit(value, line, direction),
      min: g.min,
    };
  });

  const l5Slice = recentValues.slice(0, 5);
  const l5Hits = l5Slice.filter((g) => g.hit).length;
  const l10Hits = recentValues.filter((g) => g.hit).length;
  const l5Total = l5Slice.length;
  const l10Total = recentValues.length;

  const l5Rate = l5Total > 0 ? l5Hits / l5Total : 0;
  const l10Rate = l10Total > 0 ? l10Hits / l10Total : 0;

  // Consecutive hits starting from most recent game
  let streak = 0;
  for (const g of recentValues) {
    if (g.hit) streak += 1;
    else break;
  }

  const l5Avg =
    l5Total > 0
      ? Number(
          (l5Slice.reduce((s, g) => s + g.value, 0) / l5Total).toFixed(1),
        )
      : 0;
  const l10Avg =
    l10Total > 0
      ? Number(
          (recentValues.reduce((s, g) => s + g.value, 0) / l10Total).toFixed(1),
        )
      : 0;

  const avgMarginL5 =
    l5Total > 0
      ? Number(
          (
            l5Slice.reduce(
              (s, g) =>
                s + (direction === "over" ? g.value - line : line - g.value),
              0,
            ) / l5Total
          ).toFixed(1),
        )
      : 0;

  const heatingUp =
    direction === "over" ? l5Avg > l10Avg : l5Avg < l10Avg;

  // Composite Hot Score (0..100+): prioritizes consistent L5/L10 hit rate, active streak, and positive margin
  const normalizedMargin = Math.max(-5, Math.min(8, avgMarginL5)) * 1.6;
  const hotScore = Number(
    (
      l5Rate * 45 +
      l10Rate * 30 +
      Math.min(streak, 8) * 3.5 +
      normalizedMargin +
      (heatingUp ? 3 : 0)
    ).toFixed(1),
  );

  // Grade against tonight's final box score if the game is finished
  let todayOutcome: EvaluatedProp["todayOutcome"];
  if (player.todayResult) {
    if (player.todayResult.didNotPlay || player.todayResult.min <= 0) {
      todayOutcome = { value: 0, didNotPlay: true, status: "dnp" };
    } else {
      const value = getStatValue(player.todayResult, stat);
      const hit = isHit(value, line, direction);
      todayOutcome = {
        value,
        didNotPlay: false,
        status: hit ? "hit" : "miss",
      };
    }
  }

  return {
    key: `${player.id}:${stat}`,
    player,
    stat,
    line,
    defaultLine,
    isCustomLine: typeof customLine === "number" && customLine !== defaultLine,
    isLiveBookLine: typeof bookLine === "number" && typeof customLine !== "number",
    direction,
    l5Hits,
    l5Total,
    l5Rate,
    l10Hits,
    l10Total,
    l10Rate,
    streak,
    l5Avg,
    l10Avg,
    avgMarginL5,
    heatingUp,
    hotScore,
    ...(todayOutcome ? { todayOutcome } : {}),
    recentValues,
  };
}

export function rankHottestProps(input: {
  players: NbaPlayerSlateData[];
  direction: PropDirection;
  statFilter: NbaStatKey | "ALL";
  gameFilter: string | "ALL";
  minL5Hits: number;
  search: string;
  customLines: Record<string, number>;
}): EvaluatedProp[] {
  const {
    players,
    direction,
    statFilter,
    gameFilter,
    minL5Hits,
    search,
    customLines,
  } = input;

  const q = search.trim().toLowerCase();
  const statsToEval: NbaStatKey[] =
    statFilter === "ALL" ? NBA_STATS : [statFilter];

  const results: EvaluatedProp[] = [];

  for (const player of players) {
    if (player.logs.length < 3) continue;
    if (gameFilter !== "ALL" && player.gameId !== gameFilter) continue;
    if (
      q &&
      !player.name.toLowerCase().includes(q) &&
      !player.teamAbbr.toLowerCase().includes(q) &&
      !player.opponentAbbr.toLowerCase().includes(q)
    ) {
      continue;
    }

    for (const stat of statsToEval) {
      const overrideKey = `${player.id}:${stat}`;
      const evaluated = evaluateProp({
        player,
        stat,
        direction,
        customLine: customLines[overrideKey],
      });

      // Skip trivial 0.5 lines for low-volume 3PM / defensive stats in the broad Hottest feed
      // unless the user explicitly filtered to that stat, searched, or set a custom line
      const isLowVolumeStat =
        stat === "3PM" || stat === "STL" || stat === "BLK" || stat === "STL+BLK";
      if (
        isLowVolumeStat &&
        statFilter === "ALL" &&
        !q &&
        evaluated.line <= 0.5 &&
        evaluated.l10Avg < 0.7 &&
        !evaluated.isCustomLine
      ) {
        continue;
      }

      if (evaluated.l5Hits < minL5Hits) continue;
      results.push(evaluated);
    }
  }

  return results.sort((a, b) => {
    if (b.hotScore !== a.hotScore) return b.hotScore - a.hotScore;
    if (b.streak !== a.streak) return b.streak - a.streak;
    return b.l10Rate - a.l10Rate;
  });
}
