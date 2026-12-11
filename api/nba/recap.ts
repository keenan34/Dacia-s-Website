import type { IncomingMessage, ServerResponse } from "node:http";
import {
  rankHottestProps,
} from "../../src/features/nba/streakEngine.ts";
import {
  CORE_NBA_STATS,
  type NbaPlayerSlateData,
  type NbaRecapResponse,
  type NbaStatKey,
  type PropDirection,
  type RecapBucket,
} from "../../src/features/nba/types.ts";
import { buildNbaDefensePayload } from "./defense.ts";
import { buildNbaSlatePayload } from "./slate.ts";

function getCentralTodayIso(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "12";
  const d = parts.find((p) => p.type === "day")?.value ?? "08";
  return `${y}-${m}-${d}`;
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export async function buildNbaRecapPayload(daysBack = 5): Promise<NbaRecapResponse> {
  const todayIso = getCentralTodayIso();
  const targetIsos: string[] = [];
  for (let i = 1; i <= daysBack; i++) {
    targetIsos.push(shiftIsoDate(todayIso, -i));
  }

  const [defense, slates] = await Promise.all([
    buildNbaDefensePayload(),
    Promise.all(
      targetIsos.map(async (iso) => {
        const slate = await buildNbaSlatePayload(iso.replace(/-/g, ""));
        return { iso, slate };
      }),
    ),
  ]);

  const defenseByTeam = defense.teams;
  const days: NbaRecapResponse["days"] = [];
  const totals: NbaRecapResponse["totals"] = {
    top10Over: { hits: 0, total: 0 },
    top10Under: { hits: 0, total: 0 },
    smashOver: { hits: 0, total: 0 },
    smashUnder: { hits: 0, total: 0 },
  };
  const byStat = {} as Record<NbaStatKey, { over: RecapBucket; under: RecapBucket }>;
  for (const st of CORE_NBA_STATS) {
    byStat[st] = { over: { hits: 0, total: 0 }, under: { hits: 0, total: 0 } };
  }

  for (const { iso, slate } of slates) {
    const finishedGames = slate.games.filter((g) => g.state === "post").length;
    if (finishedGames === 0) continue;

    const top10Over: RecapBucket = { hits: 0, total: 0 };
    const top10Under: RecapBucket = { hits: 0, total: 0 };

    for (const direction of ["over", "under"] as PropDirection[]) {
      const ranked = rankHottestProps({
        players: slate.players as unknown as NbaPlayerSlateData[],
        direction,
        statFilter: "ALL",
        gameFilter: "ALL",
        minL5Hits: 4,
        search: "",
        customLines: {},
        defenseByTeam,
      }).filter((p) => p.todayOutcome && !p.todayOutcome.didNotPlay);

      for (const p of ranked.slice(0, 10)) {
        const hit = p.todayOutcome!.status === "hit";
        const dayBucket = direction === "over" ? top10Over : top10Under;
        const totBucket =
          direction === "over" ? totals.top10Over : totals.top10Under;
        dayBucket.total += 1;
        totBucket.total += 1;
        if (hit) {
          dayBucket.hits += 1;
          totBucket.hits += 1;
        }
      }

      for (const p of ranked) {
        const hit = p.todayOutcome!.status === "hit";
        const stBucket = byStat[p.stat][direction];
        stBucket.total += 1;
        if (hit) stBucket.hits += 1;

        if (p.matchup?.grade === "smash") {
          const sm =
            direction === "over" ? totals.smashOver : totals.smashUnder;
          sm.total += 1;
          if (hit) sm.hits += 1;
        }
      }
    }

    days.push({
      date: iso,
      games: finishedGames,
      hasBookLines: slate.oddsSource === "live",
      top10Over,
      top10Under,
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    days,
    totals,
    byStat,
  };
}

export default async function handler(
  _req: IncomingMessage & { url?: string },
  res: ServerResponse,
) {
  try {
    const payload = await buildNbaRecapPayload(5);
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=21600, stale-while-revalidate=43200",
    );
    res.end(JSON.stringify(payload));
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error:
          err instanceof Error ? err.message : "Failed to build NBA recap",
      }),
    );
  }
}
