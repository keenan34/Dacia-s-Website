import { computeValueEdge } from "./sportsbookLinks";
import {
  CORE_NBA_STATS,
  type EvaluatedProp,
  type MatchupFilter,
  type MatchupInsight,
  type NbaPlayerSlateData,
  type NbaPosition,
  type NbaStatKey,
  type PlayerGameLog,
  type PropDirection,
  type PropDirectionFilter,
  type PropSortMode,
  type TeamDefenseProfile,
} from "./types";

function toExactPosition(raw: string | undefined): NbaPosition | null {
  const p = (raw ?? "").trim().toUpperCase();
  if (p === "G" || p === "PG" || p === "SG") return "G";
  if (p === "F" || p === "SF" || p === "PF") return "F";
  if (p === "C") return "C";
  return null;
}

/**
 * Evaluates a player's matchup against the opponent's overall defense and
 * position-specific DvP (1 = toughest/stingiest, 30 = softest/most generous).
 * Grading automatically flips between Over and Under.
 */
export function evaluateMatchup(input: {
  opponentAbbr: string;
  playerPosition: string;
  stat: NbaStatKey;
  direction: PropDirection;
  defenseByTeam?: Record<string, TeamDefenseProfile>;
}): MatchupInsight | undefined {
  const { opponentAbbr, playerPosition, stat, direction, defenseByTeam } = input;
  if (!defenseByTeam) return undefined;

  const opp = defenseByTeam[opponentAbbr];
  if (!opp) return undefined;

  const overallEntry = opp.overall?.[stat];
  if (!overallEntry) return undefined;

  const pos = toExactPosition(playerPosition);
  const dvpEntry = pos ? opp.byPosition?.[pos]?.[stat] : undefined;

  // Blend DvP (65%) + Overall Team Defense (35%) when position data exists
  const effectiveRank = dvpEntry
    ? dvpEntry.rank * 0.65 + overallEntry.rank * 0.35
    : overallEntry.rank;

  let grade: MatchupInsight["grade"];
  if (direction === "over") {
    if (effectiveRank >= 25) grade = "smash";
    else if (effectiveRank >= 20) grade = "good";
    else if (effectiveRank <= 10) grade = "tough";
    else grade = "neutral";
  } else {
    // Under flips the polarity: #1-#6 toughest defenses are smash spots for Unders
    if (effectiveRank <= 6) grade = "smash";
    else if (effectiveRank <= 11) grade = "good";
    else if (effectiveRank >= 21) grade = "tough";
    else grade = "neutral";
  }

  const scoreDelta =
    grade === "smash"
      ? 11
      : grade === "good"
        ? 5
        : grade === "tough"
          ? -8
          : 0;

  // Pick the punchiest label: prefer Position DvP when notable or available
  let headline: string;
  if (dvpEntry && pos) {
    const dvpExtreme = Math.abs(dvpEntry.rank - 15.5);
    const overallExtreme = Math.abs(overallEntry.rank - 15.5);
    if (overallExtreme >= dvpExtreme + 5) {
      headline = `#${overallEntry.rank} ${stat} allowed`;
    } else {
      headline = `vs #${dvpEntry.rank} ${pos} ${stat}`;
    }
  } else {
    headline = `#${overallEntry.rank} ${stat} allowed`;
  }

  return {
    opponentAbbr,
    position: pos,
    overallRank: overallEntry.rank,
    overallAllowed: overallEntry.allowed,
    dvpRank: dvpEntry ? dvpEntry.rank : null,
    dvpAllowedPer36: dvpEntry ? dvpEntry.allowed : null,
    grade,
    scoreDelta,
    headline,
  };
}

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
  defenseByTeam?: Record<string, TeamDefenseProfile>;
}): EvaluatedProp {
  const { player, stat, direction, customLine, defenseByTeam } = input;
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

  const matchup = evaluateMatchup({
    opponentAbbr: player.opponentAbbr,
    playerPosition: player.position,
    stat,
    direction,
    defenseByTeam,
  });

  // Directional context nudges (calibrated from 7-day backtest):
  // - Matchup Smash/Good/Tough: +11 / +5 / -8 (strongest predictor: 17% spread)
  // - Minutes restriction: -5 Over / +3 Under
  // - Blowout (11+ spread): -4 Over / +2.5 Under
  // - Back-to-back (0 days rest): -1 Over / +0.5 Under
  // - Home Over / Road Under split: +1.5 / -1.5 (+4.1% Home Over, +3.4% Road Under)
  // - Core teammate returning tonight: -3 Over / +2 Under
  const minCapDelta = player.minutesRestriction
    ? direction === "over"
      ? -5
      : 3
    : 0;
  const blowoutDelta =
    typeof player.spreadAbs === "number" && player.spreadAbs >= 11
      ? direction === "over"
        ? -4
        : 2.5
      : 0;
  const b2bDelta = player.isB2B ? (direction === "over" ? -1 : 0.5) : 0;
  const venueDelta =
    direction === "over"
      ? player.isHome
        ? 1.5
        : -1.5
      : player.isHome
        ? -1.5
        : 1.5;
  const teamRetDelta =
    player.teammatesReturning && player.teammatesReturning.length > 0
      ? direction === "over"
        ? -3
        : 2
      : 0;
  const stakesDelta =
    player.gameStakes && (player.projMin ?? player.avgMin) >= 28
      ? direction === "over"
        ? 1.5
        : -1
      : 0;
  const majorTradeIn = (player.teammatesTradedIn ?? []).some(
    (t) => t.projMin >= 24 && t.gamesWithNewTeam <= 3,
  );
  const teamTradeDelta = majorTradeIn
    ? direction === "over"
      ? -2
      : 1.5
    : 0;

  // Composite Hot Score (0..100+): L5/L10 hit rate, active streak, margin, matchup, and context nudges
  const normalizedMargin = Math.max(-5, Math.min(8, avgMarginL5)) * 1.6;
  const hotScore = Number(
    (
      l5Rate * 45 +
      l10Rate * 30 +
      Math.min(streak, 8) * 3.5 +
      normalizedMargin +
      (heatingUp ? 3 : 0) +
      (matchup?.scoreDelta ?? 0) +
      minCapDelta +
      blowoutDelta +
      b2bDelta +
      venueDelta +
      teamRetDelta +
      stakesDelta +
      teamTradeDelta
    ).toFixed(1),
  );

  // Compute +Edge vs live sportsbook implied probability when a matching book price exists
  const bookMatch = player.bookMatches?.[stat]?.[direction];
  const dkOdds =
    bookMatch?.draftkings && Math.abs(bookMatch.draftkings.line - line) <= 0.001
      ? bookMatch.draftkings.odds
      : undefined;
  const fdOdds =
    bookMatch?.fanduel && Math.abs(bookMatch.fanduel.line - line) <= 0.001
      ? bookMatch.fanduel.odds
      : undefined;
  // Prefer the best (least juiced / highest) available American odds across DK & FD,
  // falling back to saved pre-game bookOdds on finished slates when using the unmodified book line.
  const liveMatchedOdds =
    dkOdds !== undefined && fdOdds !== undefined
      ? Math.max(dkOdds, fdOdds)
      : (dkOdds ?? fdOdds);
  const savedOdds =
    typeof customLine !== "number"
      ? player.bookOdds?.[stat]?.[direction]
      : undefined;
  const matchedBookOdds = liveMatchedOdds ?? savedOdds;

  // Compute +Edge vs live sportsbook implied probability when a matching book price exists,
  // or vs standard -110 market vig on finished/baseline slates so Best Edge sort always works.
  const edgePct = computeValueEdge({
    hits: l10Hits,
    total: l10Total,
    values: recentValues.map((g) => g.value),
    line,
    direction,
    bookOdds: matchedBookOdds ?? -110,
    matchupGrade: matchup?.grade,
  })?.edgePct;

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
    ...(matchedBookOdds !== undefined ? { bookOdds: matchedBookOdds } : {}),
    ...(edgePct !== undefined ? { edgePct } : {}),
    ...(matchup ? { matchup } : {}),
    ...(todayOutcome ? { todayOutcome } : {}),
    recentValues,
  };
}

export function rankHottestProps(input: {
  players: NbaPlayerSlateData[];
  direction: PropDirectionFilter;
  statFilter: NbaStatKey | "ALL";
  gameFilter: string | "ALL";
  minL5Hits: number;
  search: string;
  customLines: Record<string, number>;
  defenseByTeam?: Record<string, TeamDefenseProfile>;
  matchupFilter?: MatchupFilter;
  sortBy?: PropSortMode;
  hideRedFlags?: boolean;
  booksOnly?: boolean;
  maxFavoriteOdds?: number; // e.g. -300 hides heavy juice worse than -300 (-310, -400, etc.)
}): EvaluatedProp[] {
  const {
    players,
    direction,
    statFilter,
    gameFilter,
    minL5Hits,
    search,
    customLines,
    defenseByTeam,
    matchupFilter = "ALL",
    sortBy = "hot",
    hideRedFlags = false,
    booksOnly = false,
    maxFavoriteOdds,
  } = input;

  const q = search.trim().toLowerCase();
  const statsToEval: NbaStatKey[] =
    statFilter === "ALL" ? CORE_NBA_STATS : [statFilter];
  const directionsToEval: PropDirection[] =
    direction === "ALL" ? ["over", "under"] : [direction];

  const results: EvaluatedProp[] = [];
  const anyBookMatches = players.some(
    (p) =>
      (p.gameState ?? "pre") === "pre" &&
      p.bookMatches &&
      Object.keys(p.bookMatches).length > 0,
  );

  for (const player of players) {
    if (player.logs.length < 3) continue;
    if (gameFilter !== "ALL" && player.gameId !== gameFilter) continue;
    if (
      hideRedFlags &&
      (player.isB2B ||
        Boolean(player.minutesRestriction) ||
        (typeof player.spreadAbs === "number" && player.spreadAbs >= 11))
    ) {
      continue;
    }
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
      const passingForStat: EvaluatedProp[] = [];

      for (const dir of directionsToEval) {
        const evaluated = evaluateProp({
          player,
          stat,
          direction: dir,
          customLine: customLines[overrideKey],
          defenseByTeam,
        });

        // When Books Only is active, require a sportsbook line (live pre-game or saved pre-game snapshot).
        // On upcoming games, when FD/DK directional matches exist on the slate, also require that exact side to be offered.
        if (booksOnly && !q && !evaluated.isCustomLine) {
          if (!evaluated.isLiveBookLine) continue;
          if ((player.gameState ?? "pre") === "pre" && anyBookMatches) {
            const dirMatch = player.bookMatches?.[stat]?.[dir];
            if (!dirMatch?.fanduel && !dirMatch?.draftkings) {
              continue;
            }
          }
        }

        // Filter out heavily juiced favorites worse than maxFavoriteOdds (e.g. -350 / -400 when max is -300)
        if (
          maxFavoriteOdds !== undefined &&
          !q &&
          !evaluated.isCustomLine &&
          evaluated.bookOdds !== undefined &&
          evaluated.bookOdds < maxFavoriteOdds
        ) {
          continue;
        }

        // Skip trivial 0.5 lines for low-volume 3PM / defensive stats in the broad Hottest feed
        // unless the user explicitly filtered to that stat, searched, or set a custom line
        const isLowVolumeStat =
          stat === "3PM" ||
          stat === "STL" ||
          stat === "BLK" ||
          stat === "STL+BLK";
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
        if (
          matchupFilter === "SMASH" &&
          evaluated.matchup?.grade !== "smash"
        ) {
          continue;
        }
        if (
          matchupFilter === "FAVORABLE" &&
          evaluated.matchup?.grade !== "smash" &&
          evaluated.matchup?.grade !== "good"
        ) {
          continue;
        }
        passingForStat.push(evaluated);
      }

      if (passingForStat.length === 1) {
        results.push(passingForStat[0]);
      } else if (passingForStat.length > 1) {
        // De-duplicate (player, stat) in unified Both mode by keeping the stronger side
        passingForStat.sort((a, b) => {
          if (sortBy === "edge") {
            const ea = a.edgePct ?? -999;
            const eb = b.edgePct ?? -999;
            if (eb !== ea) return eb - ea;
          }
          if (b.hotScore !== a.hotScore) return b.hotScore - a.hotScore;
          return b.l10Rate - a.l10Rate;
        });
        results.push(passingForStat[0]);
      }
    }
  }

  return results.sort((a, b) => {
    if (sortBy === "edge") {
      // Prefer props with live sportsbook odds when live odds exist, then sort by highest +Edge%
      const aHasOdds = a.bookOdds !== undefined ? 1 : 0;
      const bHasOdds = b.bookOdds !== undefined ? 1 : 0;
      if (bHasOdds !== aHasOdds) return bHasOdds - aHasOdds;

      const ea = a.edgePct ?? -999;
      const eb = b.edgePct ?? -999;
      if (eb !== ea) return eb - ea;

      if (b.l10Rate !== a.l10Rate) return b.l10Rate - a.l10Rate;
      if (b.avgMarginL5 !== a.avgMarginL5) return b.avgMarginL5 - a.avgMarginL5;
    }
    if (b.hotScore !== a.hotScore) return b.hotScore - a.hotScore;
    if (b.streak !== a.streak) return b.streak - a.streak;
    return b.l10Rate - a.l10Rate;
  });
}
