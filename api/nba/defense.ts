import type { IncomingMessage, ServerResponse } from "node:http";

type StatKey = "PTS" | "REB" | "AST" | "3PM" | "PRA" | "STL" | "BLK" | "STL+BLK";
type NbaPosition = "G" | "F" | "C";

const STATS: StatKey[] = [
  "PTS",
  "REB",
  "AST",
  "3PM",
  "PRA",
  "STL",
  "BLK",
  "STL+BLK",
];
const POSITIONS: NbaPosition[] = ["G", "F", "C"];

const ESPN_HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; DaciasDisciplesNBA/1.0)",
  Accept: "application/json",
};

interface MatchupStatRank {
  rank: number; // 1 (toughest / lowest allowed) .. 30 (softest / highest allowed)
  allowed: number;
}

export interface TeamDefenseProfile {
  teamAbbr: string;
  games: number;
  pace?: number; // avg possessions per game
  paceRank?: number; // 1 (fastest) .. 30 (slowest)
  overall: Record<StatKey, MatchupStatRank>;
  byPosition: Partial<Record<NbaPosition, Record<StatKey, MatchupStatRank>>>;
}

export interface NbaDefenseResponse {
  cacheDate: string;
  windowDays: number;
  gamesAnalyzed: number;
  teams: Record<string, TeamDefenseProfile>;
  generatedAt: string;
}

function getCentralTodayIso(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "12";
  const d = parts.find((p) => p.type === "day")?.value ?? "07";
  return `${y}-${m}-${d}`;
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

async function fetchJson<T>(
  url: string,
  timeoutMs = 7000,
  extraHeaders?: Record<string, string>,
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: extraHeaders ? { ...ESPN_HEADERS, ...extraHeaders } : ESPN_HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await fn(items[idx]);
    }
  }

  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    () => worker(),
  );
  await Promise.all(workers);
  return results;
}

function parseNum(raw: string | undefined): number {
  if (!raw) return 0;
  const n = Number.parseFloat(String(raw));
  return Number.isFinite(n) ? n : 0;
}

function parseMadeFromSplit(raw: string | undefined): number {
  if (!raw) return 0;
  const first = String(raw).split("-")[0];
  const n = Number.parseFloat(first);
  return Number.isFinite(n) ? n : 0;
}

function parseAttFromSplit(raw: string | undefined): number {
  if (!raw) return 0;
  const second = String(raw).split("-")[1];
  const n = Number.parseFloat(second);
  return Number.isFinite(n) ? n : 0;
}

function normalizePosition(raw: string | undefined): NbaPosition | null {
  const p = (raw ?? "").trim().toUpperCase();
  if (p === "G" || p === "PG" || p === "SG") return "G";
  if (p === "F" || p === "SF" || p === "PF") return "F";
  if (p === "C") return "C";
  return null;
}

async function fetchCachedDefense(
  cacheDate: string,
): Promise<NbaDefenseResponse | null> {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return null;

  const rows = await fetchJson<Array<{ payload?: NbaDefenseResponse }>>(
    `${url}/rest/v1/nba_defense_cache?cache_date=eq.${encodeURIComponent(cacheDate)}&select=payload`,
    3500,
    { apikey: key, Authorization: `Bearer ${key}` },
  );
  const payload = rows?.[0]?.payload;
  if (
    payload &&
    payload.teams &&
    Object.keys(payload.teams).length >= 20 &&
    Object.values(payload.teams).some((t) => typeof t.pace === "number")
  ) {
    return payload;
  }
  return null;
}

async function saveCachedDefense(payload: NbaDefenseResponse): Promise<void> {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    await fetch(`${url}/rest/v1/nba_defense_cache?on_conflict=cache_date`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        cache_date: payload.cacheDate,
        payload,
        updated_at: new Date().toISOString(),
      }),
      signal: controller.signal,
    });
  } catch {
    // Non-fatal if table isn't created yet
  } finally {
    clearTimeout(timer);
  }
}

function emptyStatTotals(): Record<StatKey, number> {
  return {
    PTS: 0,
    REB: 0,
    AST: 0,
    "3PM": 0,
    PRA: 0,
    STL: 0,
    BLK: 0,
    "STL+BLK": 0,
  };
}

export async function buildNbaDefensePayload(
  windowDays = 15,
): Promise<NbaDefenseResponse> {
  const cacheDate = getCentralTodayIso();

  // 1. Fast path: return today's cached table from Supabase if already computed
  const cached = await fetchCachedDefense(cacheDate);
  if (cached) return cached;

  // 2. Fetch all 30 NBA team rosters (for exact PG/SG/SF/PF/C position map)
  //    AND last `windowDays` of ESPN scoreboards in parallel
  const dateStrings: string[] = [];
  for (let i = 1; i <= windowDays; i++) {
    dateStrings.push(shiftIsoDate(cacheDate, -i).replace(/-/g, ""));
  }

  const [teamsResp, scoreboards] = await Promise.all([
    fetchJson<{
      sports?: Array<{
        leagues?: Array<{
          teams?: Array<{
            team?: { id?: string; abbreviation?: string };
          }>;
        }>;
      }>;
    }>("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams", 7000),
    mapWithConcurrency(dateStrings, 8, async (d) =>
      fetchJson<{
        events?: Array<{
          id?: string;
          status?: { type?: { state?: string } };
        }>;
      }>(
        `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${d}`,
        6000,
      ),
    ),
  ]);

  const teamIds: string[] = [];
  for (const t of teamsResp?.sports?.[0]?.leagues?.[0]?.teams ?? []) {
    if (t.team?.id) teamIds.push(t.team.id);
  }

  const finalGameIds = new Set<string>();
  for (const sb of scoreboards) {
    for (const ev of sb?.events ?? []) {
      if (ev.id && ev.status?.type?.state === "post") {
        finalGameIds.add(ev.id);
      }
    }
  }

  // 3. Fetch 30 rosters + completed game box scores in parallel
  const [rosters, summaries] = await Promise.all([
    mapWithConcurrency(teamIds, 15, async (tid) =>
      fetchJson<{
        athletes?: Array<{
          id?: string;
          position?: { abbreviation?: string };
        }>;
      }>(
        `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${tid}/roster`,
        6000,
      ),
    ),
    mapWithConcurrency(Array.from(finalGameIds), 24, async (gid) =>
      fetchJson<{
        boxscore?: {
          players?: Array<{
            team?: { abbreviation?: string };
            statistics?: Array<{
              labels?: string[];
              athletes?: Array<{
                didNotPlay?: boolean;
                athlete?: {
                  id?: string;
                  position?: { abbreviation?: string };
                };
                stats?: string[];
              }>;
            }>;
          }>;
        };
      }>(
        `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${encodeURIComponent(gid)}`,
        7000,
      ),
    ),
  ]);

  // Exact athleteId -> PG/SG/SF/PF/C lookup
  const athletePos = new Map<string, NbaPosition>();
  for (const r of rosters) {
    for (const a of r?.athletes ?? []) {
      const pos = normalizePosition(a.position?.abbreviation);
      if (a.id && pos) athletePos.set(String(a.id), pos);
    }
  }

  // Accumulate allowed stats & pace possessions per team
  const overallAcc = new Map<
    string,
    { games: number; totals: Record<StatKey, number> }
  >();
  const paceAcc = new Map<string, { games: number; poss: number }>();
  const posAcc = new Map<
    string,
    Partial<Record<NbaPosition, { min: number; totals: Record<StatKey, number> }>>
  >();

  let gamesAnalyzed = 0;

  for (const sum of summaries) {
    const teamBlocks = sum?.boxscore?.players ?? [];
    if (teamBlocks.length !== 2) continue;

    const abbr0 = teamBlocks[0].team?.abbreviation;
    const abbr1 = teamBlocks[1].team?.abbreviation;
    if (!abbr0 || !abbr1) continue;

    gamesAnalyzed += 1;

    // For each side, the OTHER team is the defending team
    const pairs = [
      { offense: teamBlocks[0], offenseAbbr: abbr0, defenseAbbr: abbr1 },
      { offense: teamBlocks[1], offenseAbbr: abbr1, defenseAbbr: abbr0 },
    ];

    for (const { offense, offenseAbbr, defenseAbbr } of pairs) {
      const group = offense.statistics?.[0];
      const labels = (group?.labels ?? []).map((l) => l.toUpperCase());
      if (labels.length === 0) continue;

      const iMin = labels.indexOf("MIN");
      const iPts = labels.indexOf("PTS");
      const iReb = labels.indexOf("REB");
      const iAst = labels.indexOf("AST");
      const i3pt = labels.indexOf("3PT");
      const iStl = labels.indexOf("STL");
      const iBlk = labels.indexOf("BLK");
      const iFg = labels.indexOf("FG");
      const iFt = labels.indexOf("FT");
      const iOreb = labels.indexOf("OREB");
      const iTo = labels.indexOf("TO");

      const defOverall = overallAcc.get(defenseAbbr) ?? {
        games: 0,
        totals: emptyStatTotals(),
      };
      defOverall.games += 1;
      overallAcc.set(defenseAbbr, defOverall);

      const defByPos = posAcc.get(defenseAbbr) ?? {};
      posAcc.set(defenseAbbr, defByPos);

      let teamFga = 0;
      let teamFta = 0;
      let teamOreb = 0;
      let teamTo = 0;

      for (const row of group?.athletes ?? []) {
        const stats = row.stats ?? [];
        const min = iMin >= 0 ? parseNum(stats[iMin]) : 0;
        if (row.didNotPlay || stats.length === 0 || min <= 0) continue;

        if (iFg >= 0) teamFga += parseAttFromSplit(stats[iFg]);
        if (iFt >= 0) teamFta += parseAttFromSplit(stats[iFt]);
        if (iOreb >= 0) teamOreb += parseNum(stats[iOreb]);
        if (iTo >= 0) teamTo += parseNum(stats[iTo]);

        const pts = iPts >= 0 ? parseNum(stats[iPts]) : 0;
        const reb = iReb >= 0 ? parseNum(stats[iReb]) : 0;
        const ast = iAst >= 0 ? parseNum(stats[iAst]) : 0;
        const tpm = i3pt >= 0 ? parseMadeFromSplit(stats[i3pt]) : 0;
        const stl = iStl >= 0 ? parseNum(stats[iStl]) : 0;
        const blk = iBlk >= 0 ? parseNum(stats[iBlk]) : 0;
        const pra = pts + reb + ast;
        const stocks = stl + blk;

        // Add to overall team allowed totals
        defOverall.totals.PTS += pts;
        defOverall.totals.REB += reb;
        defOverall.totals.AST += ast;
        defOverall.totals["3PM"] += tpm;
        defOverall.totals.PRA += pra;
        defOverall.totals.STL += stl;
        defOverall.totals.BLK += blk;
        defOverall.totals["STL+BLK"] += stocks;

        // Add to position-specific DvP (rotation minutes >= 12 to avoid garbage-time noise)
        if (min >= 12) {
          const athId = row.athlete?.id ? String(row.athlete.id) : "";
          const exactPos =
            (athId ? athletePos.get(athId) : undefined) ??
            normalizePosition(row.athlete?.position?.abbreviation);
          if (exactPos) {
            const bucket = defByPos[exactPos] ?? {
              min: 0,
              totals: emptyStatTotals(),
            };
            bucket.min += min;
            bucket.totals.PTS += pts;
            bucket.totals.REB += reb;
            bucket.totals.AST += ast;
            bucket.totals["3PM"] += tpm;
            bucket.totals.PRA += pra;
            bucket.totals.STL += stl;
            bucket.totals.BLK += blk;
            bucket.totals["STL+BLK"] += stocks;
            defByPos[exactPos] = bucket;
          }
        }
      }

      const gamePoss = teamFga + 0.44 * teamFta - teamOreb + teamTo;
      if (gamePoss > 60) {
        const pAcc = paceAcc.get(offenseAbbr) ?? { games: 0, poss: 0 };
        pAcc.games += 1;
        pAcc.poss += gamePoss;
        paceAcc.set(offenseAbbr, pAcc);
      }
    }
  }

  // 4. Compute averages and 1..30 ranks (1 = toughest/lowest allowed, 30 = softest/highest allowed)
  const allTeamAbbrs = Array.from(overallAcc.keys());
  const overallAvg = new Map<string, Record<StatKey, number>>();
  const posPer36 = new Map<
    string,
    Partial<Record<NbaPosition, Record<StatKey, number>>>
  >();

  for (const abbr of allTeamAbbrs) {
    const ov = overallAcc.get(abbr)!;
    const g = Math.max(1, ov.games);
    const avgs = emptyStatTotals();
    for (const st of STATS) {
      avgs[st] = Number((ov.totals[st] / g).toFixed(1));
    }
    overallAvg.set(abbr, avgs);

    const pBuckets = posAcc.get(abbr) ?? {};
    const pRates: Partial<Record<NbaPosition, Record<StatKey, number>>> = {};
    for (const pos of POSITIONS) {
      const b = pBuckets[pos];
      if (!b || b.min < 36) continue;
      const rates = emptyStatTotals();
      for (const st of STATS) {
        rates[st] = Number(((b.totals[st] / b.min) * 36).toFixed(1));
      }
      pRates[pos] = rates;
    }
    posPer36.set(abbr, pRates);
  }

  // Rank helper: ascending order (rank 1 = lowest allowed = toughest defense)
  function computeRanks(
    entries: Array<{ abbr: string; val: number }>,
  ): Map<string, MatchupStatRank> {
    const sorted = [...entries].sort((a, b) => a.val - b.val);
    const out = new Map<string, MatchupStatRank>();
    sorted.forEach((item, idx) => {
      out.set(item.abbr, { rank: idx + 1, allowed: item.val });
    });
    return out;
  }

  const overallRankMaps: Record<StatKey, Map<string, MatchupStatRank>> =
    {} as Record<StatKey, Map<string, MatchupStatRank>>;
  for (const st of STATS) {
    overallRankMaps[st] = computeRanks(
      allTeamAbbrs.map((abbr) => ({
        abbr,
        val: overallAvg.get(abbr)![st],
      })),
    );
  }

  const posRankMaps: Record<
    NbaPosition,
    Record<StatKey, Map<string, MatchupStatRank>>
  > = {} as Record<NbaPosition, Record<StatKey, Map<string, MatchupStatRank>>>;

  for (const pos of POSITIONS) {
    posRankMaps[pos] = {} as Record<StatKey, Map<string, MatchupStatRank>>;
    for (const st of STATS) {
      const valid = allTeamAbbrs
        .map((abbr) => {
          const val = posPer36.get(abbr)?.[pos]?.[st];
          return typeof val === "number" ? { abbr, val } : null;
        })
        .filter((x): x is { abbr: string; val: number } => x !== null);
      posRankMaps[pos][st] = computeRanks(valid);
    }
  }

  // Pace rank: descending (rank 1 = fastest pace / highest possessions per game)
  const paceRankMap = new Map<string, { pace: number; paceRank: number }>();
  const paceEntries = allTeamAbbrs
    .map((abbr) => {
      const p = paceAcc.get(abbr);
      if (!p || p.games === 0) return null;
      return { abbr, pace: Number((p.poss / p.games).toFixed(1)) };
    })
    .filter((x): x is { abbr: string; pace: number } => x !== null)
    .sort((a, b) => b.pace - a.pace);
  paceEntries.forEach((item, idx) => {
    paceRankMap.set(item.abbr, { pace: item.pace, paceRank: idx + 1 });
  });

  const teams: Record<string, TeamDefenseProfile> = {};
  for (const abbr of allTeamAbbrs) {
    const overall = {} as Record<StatKey, MatchupStatRank>;
    for (const st of STATS) {
      overall[st] = overallRankMaps[st].get(abbr) ?? { rank: 15, allowed: 0 };
    }

    const byPosition: Partial<
      Record<NbaPosition, Record<StatKey, MatchupStatRank>>
    > = {};
    for (const pos of POSITIONS) {
      const sample = posRankMaps[pos].PTS.get(abbr);
      if (!sample) continue;
      const posObj = {} as Record<StatKey, MatchupStatRank>;
      for (const st of STATS) {
        posObj[st] = posRankMaps[pos][st].get(abbr) ?? { rank: 15, allowed: 0 };
      }
      byPosition[pos] = posObj;
    }

    const paceInfo = paceRankMap.get(abbr);
    teams[abbr] = {
      teamAbbr: abbr,
      games: overallAcc.get(abbr)!.games,
      ...(paceInfo ? { pace: paceInfo.pace, paceRank: paceInfo.paceRank } : {}),
      overall,
      byPosition,
    };
  }

  const payload: NbaDefenseResponse = {
    cacheDate,
    windowDays,
    gamesAnalyzed,
    teams,
    generatedAt: new Date().toISOString(),
  };

  // Persist to Supabase cache if configured (non-fatal)
  if (Object.keys(teams).length >= 20) {
    await saveCachedDefense(payload);
  }

  return payload;
}

export default async function handler(
  _req: IncomingMessage,
  res: ServerResponse,
) {
  try {
    const payload = await buildNbaDefensePayload(15);
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=43200, stale-while-revalidate=86400",
    );
    res.end(JSON.stringify(payload));
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error:
          err instanceof Error
            ? err.message
            : "Failed to compute NBA defense rankings",
      }),
    );
  }
}
