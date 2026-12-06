import type { IncomingMessage, ServerResponse } from "node:http";

const ESPN_HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; DaciasDisciplesNBA/1.0)",
  Accept: "application/json",
};

function teamLogoUrl(abbr: string): string {
  const norm = abbr.toLowerCase();
  return `https://a.espncdn.com/i/teamlogos/nba/500/${norm}.png`;
}

function playerHeadshotUrl(id: string): string {
  return `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`;
}

function formatTodayYyyymmdd(): string {
  // Use US Central time so late-night NBA slates stay on the right game day
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "12";
  const d = parts.find((p) => p.type === "day")?.value ?? "06";
  return `${y}${m}${d}`;
}

async function fetchJson<T>(
  url: string,
  timeoutMs = 8000,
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

function parseMadeFromSplit(raw: string | undefined): number {
  if (!raw) return 0;
  const first = String(raw).split("-")[0];
  const n = Number.parseFloat(first);
  return Number.isFinite(n) ? n : 0;
}

function parseNum(raw: string | undefined): number {
  if (!raw) return 0;
  const n = Number.parseFloat(String(raw));
  return Number.isFinite(n) ? n : 0;
}

function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\b(jr|sr|ii|iii|iv)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

interface EspnGamelogResponse {
  labels?: string[];
  names?: string[];
  events?: Record<
    string,
    {
      id?: string;
      gameDate?: string;
      atVs?: string;
      opponent?: { abbreviation?: string; logo?: string };
      gameResult?: string;
      score?: string;
    }
  >;
  seasonTypes?: Array<{
    displayName?: string;
    categories?: Array<{
      events?: Array<{
        eventId?: string;
        stats?: string[];
      }>;
    }>;
  }>;
}

function parseYyyymmddToUtcMs(yyyymmdd: string): number {
  const y = Number(yyyymmdd.slice(0, 4));
  const m = Number(yyyymmdd.slice(4, 6));
  const d = Number(yyyymmdd.slice(6, 8));
  return Date.UTC(y, m - 1, d);
}

function extractLast10Logs(
  gl: EspnGamelogResponse | null,
  slateDateYyyymmdd: string,
) {
  const rawCols = Array.isArray(gl?.labels) && gl.labels.length > 0
    ? gl.labels
    : gl?.names;
  if (!gl || !Array.isArray(rawCols) || !Array.isArray(gl.seasonTypes)) {
    return [];
  }

  const cols = rawCols.map((n) => n.toUpperCase());
  const iMin = cols.findIndex((n) => n === "MIN" || n === "MINUTES");
  const iPts = cols.findIndex((n) => n === "PTS" || n === "POINTS");
  const iReb = cols.findIndex((n) => n === "REB" || n === "TOTALREBOUNDS");
  const iAst = cols.findIndex((n) => n === "AST" || n === "ASSISTS");
  const iStl = cols.findIndex((n) => n === "STL" || n === "STEALS");
  const iBlk = cols.findIndex((n) => n === "BLK" || n === "BLOCKS");
  const i3pt = cols.findIndex(
    (n) =>
      n === "3PT" ||
      n === "3PM-A" ||
      n === "3PM" ||
      n === "THREEPOINTFIELDGOALSMADE-THREEPOINTFIELDGOALSATTEMPTED",
  );

  if (iPts === -1 || iReb === -1 || iAst === -1) return [];

  const slateMs = parseYyyymmddToUtcMs(slateDateYyyymmdd);
  const DAY_MS = 24 * 60 * 60 * 1000;
  const maxLogAgeMs = 60 * DAY_MS; // exclude prior season / stale logs
  const maxInactiveMs = 21 * DAY_MS; // player must have played within last 3 weeks

  const eventsMeta = gl.events ?? {};
  const rawLogs: Array<{
    gameId: string;
    date: string;
    opponent: string;
    opponentLogo: string;
    isHome: boolean;
    result: string;
    min: number;
    pts: number;
    reb: number;
    ast: number;
    tpm: number;
    pra: number;
    stl: number;
    blk: number;
    stocks: number;
  }> = [];

  for (const st of gl.seasonTypes) {
    for (const cat of st.categories ?? []) {
      for (const ev of cat.events ?? []) {
        const stats = ev.stats;
        if (!Array.isArray(stats) || !ev.eventId) continue;

        const min = iMin >= 0 ? parseNum(stats[iMin]) : 0;
        if (min <= 0) continue; // skip DNPs

        const meta = eventsMeta[ev.eventId];
        const dateStr = meta?.gameDate ? meta.gameDate.slice(0, 10) : "";
        if (!dateStr) continue;

        const gameMs = Date.parse(`${dateStr}T00:00:00Z`);
        if (!Number.isFinite(gameMs)) continue;
        // Skip games older than 60 days or strictly after the requested slate date
        if (slateMs - gameMs > maxLogAgeMs || gameMs - slateMs > DAY_MS) {
          continue;
        }

        const pts = parseNum(stats[iPts]);
        const reb = parseNum(stats[iReb]);
        const ast = parseNum(stats[iAst]);
        const stl = iStl >= 0 ? parseNum(stats[iStl]) : 0;
        const blk = iBlk >= 0 ? parseNum(stats[iBlk]) : 0;
        const tpm = i3pt >= 0 ? parseMadeFromSplit(stats[i3pt]) : 0;
        const oppAbbr = meta?.opponent?.abbreviation ?? "OPP";

        rawLogs.push({
          gameId: ev.eventId,
          date: dateStr,
          opponent: oppAbbr,
          opponentLogo: meta?.opponent?.logo || teamLogoUrl(oppAbbr),
          isHome: meta?.atVs === "vs",
          result: [meta?.gameResult, meta?.score].filter(Boolean).join(" "),
          min,
          pts,
          reb,
          ast,
          tpm,
          pra: pts + reb + ast,
          stl,
          blk,
          stocks: stl + blk,
        });
      }
    }
  }

  // Sort newest first and take up to 10 games
  rawLogs.sort((a, b) => b.date.localeCompare(a.date));
  const recent = rawLogs.slice(0, 10);
  if (recent.length === 0) return [];

  // Require the player's most recent game to be within the last 21 days
  const newestMs = Date.parse(`${recent[0].date}T00:00:00Z`);
  if (!Number.isFinite(newestMs) || slateMs - newestMs > maxInactiveMs) {
    return [];
  }

  return recent;
}

type BookStatKey =
  | "PTS"
  | "REB"
  | "AST"
  | "3PM"
  | "PRA"
  | "STL"
  | "BLK"
  | "STL+BLK";

interface OddsEventPayload {
  bookmakers?: Array<{
    key?: string;
    link?: string;
    sid?: string;
    markets?: Array<{
      key?: string;
      link?: string;
      sid?: string;
      outcomes?: Array<{
        name?: string;
        description?: string;
        point?: number;
        line_type?: string;
        link?: string;
        bet_link?: string;
        sid?: string;
      }>;
    }>;
  }>;
}

interface BookDeepLink {
  url?: string;
  sid?: string;
  marketSid?: string;
}

interface StatBookLinks {
  over?: { draftkings?: BookDeepLink; fanduel?: BookDeepLink };
  under?: { draftkings?: BookDeepLink; fanduel?: BookDeepLink };
}

interface PlayerOddsEntry {
  lines: Partial<Record<BookStatKey, number>>;
  links: Partial<Record<BookStatKey, StatBookLinks>>;
}

const MARKET_KEY_MAP: Record<string, BookStatKey> = {
  player_points: "PTS",
  player_rebounds: "REB",
  player_assists: "AST",
  player_threes: "3PM",
  player_points_rebounds_assists: "PRA",
  player_steals: "STL",
  player_blocks: "BLK",
  player_blocks_steals: "STL+BLK",
};

const REQUESTED_MARKETS =
  "player_points,player_rebounds,player_assists,player_threes,player_points_rebounds_assists,player_steals,player_blocks,player_blocks_steals";

function mergeEventOddsIntoMap(
  odds: OddsEventPayload | null,
  map: Map<string, PlayerOddsEntry>,
) {
  if (!odds?.bookmakers?.length) return;

  const preferredOrder = [
    "draftkings",
    "fanduel",
    "betmgm",
    "caesars",
    "prizepicks",
    "underdog",
  ];
  const sortedBooks = [...odds.bookmakers].sort((a, b) => {
    const ia = preferredOrder.indexOf((a.key ?? "").toLowerCase());
    const ib = preferredOrder.indexOf((b.key ?? "").toLowerCase());
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  for (const book of sortedBooks) {
    const bookKey = (book.key ?? "").toLowerCase();
    for (const market of book.markets ?? []) {
      const stat = market.key ? MARKET_KEY_MAP[market.key] : undefined;
      if (!stat) continue;

      for (const out of market.outcomes ?? []) {
        // Ignore alternate/milestone ladder lines when line_type is provided
        if (out.line_type && out.line_type !== "main") continue;
        if (!out.description || typeof out.point !== "number") continue;

        const dir =
          out.name === "Over"
            ? "over"
            : out.name === "Under"
              ? "under"
              : null;
        if (!dir) continue;

        const norm = normalizeName(out.description);
        const cur: PlayerOddsEntry = map.get(norm) ?? {
          lines: {},
          links: {},
        };

        if (dir === "over" && cur.lines[stat] === undefined) {
          cur.lines[stat] = out.point;
        }

        if (bookKey === "draftkings" || bookKey === "fanduel") {
          const url = out.link || out.bet_link || market.link || book.link;
          const sid = out.sid;
          const marketSid = market.sid;
          if (url || sid) {
            const statLinks = cur.links[stat] ?? {};
            const dirLinks = statLinks[dir] ?? {};
            if (!dirLinks[bookKey]) {
              dirLinks[bookKey] = {
                ...(url ? { url } : {}),
                ...(sid ? { sid } : {}),
                ...(marketSid ? { marketSid } : {}),
              };
              statLinks[dir] = dirLinks;
              cur.links[stat] = statLinks;
            }
          }
        }

        map.set(norm, cur);
      }
    }
  }
}

async function fetchPropLineOdds(
  apiKey: string,
  slateTeamNames: Set<string>,
): Promise<Map<string, PlayerOddsEntry>> {
  const map = new Map<string, PlayerOddsEntry>();
  const headers = { "X-API-Key": apiKey };

  const rawEvents = await fetchJson<
    | Array<{ id: string; home_team?: string; away_team?: string }>
    | { events?: Array<{ id: string; home_team?: string; away_team?: string }> }
  >("https://api.prop-line.com/v1/sports/basketball_nba/events", 6000, headers);

  const allEvents = Array.isArray(rawEvents)
    ? rawEvents
    : (rawEvents?.events ?? []);
  if (allEvents.length === 0) return map;

  // Match only events whose teams are on the requested slate (saves API calls)
  const matching =
    slateTeamNames.size > 0
      ? allEvents.filter(
          (ev) =>
            (ev.home_team && slateTeamNames.has(normalizeName(ev.home_team))) ||
            (ev.away_team && slateTeamNames.has(normalizeName(ev.away_team))),
        )
      : allEvents;

  const targetEvents = (matching.length > 0 ? matching : allEvents).slice(0, 15);
  const markets = REQUESTED_MARKETS;

  await mapWithConcurrency(targetEvents, 5, async (ev) => {
    const odds = await fetchJson<OddsEventPayload>(
      `https://api.prop-line.com/v1/sports/basketball_nba/events/${encodeURIComponent(ev.id)}/odds?markets=${markets}&includeLinks=true&includeSids=true`,
      7000,
      headers,
    );
    mergeEventOddsIntoMap(odds, map);
  });

  return map;
}

async function fetchTheOddsApiLines(
  apiKey: string,
): Promise<Map<string, PlayerOddsEntry>> {
  const map = new Map<string, PlayerOddsEntry>();

  const events = await fetchJson<Array<{ id: string }>>(
    `https://api.the-odds-api.com/v4/sports/basketball_nba/events?apiKey=${encodeURIComponent(apiKey)}`,
    6000,
  );
  if (!events || events.length === 0) return map;

  const markets = REQUESTED_MARKETS;

  await mapWithConcurrency(events.slice(0, 12), 4, async (ev) => {
    const odds = await fetchJson<OddsEventPayload>(
      `https://api.the-odds-api.com/v4/sports/basketball_nba/events/${ev.id}/odds?apiKey=${encodeURIComponent(apiKey)}&regions=us&markets=${markets}&oddsFormat=american&includeLinks=true&includeSids=true`,
      6000,
    );
    mergeEventOddsIntoMap(odds, map);
  });

  return map;
}

export async function buildNbaSlatePayload(
  requestedDate?: string,
  keys?: { propLineApiKey?: string; oddsApiKey?: string },
) {
  const date =
    requestedDate && /^\d{8}$/.test(requestedDate)
      ? requestedDate
      : formatTodayYyyymmdd();

  const sb = await fetchJson<{
    events?: Array<{
      id: string;
      date: string;
      shortName: string;
      status?: { type?: { shortDetail?: string; state?: "pre" | "in" | "post" } };
      competitions?: Array<{
        competitors?: Array<{
          homeAway: "home" | "away";
          score?: string;
          records?: Array<{ summary?: string }>;
          team: {
            id: string;
            abbreviation: string;
            name: string;
            displayName: string;
            logo?: string;
          };
        }>;
      }>;
    }>;
  }>(
    `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${date}`,
  );

  const games = [];
  const teamToGame = new Map<
    string,
    {
      gameId: string;
      teamAbbr: string;
      teamLogo: string;
      opponentAbbr: string;
      opponentLogo: string;
      isHome: boolean;
    }
  >();

  for (const ev of sb?.events ?? []) {
    const comp = ev.competitions?.[0];
    const homeComp = comp?.competitors?.find((c) => c.homeAway === "home");
    const awayComp = comp?.competitors?.find((c) => c.homeAway === "away");
    if (!homeComp || !awayComp) continue;

    const homeLogo =
      homeComp.team.logo || teamLogoUrl(homeComp.team.abbreviation);
    const awayLogo =
      awayComp.team.logo || teamLogoUrl(awayComp.team.abbreviation);

    games.push({
      id: ev.id,
      date: ev.date,
      shortName: ev.shortName,
      statusDetail: ev.status?.type?.shortDetail ?? "",
      state: ev.status?.type?.state ?? "pre",
      home: {
        id: homeComp.team.id,
        abbr: homeComp.team.abbreviation,
        name: homeComp.team.name,
        displayName: homeComp.team.displayName,
        logo: homeLogo,
        record: homeComp.records?.[0]?.summary ?? "",
        score: homeComp.score ?? "",
      },
      away: {
        id: awayComp.team.id,
        abbr: awayComp.team.abbreviation,
        name: awayComp.team.name,
        displayName: awayComp.team.displayName,
        logo: awayLogo,
        record: awayComp.records?.[0]?.summary ?? "",
        score: awayComp.score ?? "",
      },
    });

    teamToGame.set(homeComp.team.id, {
      gameId: ev.id,
      teamAbbr: homeComp.team.abbreviation,
      teamLogo: homeLogo,
      opponentAbbr: awayComp.team.abbreviation,
      opponentLogo: awayLogo,
      isHome: true,
    });

    teamToGame.set(awayComp.team.id, {
      gameId: ev.id,
      teamAbbr: awayComp.team.abbreviation,
      teamLogo: awayLogo,
      opponentAbbr: homeComp.team.abbreviation,
      opponentLogo: homeLogo,
      isHome: false,
    });
  }

  if (games.length === 0) {
    return {
      date,
      games: [],
      players: [],
      oddsSource: "baseline" as const,
      fetchedAt: new Date().toISOString(),
    };
  }

  const slateTeamNames = new Set<string>();
  for (const g of games) {
    slateTeamNames.add(normalizeName(g.home.displayName));
    slateTeamNames.add(normalizeName(g.away.displayName));
  }

  // Fetch team rosters + optional live odds in parallel
  const teamIds = Array.from(teamToGame.keys());
  const oddsPromise = keys?.propLineApiKey
    ? fetchPropLineOdds(keys.propLineApiKey, slateTeamNames)
    : keys?.oddsApiKey
      ? fetchTheOddsApiLines(keys.oddsApiKey)
      : Promise.resolve(new Map<string, PlayerOddsEntry>());

  const [rosters, liveOddsMap] = await Promise.all([
    mapWithConcurrency(teamIds, 10, async (teamId) => {
      const data = await fetchJson<{
        athletes?: Array<{
          id: string;
          displayName: string;
          jersey?: string;
          position?: { abbreviation?: string };
          headshot?: { href?: string };
          injuries?: Array<{ status?: string }>;
          experience?: { years?: number };
        }>;
      }>(
        `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${teamId}/roster`,
      );
      return { teamId, athletes: data?.athletes ?? [] };
    }),
    oddsPromise,
  ]);

  // Include all active (non-Out) roster players so alphabetical order never drops late-alphabet stars
  const candidates: Array<{
    id: string;
    name: string;
    position: string;
    jersey: string;
    headshot: string;
    injuryStatus: string | null;
    teamId: string;
  }> = [];

  for (const r of rosters) {
    const healthy = r.athletes.filter((a) => {
      const inj = a.injuries?.[0]?.status?.toLowerCase() ?? "";
      return inj !== "out";
    });
    for (const a of healthy) {
      candidates.push({
        id: a.id,
        name: a.displayName,
        position: a.position?.abbreviation ?? "",
        jersey: a.jersey ?? "",
        headshot: a.headshot?.href || playerHeadshotUrl(a.id),
        injuryStatus: a.injuries?.[0]?.status ?? null,
        teamId: r.teamId,
      });
    }
  }

  // Fetch L10 gamelogs concurrently
  const rawPlayers = await mapWithConcurrency(candidates, 24, async (cand) => {
    const gl = await fetchJson<EspnGamelogResponse>(
      `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${cand.id}/gamelog`,
      7000,
    );
    const logs = extractLast10Logs(gl, date);
    if (logs.length < 3) return null;

    const avgMin =
      logs.slice(0, 5).reduce((s, g) => s + g.min, 0) /
      Math.min(5, logs.length);
    if (avgMin < 14) return null; // rotation players only

    const teamMeta = teamToGame.get(cand.teamId);
    if (!teamMeta) return null;

    const oddsEntry = liveOddsMap.get(normalizeName(cand.name));
    const hasLinks =
      oddsEntry && Object.keys(oddsEntry.links).length > 0;

    return {
      id: cand.id,
      name: cand.name,
      position: cand.position,
      jersey: cand.jersey,
      headshot: cand.headshot,
      teamId: cand.teamId,
      teamAbbr: teamMeta.teamAbbr,
      teamLogo: teamMeta.teamLogo,
      gameId: teamMeta.gameId,
      opponentAbbr: teamMeta.opponentAbbr,
      opponentLogo: teamMeta.opponentLogo,
      isHome: teamMeta.isHome,
      injuryStatus: cand.injuryStatus,
      avgMin: Number(avgMin.toFixed(1)),
      logs,
      ...(oddsEntry ? { bookLines: oddsEntry.lines } : {}),
      ...(hasLinks ? { bookLinks: oddsEntry.links } : {}),
    };
  });

  const players = rawPlayers.filter(
    (p): p is NonNullable<typeof p> => p !== null,
  );

  return {
    date,
    games,
    players,
    oddsSource: liveOddsMap.size > 0 ? ("live" as const) : ("baseline" as const),
    fetchedAt: new Date().toISOString(),
  };
}

export default async function handler(
  req: IncomingMessage & { url?: string },
  res: ServerResponse,
) {
  try {
    const url = new URL(req.url ?? "/api/nba/slate", "http://localhost");
    const dateParam = url.searchParams.get("date") ?? undefined;
    const payload = await buildNbaSlatePayload(dateParam, {
      propLineApiKey: process.env.PROPLINE_API_KEY,
      oddsApiKey: process.env.ODDS_API_KEY,
    });

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=900, stale-while-revalidate=1800",
    );
    res.end(JSON.stringify(payload));
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Failed to load NBA slate",
      }),
    );
  }
}
