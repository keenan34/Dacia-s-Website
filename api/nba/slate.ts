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
      team?: { abbreviation?: string };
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
  excludeGameIds: Set<string>,
  opponentAbbrForH2h?: string,
  currentTeamAbbr?: string,
) {
  const rawCols = Array.isArray(gl?.labels) && gl.labels.length > 0
    ? gl.labels
    : gl?.names;
  if (!gl || !Array.isArray(rawCols) || !Array.isArray(gl.seasonTypes)) {
    return { recent: [], h2h: [], daysSinceLastGame: 999, recentTrade: undefined };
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

  if (iPts === -1 || iReb === -1 || iAst === -1) {
    return { recent: [], h2h: [], daysSinceLastGame: 999, recentTrade: undefined };
  }

  const slateMs = parseYyyymmddToUtcMs(slateDateYyyymmdd);
  const DAY_MS = 24 * 60 * 60 * 1000;
  const maxLogAgeMs = 75 * DAY_MS; // exclude prior season / stale logs for L10
  const maxH2hAgeMs = 180 * DAY_MS; // current season H2H window
  const maxInactiveMs = 45 * DAY_MS; // allow returning stars (up to 45d off) while excluding season-long inactive players

  const eventsMeta = gl.events ?? {};
  type LogRow = {
    gameId: string;
    date: string;
    teamAbbr?: string;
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
  };
  const rawLogs: LogRow[] = [];
  const h2hLogs: LogRow[] = [];

  for (const st of gl.seasonTypes) {
    for (const cat of st.categories ?? []) {
      for (const ev of cat.events ?? []) {
        const stats = ev.stats;
        if (!Array.isArray(stats) || !ev.eventId) continue;
        // Keep the requested slate's own game out of pre-game L10 logs
        if (excludeGameIds.has(String(ev.eventId))) continue;

        const min = iMin >= 0 ? parseNum(stats[iMin]) : 0;
        if (min <= 0) continue; // skip DNPs

        const meta = eventsMeta[ev.eventId];
        const dateStr = meta?.gameDate ? meta.gameDate.slice(0, 10) : "";
        if (!dateStr) continue;

        const gameMs = Date.parse(`${dateStr}T00:00:00Z`);
        if (!Number.isFinite(gameMs)) continue;
        if (gameMs - slateMs > DAY_MS) continue;

        const ageMs = slateMs - gameMs;
        const oppAbbr = meta?.opponent?.abbreviation ?? "OPP";
        const isH2hMatch =
          Boolean(opponentAbbrForH2h) &&
          oppAbbr.toUpperCase() === opponentAbbrForH2h?.toUpperCase() &&
          ageMs <= maxH2hAgeMs;

        if (ageMs > maxLogAgeMs && !isH2hMatch) {
          continue;
        }

        const pts = parseNum(stats[iPts]);
        const reb = parseNum(stats[iReb]);
        const ast = parseNum(stats[iAst]);
        const stl = iStl >= 0 ? parseNum(stats[iStl]) : 0;
        const blk = iBlk >= 0 ? parseNum(stats[iBlk]) : 0;
        const tpm = i3pt >= 0 ? parseMadeFromSplit(stats[i3pt]) : 0;

        const row: LogRow = {
          gameId: ev.eventId,
          date: dateStr,
          ...(meta?.team?.abbreviation
            ? { teamAbbr: meta.team.abbreviation.toUpperCase() }
            : {}),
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
        };

        if (ageMs <= maxLogAgeMs) rawLogs.push(row);
        if (isH2hMatch) h2hLogs.push(row);
      }
    }
  }

  // Sort newest first and take up to 10 games
  rawLogs.sort((a, b) => b.date.localeCompare(a.date));
  const recentRaw = rawLogs.slice(0, 10);
  if (recentRaw.length === 0) {
    return { recent: [], h2h: [], daysSinceLastGame: 999, recentTrade: undefined };
  }

  // Require the player's most recent game to be within the last 45 days (catches returning stars without prior-season ghosts)
  const newestMs = Date.parse(`${recentRaw[0].date}T00:00:00Z`);
  if (!Number.isFinite(newestMs) || slateMs - newestMs > maxInactiveMs) {
    return { recent: [], h2h: [], daysSinceLastGame: 999, recentTrade: undefined };
  }

  // Detect recent trade / new team addition by comparing gamelog team abbreviations vs current roster team
  let recentTrade: { prevTeamAbbr: string; gamesWithNewTeam: number } | undefined;
  const curTeam = currentTeamAbbr?.toUpperCase();
  if (curTeam) {
    let gamesWithNewTeam = 0;
    let prevTeamAbbr: string | undefined;
    for (const g of recentRaw) {
      if (!g.teamAbbr) continue;
      if (g.teamAbbr === curTeam) {
        if (!prevTeamAbbr) gamesWithNewTeam += 1;
      } else {
        prevTeamAbbr = g.teamAbbr;
        break;
      }
    }
    if (prevTeamAbbr && gamesWithNewTeam <= 5) {
      recentTrade = { prevTeamAbbr, gamesWithNewTeam };
    }
  }

  const stripTeam = ({ teamAbbr: _t, ...rest }: LogRow) => rest;
  const recent = recentRaw.map(stripTeam);

  const daysSinceLastGame = Math.max(
    0,
    Math.round((slateMs - newestMs) / DAY_MS),
  );
  h2hLogs.sort((a, b) => b.date.localeCompare(a.date));
  return {
    recent,
    h2h: h2hLogs.slice(0, 6).map(stripTeam),
    daysSinceLastGame,
    recentTrade,
  };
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
  "player_points,player_rebounds,player_assists,player_threes,player_points_rebounds_assists,player_steals,player_blocks";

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

interface FanDuelLegMatch {
  marketId: string;
  selectionId: string;
  line: number;
  odds?: number;
  isStateOnly: boolean;
}

interface DraftKingsLegMatch {
  eventId: string;
  outcomeId: string;
  line: number;
  odds?: number;
}

function parseAmericanOdds(raw: unknown): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw) && raw !== 0) {
    return Math.round(raw);
  }
  if (typeof raw === "string") {
    const cleaned = raw.replace(/\u2212/g, "-").trim();
    if (/^even$/i.test(cleaned)) return 100;
    const n = Number.parseInt(cleaned, 10);
    if (Number.isFinite(n) && n !== 0) return n;
  }
  return undefined;
}

interface BookLegMatches {
  fanduel?: FanDuelLegMatch;
  draftkings?: DraftKingsLegMatch;
}

type StatBookMatches = {
  over?: BookLegMatches;
  under?: BookLegMatches;
};

interface FanDuelRawMarket {
  marketId?: string;
  marketName?: string;
  marketType?: string;
  eventId?: number | string;
  associatedMarkets?: Array<{ externalMarketId?: string }>;
  runners?: Array<{
    selectionId?: number | string;
    runnerName?: string;
    handicap?: number;
    winRunnerOdds?: {
      americanDisplayOdds?: { americanOddsInt?: number; americanOdds?: number };
    };
  }>;
}

const FD_MARKET_ID_RE = /^\d+\.\d+$/;
const FD_SELECTION_ID_RE = /^\d+$/;
const FD_APP_KEY = "FhMFpcPWXMeyZxOx";

function classifyFanDuelStat(market: FanDuelRawMarket): BookStatKey | null {
  const name = market.marketName ?? "";
  const type = market.marketType ?? "";
  if (/1st|2nd|3rd|4th|quarter|qtr|half|alt/i.test(name)) return null;
  if (/QUARTER|HALF|ALT/i.test(type)) return null;

  if (/_TOTAL_POINTS_\+_REB_\+_AST$/i.test(type) || /-\s*Pts \+ Reb \+ Ast$/i.test(name)) {
    return "PRA";
  }
  if (/_TOTAL_POINTS$/i.test(type) || /-\s*Points$/i.test(name)) return "PTS";
  if (/_TOTAL_REBOUNDS$/i.test(type) || /-\s*Rebounds$/i.test(name)) return "REB";
  if (/_TOTAL_ASSISTS$/i.test(type) || /-\s*Assists$/i.test(name)) return "AST";
  if (
    /_TOTAL_MADE_3_POINT_FIELD_GOALS$/i.test(type) ||
    /-\s*Made Threes$/i.test(name)
  ) {
    return "3PM";
  }
  if (/_TOTAL_STEALS_\+_BLOCKS$/i.test(type) || /-\s*Steals \+ Blocks$/i.test(name)) {
    return "STL+BLK";
  }
  if (/_TOTAL_STEALS$/i.test(type) || /-\s*Steals$/i.test(name)) return "STL";
  if (/_TOTAL_BLOCKS$/i.test(type) || /-\s*Blocks$/i.test(name)) return "BLK";
  return null;
}

function resolveFanDuelMarketId(market: FanDuelRawMarket): {
  marketId: string;
  isStateOnly: boolean;
} | null {
  const shared = (market.associatedMarkets ?? [])
    .map((a) => String(a.externalMarketId ?? ""))
    .find((id) => id.startsWith("42.") && FD_MARKET_ID_RE.test(id));
  if (shared) return { marketId: shared, isStateOnly: false };

  const rawId = String(market.marketId ?? "");
  if (FD_MARKET_ID_RE.test(rawId)) {
    return { marketId: rawId, isStateOnly: !rawId.startsWith("42.") };
  }
  return null;
}

function extractFanDuelEventIdFromUrl(url: string | undefined): string | null {
  if (!url) return null;
  const m = url.match(/-(\d{6,12})(?:$|[/?#])/);
  return m ? m[1] : null;
}

async function fetchFanDuelBookMatches(
  seedEventIds: Set<string>,
): Promise<Map<string, Partial<Record<BookStatKey, StatBookMatches>>>> {
  const result = new Map<string, Partial<Record<BookStatKey, StatBookMatches>>>();
  const eventIds = new Set(seedEventIds);

  // Fallback discovery via FanDuel's public NBA custom page if PropLine didn't seed event IDs
  if (eventIds.size === 0) {
    const cmp = await fetchJson<{
      attachments?: { events?: Record<string, { eventId?: number | string }> };
    }>(
      `https://sbapi.il.sportsbook.fanduel.com/api/content-managed-page?page=CUSTOM&customPageId=nba&_ak=${FD_APP_KEY}`,
      6000,
    );
    for (const ev of Object.values(cmp?.attachments?.events ?? {})) {
      if (ev?.eventId) eventIds.add(String(ev.eventId));
    }
  }

  const targetIds = Array.from(eventIds).slice(0, 14);
  if (targetIds.length === 0) return result;

  const tabs = [
    "player-points",
    "player-rebounds",
    "player-assists",
    "player-threes",
    "player-combos",
    "player-defense",
  ];

  const tasks: Array<{ eventId: string; tab: string }> = [];
  for (const eventId of targetIds) {
    for (const tab of tabs) {
      tasks.push({ eventId, tab });
    }
  }

  await mapWithConcurrency(tasks, 14, async ({ eventId, tab }) => {
    const page = await fetchJson<{
      attachments?: { markets?: Record<string, FanDuelRawMarket> };
    }>(
      `https://sbapi.il.sportsbook.fanduel.com/api/event-page?eventId=${encodeURIComponent(eventId)}&_ak=${FD_APP_KEY}&tab=${tab}`,
      6000,
    );

    for (const market of Object.values(page?.attachments?.markets ?? {})) {
      const stat = classifyFanDuelStat(market);
      if (!stat) continue;

      const resolved = resolveFanDuelMarketId(market);
      if (!resolved) continue;

      const runners = market.runners ?? [];
      if (runners.length !== 2) continue;

      for (const runner of runners) {
        const rName = runner.runnerName ?? "";
        const selId = String(runner.selectionId ?? "");
        if (!FD_SELECTION_ID_RE.test(selId)) continue;

        const dirMatch = rName.match(/^(.+?)\s+(Over|Under)(?:\s+([\d.]+))?$/i);
        if (!dirMatch) continue;

        const direction =
          dirMatch[2].toLowerCase() === "over" ? "over" : "under";
        const line =
          typeof runner.handicap === "number" && Number.isFinite(runner.handicap)
            ? runner.handicap
            : dirMatch[3]
              ? Number.parseFloat(dirMatch[3])
              : Number.NaN;
        if (!Number.isFinite(line) || line <= 0) continue;

        const normPlayer = normalizeName(dirMatch[1]);
        if (!normPlayer) continue;

        const byStat = result.get(normPlayer) ?? {};
        const byDir = byStat[stat] ?? {};
        const existing = byDir[direction]?.fanduel;

        if (!existing || (existing.isStateOnly && !resolved.isStateOnly)) {
          const odds = parseAmericanOdds(
            runner.winRunnerOdds?.americanDisplayOdds?.americanOddsInt ??
              runner.winRunnerOdds?.americanDisplayOdds?.americanOdds,
          );
          byDir[direction] = {
            ...byDir[direction],
            fanduel: {
              marketId: resolved.marketId,
              selectionId: selId,
              line,
              ...(odds !== undefined ? { odds } : {}),
              isStateOnly: resolved.isStateOnly,
            },
          };
          byStat[stat] = byDir;
          result.set(normPlayer, byStat);
        }
      }
    }
  });

  return result;
}

const DK_SUBCAT_TO_STAT: Record<string, BookStatKey> = {
  "12488": "PTS",
  "12492": "REB",
  "12495": "AST",
  "12497": "3PM",
  "5001": "PRA",
  "13508": "STL",
  "13780": "BLK",
  "13781": "STL+BLK",
};

async function fetchDraftKingsBookMatches(): Promise<
  Map<string, Partial<Record<BookStatKey, StatBookMatches>>>
> {
  const result = new Map<string, Partial<Record<BookStatKey, StatBookMatches>>>();

  const url =
    "https://sportsbook-nash.draftkings.com/sites/US-IL-SB/api/sportscontent/controldata/league/leagueSubcategory/v1/markets" +
    "?isBatchable=false&templateVars=42648" +
    "&eventsQuery=%24filter%3DleagueId%20eq%20%2742648%27" +
    "&marketsQuery=%24filter%3DclientMetadata%2FsubCategoryId%20in%20%28%2712488%27%2C%2712492%27%2C%2712495%27%2C%2712497%27%2C%275001%27%2C%2713508%27%2C%2713780%27%2C%2713781%27%29" +
    "&include=Events&entity=events";

  const payload = await fetchJson<{
    markets?: Array<{
      id?: string;
      eventId?: string;
      name?: string;
      subcategoryId?: string | number;
      marketType?: { name?: string };
    }>;
    selections?: Array<{
      id?: string;
      marketId?: string;
      label?: string;
      outcomeType?: string;
      points?: number;
      displayOdds?: { american?: string | number };
      tags?: string[];
      participants?: Array<{ name?: string; type?: string }>;
    }>;
  }>(url, 7000);

  if (!payload?.markets?.length || !payload?.selections?.length) return result;

  const marketById = new Map<string, { eventId: string; stat: BookStatKey }>();
  for (const m of payload.markets) {
    if (!m.id || !m.eventId) continue;
    const stat = DK_SUBCAT_TO_STAT[String(m.subcategoryId ?? "")];
    if (!stat) continue;
    marketById.set(m.id, { eventId: String(m.eventId), stat });
  }

  for (const sel of payload.selections) {
    if (!sel.id || !sel.marketId) continue;
    const mInfo = marketById.get(sel.marketId);
    if (!mInfo) continue;

    const line = sel.points;
    if (typeof line !== "number" || !Number.isFinite(line) || line <= 0) {
      continue;
    }

    const dirRaw = (sel.outcomeType ?? sel.label ?? "").toLowerCase();
    const direction =
      dirRaw === "over" ? "over" : dirRaw === "under" ? "under" : null;
    if (!direction) continue;

    const playerName = sel.participants?.find((p) => p.name)?.name ?? "";
    const normPlayer = normalizeName(playerName);
    if (!normPlayer) continue;

    const isMain = Array.isArray(sel.tags) && sel.tags.includes("MainPointLine");
    const byStat = result.get(normPlayer) ?? {};
    const byDir = byStat[mInfo.stat] ?? {};
    const existing = byDir[direction]?.draftkings;

    if (!existing || isMain) {
      const odds = parseAmericanOdds(sel.displayOdds?.american);
      byDir[direction] = {
        ...byDir[direction],
        draftkings: {
          eventId: mInfo.eventId,
          outcomeId: sel.id,
          line,
          ...(odds !== undefined ? { odds } : {}),
        },
      };
      byStat[mInfo.stat] = byDir;
      result.set(normPlayer, byStat);
    }
  }

  return result;
}

interface TodayGameResult {
  didNotPlay: boolean;
  min: number;
  pts: number;
  reb: number;
  ast: number;
  tpm: number;
  pra: number;
  stl: number;
  blk: number;
  stocks: number;
}

async function fetchFinalBoxScores(
  finalGameIds: string[],
): Promise<Map<string, TodayGameResult>> {
  const map = new Map<string, TodayGameResult>();
  if (finalGameIds.length === 0) return map;

  await mapWithConcurrency(finalGameIds, 8, async (gameId) => {
    const summary = await fetchJson<{
      boxscore?: {
        players?: Array<{
          statistics?: Array<{
            labels?: string[];
            athletes?: Array<{
              didNotPlay?: boolean;
              athlete?: { id?: string };
              stats?: string[];
            }>;
          }>;
        }>;
      };
    }>(
      `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${encodeURIComponent(gameId)}`,
      7000,
    );

    for (const teamBlock of summary?.boxscore?.players ?? []) {
      const group = teamBlock.statistics?.[0];
      const labels = (group?.labels ?? []).map((l) => l.toUpperCase());
      if (labels.length === 0) continue;

      const iMin = labels.indexOf("MIN");
      const iPts = labels.indexOf("PTS");
      const iReb = labels.indexOf("REB");
      const iAst = labels.indexOf("AST");
      const i3pt = labels.indexOf("3PT");
      const iStl = labels.indexOf("STL");
      const iBlk = labels.indexOf("BLK");

      for (const row of group?.athletes ?? []) {
        const athId = row.athlete?.id;
        if (!athId) continue;

        const stats = row.stats ?? [];
        const min = iMin >= 0 ? parseNum(stats[iMin]) : 0;
        if (row.didNotPlay || stats.length === 0 || min <= 0) {
          map.set(athId, {
            didNotPlay: true,
            min: 0,
            pts: 0,
            reb: 0,
            ast: 0,
            tpm: 0,
            pra: 0,
            stl: 0,
            blk: 0,
            stocks: 0,
          });
          continue;
        }

        const pts = iPts >= 0 ? parseNum(stats[iPts]) : 0;
        const reb = iReb >= 0 ? parseNum(stats[iReb]) : 0;
        const ast = iAst >= 0 ? parseNum(stats[iAst]) : 0;
        const tpm = i3pt >= 0 ? parseMadeFromSplit(stats[i3pt]) : 0;
        const stl = iStl >= 0 ? parseNum(stats[iStl]) : 0;
        const blk = iBlk >= 0 ? parseNum(stats[iBlk]) : 0;

        map.set(athId, {
          didNotPlay: false,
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
  });

  return map;
}

type PregameSnapshotMap = Record<string, Partial<Record<BookStatKey, number>>>;
type PregameOddsMap = Record<
  string,
  Partial<Record<BookStatKey, { over?: number; under?: number }>>
>;

interface SupabasePregameSnapshot {
  lines: PregameSnapshotMap;
  odds: PregameOddsMap;
}

async function fetchSupabasePregameSnapshot(
  slateDate: string,
): Promise<SupabasePregameSnapshot> {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return { lines: {}, odds: {} };

  const rows = await fetchJson<Array<{ lines?: Record<string, unknown> }>>(
    `${url}/rest/v1/nba_pregame_lines?slate_date=eq.${encodeURIComponent(slateDate)}&select=lines`,
    4000,
    { apikey: key, Authorization: `Bearer ${key}` },
  );
  const first = rows?.[0]?.lines;
  if (!first || typeof first !== "object") return { lines: {}, odds: {} };

  const lines: PregameSnapshotMap = {};
  let odds: PregameOddsMap = {};
  for (const [k, v] of Object.entries(first)) {
    if (k === "__odds" && v && typeof v === "object") {
      odds = v as PregameOddsMap;
    } else if (v && typeof v === "object") {
      lines[k] = v as Partial<Record<BookStatKey, number>>;
    }
  }
  return { lines, odds };
}

async function saveSupabasePregameSnapshot(
  slateDate: string,
  newLines: PregameSnapshotMap,
  newOdds: PregameOddsMap,
  existing: SupabasePregameSnapshot,
): Promise<void> {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (
    !url ||
    !key ||
    (Object.keys(newLines).length === 0 && Object.keys(newOdds).length === 0)
  ) {
    return;
  }

  const mergedLines: PregameSnapshotMap = { ...existing.lines };
  let changed = false;
  for (const [playerId, stats] of Object.entries(newLines)) {
    const prev = mergedLines[playerId] ?? {};
    const next = { ...prev, ...stats };
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      mergedLines[playerId] = next;
      changed = true;
    }
  }

  const mergedOdds: PregameOddsMap = { ...existing.odds };
  for (const [playerId, stats] of Object.entries(newOdds)) {
    const prev = mergedOdds[playerId] ?? {};
    const next = { ...prev };
    for (const [statKey, dirs] of Object.entries(stats)) {
      const st = statKey as BookStatKey;
      if (!dirs) continue;
      next[st] = { ...(next[st] ?? {}), ...dirs };
    }
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      mergedOdds[playerId] = next;
      changed = true;
    }
  }
  if (!changed) return;

  const payloadLines: Record<string, unknown> = {
    ...mergedLines,
    ...(Object.keys(mergedOdds).length > 0 ? { __odds: mergedOdds } : {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    await fetch(`${url}/rest/v1/nba_pregame_lines?on_conflict=slate_date`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        slate_date: slateDate,
        lines: payloadLines,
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

function shiftYyyymmdd(yyyymmdd: string, deltaDays: number): string {
  const y = Number(yyyymmdd.slice(0, 4));
  const m = Number(yyyymmdd.slice(4, 6));
  const d = Number(yyyymmdd.slice(6, 8));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10).replace(/-/g, "");
}

function detectMinutesRestriction(
  comment: string | undefined,
  returningDaysOff: number | undefined,
  logs: Array<{ min: number }>,
): string | undefined {
  if (comment) {
    // Extract explicit minute range/cap from beat-writer blurb (e.g. "20-24 minutes", "24-minute limit")
    const rangeMatch = comment.match(
      /(\d{2}\s*(?:-|to)\s*\d{2})\s*-?\s*min/i,
    );
    const singleCapMatch = comment.match(
      /(?:around|roughly|about|capped at|limit of|up to)\s+(\d{2})\s*-?\s*min|(\d{2})-minute\s+(?:limit|restriction|cap)/i,
    );
    const hasRestrictionPhrase =
      /\b(minutes?\s*(?:restriction|limit|cap)|limited\s+minutes?|pitch\s+count|ease\s+(?:him\s+)?back|ramp(?:ing)?\s+up|will\s+be\s+limited)\b/i.test(
        comment,
      );

    if (rangeMatch && hasRestrictionPhrase) {
      return `~${rangeMatch[1].replace(/\s+/g, "")}m limit`;
    }
    if (singleCapMatch) {
      const cap = singleCapMatch[1] || singleCapMatch[2];
      return `~${cap}m limit`;
    }
    if (hasRestrictionPhrase) {
      return "Min restriction";
    }
  }

  // Returning after 2+ weeks off usually carries a minutes cap
  if (returningDaysOff !== undefined && returningDaysOff >= 14) {
    return `Likely min cap (${returningDaysOff}d off)`;
  }

  // Active ramp-up: played <=24m last game after averaging 28+m previously with an injury tag
  if (comment && logs.length >= 4 && logs[0].min <= 24) {
    const priorAvg =
      logs.slice(1, 6).reduce((s, g) => s + g.min, 0) /
      Math.min(5, logs.length - 1);
    if (priorAvg >= 28 && priorAvg - logs[0].min >= 8) {
      return `Ramp-up (${logs[0].min}m last)`;
    }
  }

  return undefined;
}

function detectGameStakes(ev: {
  season?: { type?: number; slug?: string };
  competitions?: Array<{
    notes?: Array<{ type?: string; headline?: string }>;
  }>;
}): string | undefined {
  const notes = ev.competitions?.[0]?.notes ?? [];
  for (const n of notes) {
    const headline = n.headline?.trim();
    if (
      headline &&
      /\b(nba cup|cup|play-in|playoff|conference|round|finals|semifinal|quarterfinal|championship)\b/i.test(
        headline,
      )
    ) {
      return headline;
    }
  }
  if (ev.season?.type === 3) return "NBA Playoffs";
  if (ev.season?.type === 5) return "Play-In Tournament";
  return undefined;
}

function computeProjectedMinutes(input: {
  l5AvgMin: number;
  l10AvgMin: number;
  minutesRestriction?: string;
  spreadAbs?: number;
  isB2B?: boolean;
  teammatesOutCount: number;
  teammatesReturningCount: number;
  gameStakes?: string;
  recentTrade?: { prevTeamAbbr: string; gamesWithNewTeam: number };
}): { projMin: number; projMinNote?: string } {
  const {
    l5AvgMin,
    l10AvgMin,
    minutesRestriction,
    spreadAbs,
    isB2B,
    teammatesOutCount,
    teammatesReturningCount,
    gameStakes,
    recentTrade,
  } = input;

  const base = l5AvgMin * 0.65 + l10AvgMin * 0.35;
  const reasons: string[] = [];

  if (minutesRestriction) {
    const rangeMatch = minutesRestriction.match(/(\d{2})-(\d{2})m/);
    const singleMatch = minutesRestriction.match(/~(\d{2})m/);
    let capped = Math.min(base - 4, 26);
    if (rangeMatch) {
      capped = Math.min(
        base,
        (Number(rangeMatch[1]) + Number(rangeMatch[2])) / 2,
      );
    } else if (singleMatch) {
      capped = Math.min(base, Number(singleMatch[1]));
    }
    const projMin = Number(Math.max(10, Math.min(42, capped)).toFixed(1));
    return { projMin, projMinNote: minutesRestriction };
  }

  let proj = base;

  if (gameStakes && base >= 28) {
    proj += 2.0;
    const shortStakes = /cup/i.test(gameStakes)
      ? "NBA Cup"
      : /play-in/i.test(gameStakes)
        ? "Play-In"
        : "Playoffs";
    reasons.push(`${shortStakes} +2m`);
  }

  if (typeof spreadAbs === "number" && spreadAbs >= 11) {
    proj -= 2.5;
    reasons.push("Blowout -2.5m");
  }

  if (isB2B) {
    proj -= 1.5;
    reasons.push("B2B -1.5m");
  }

  if (teammatesOutCount >= 2) {
    proj += 1.5;
    reasons.push(`${teammatesOutCount} OUT +1.5m`);
  } else if (teammatesOutCount === 1) {
    proj += 0.5;
  }

  if (teammatesReturningCount > 0) {
    proj -= 1.5;
    reasons.push("Teammate back -1.5m");
  }

  if (recentTrade && recentTrade.gamesWithNewTeam <= 2) {
    proj -= 1.5;
    reasons.push("New team -1.5m");
  }

  const projMin = Number(Math.max(10, Math.min(42, proj)).toFixed(1));
  return {
    projMin,
    ...(reasons.length > 0 ? { projMinNote: reasons.join(" · ") } : {}),
  };
}

export async function buildNbaSlatePayload(
  requestedDate?: string,
  keys?: { propLineApiKey?: string; oddsApiKey?: string },
) {
  const date =
    requestedDate && /^\d{8}$/.test(requestedDate)
      ? requestedDate
      : formatTodayYyyymmdd();
  const prevDate = shiftYyyymmdd(date, -1);

  interface EspnScoreboardResp {
    events?: Array<{
      id: string;
      date: string;
      shortName: string;
      season?: { type?: number; slug?: string };
      status?: { type?: { shortDetail?: string; state?: "pre" | "in" | "post" } };
      competitions?: Array<{
        notes?: Array<{ type?: string; headline?: string }>;
        odds?: Array<{
          details?: string;
          overUnder?: number;
          spread?: number;
        }>;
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
  }

  const [sb, prevSb] = await Promise.all([
    fetchJson<EspnScoreboardResp>(
      `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${date}`,
    ),
    fetchJson<EspnScoreboardResp>(
      `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${prevDate}`,
      5000,
    ),
  ]);

  // Teams that played yesterday are on a Back-to-Back (B2B)
  const b2bTeamIds = new Set<string>();
  for (const ev of prevSb?.events ?? []) {
    for (const c of ev.competitions?.[0]?.competitors ?? []) {
      if (c.team?.id) b2bTeamIds.add(c.team.id);
    }
  }

  const games: Array<{
    id: string;
    date: string;
    shortName: string;
    statusDetail: string;
    state: "pre" | "in" | "post";
    home: {
      id: string;
      abbr: string;
      name: string;
      displayName: string;
      logo: string;
      record: string;
      score: string;
    };
    away: {
      id: string;
      abbr: string;
      name: string;
      displayName: string;
      logo: string;
      record: string;
      score: string;
    };
    gameStakes?: string;
    overUnder?: number;
    spreadDetails?: string;
    spreadAbs?: number;
    homeImpliedTotal?: number;
    awayImpliedTotal?: number;
    homeB2B?: boolean;
    awayB2B?: boolean;
    homeOut?: string[];
    awayOut?: string[];
    homeQuestionable?: string[];
    awayQuestionable?: string[];
    homeReturning?: Array<{ name: string; daysOff: number }>;
    awayReturning?: Array<{ name: string; daysOff: number }>;
    homeTradedIn?: Array<{
      name: string;
      prevTeamAbbr: string;
      gamesWithNewTeam: number;
      projMin: number;
    }>;
    awayTradedIn?: Array<{
      name: string;
      prevTeamAbbr: string;
      gamesWithNewTeam: number;
      projMin: number;
    }>;
    homeInjuryNotes?: Array<{ name: string; status: string; comment?: string }>;
    awayInjuryNotes?: Array<{ name: string; status: string; comment?: string }>;
  }> = [];

  const teamToGame = new Map<
    string,
    {
      gameId: string;
      gameState: "pre" | "in" | "post";
      teamAbbr: string;
      teamLogo: string;
      opponentId: string;
      opponentAbbr: string;
      opponentLogo: string;
      isHome: boolean;
      isB2B: boolean;
      gameStakes?: string;
      gameTotal?: number;
      spreadAbs?: number;
      teamImpliedTotal?: number;
      oppImpliedTotal?: number;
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
    const gameState: "pre" | "in" | "post" = ev.status?.type?.state ?? "pre";
    const gameStakes = detectGameStakes(ev);

    const vegas = comp?.odds?.[0];
    const overUnder =
      typeof vegas?.overUnder === "number" && Number.isFinite(vegas.overUnder)
        ? vegas.overUnder
        : undefined;
    const spreadDetails = vegas?.details?.trim() || undefined;
    let spreadAbs: number | undefined;
    if (typeof vegas?.spread === "number" && Number.isFinite(vegas.spread)) {
      spreadAbs = Math.abs(vegas.spread);
    } else if (spreadDetails) {
      const m = spreadDetails.match(/([+-]?\d+(?:\.\d+)?)/);
      if (m) spreadAbs = Math.abs(Number.parseFloat(m[1]));
    }

    // Derive Vegas implied team totals from O/U + spread (e.g. O/U 228.5, "BOS -6.5" -> BOS 117.5, ATL 111.0)
    let homeImpliedTotal: number | undefined;
    let awayImpliedTotal: number | undefined;
    if (overUnder !== undefined) {
      const s = spreadAbs ?? 0;
      const favMatch = spreadDetails?.match(/^([A-Z]{2,5})\s*-/);
      const favAbbr = favMatch?.[1]?.toUpperCase();
      const homeAbbrUp = homeComp.team.abbreviation.toUpperCase();
      const awayAbbrUp = awayComp.team.abbreviation.toUpperCase();
      if (favAbbr === homeAbbrUp) {
        homeImpliedTotal = Number(((overUnder + s) / 2).toFixed(1));
        awayImpliedTotal = Number(((overUnder - s) / 2).toFixed(1));
      } else if (favAbbr === awayAbbrUp) {
        awayImpliedTotal = Number(((overUnder + s) / 2).toFixed(1));
        homeImpliedTotal = Number(((overUnder - s) / 2).toFixed(1));
      } else if (typeof vegas?.spread === "number" && Number.isFinite(vegas.spread)) {
        // ESPN's numeric spread is from home team perspective (negative = home favored)
        homeImpliedTotal = Number(((overUnder - vegas.spread) / 2).toFixed(1));
        awayImpliedTotal = Number(((overUnder + vegas.spread) / 2).toFixed(1));
      } else {
        homeImpliedTotal = Number((overUnder / 2).toFixed(1));
        awayImpliedTotal = Number((overUnder / 2).toFixed(1));
      }
    }

    const homeB2B = b2bTeamIds.has(homeComp.team.id);
    const awayB2B = b2bTeamIds.has(awayComp.team.id);

    games.push({
      id: ev.id,
      date: ev.date,
      shortName: ev.shortName,
      statusDetail: ev.status?.type?.shortDetail ?? "",
      state: gameState,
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
      ...(gameStakes ? { gameStakes } : {}),
      ...(overUnder !== undefined ? { overUnder } : {}),
      ...(spreadDetails ? { spreadDetails } : {}),
      ...(spreadAbs !== undefined ? { spreadAbs } : {}),
      ...(homeImpliedTotal !== undefined ? { homeImpliedTotal } : {}),
      ...(awayImpliedTotal !== undefined ? { awayImpliedTotal } : {}),
      ...(homeB2B ? { homeB2B } : {}),
      ...(awayB2B ? { awayB2B } : {}),
    });

    teamToGame.set(homeComp.team.id, {
      gameId: ev.id,
      gameState,
      teamAbbr: homeComp.team.abbreviation,
      teamLogo: homeLogo,
      opponentId: awayComp.team.id,
      opponentAbbr: awayComp.team.abbreviation,
      opponentLogo: awayLogo,
      isHome: true,
      isB2B: homeB2B,
      ...(gameStakes ? { gameStakes } : {}),
      ...(overUnder !== undefined ? { gameTotal: overUnder } : {}),
      ...(spreadAbs !== undefined ? { spreadAbs } : {}),
      ...(homeImpliedTotal !== undefined
        ? { teamImpliedTotal: homeImpliedTotal }
        : {}),
      ...(awayImpliedTotal !== undefined
        ? { oppImpliedTotal: awayImpliedTotal }
        : {}),
    });

    teamToGame.set(awayComp.team.id, {
      gameId: ev.id,
      gameState,
      teamAbbr: awayComp.team.abbreviation,
      teamLogo: awayLogo,
      opponentId: homeComp.team.id,
      opponentAbbr: homeComp.team.abbreviation,
      opponentLogo: homeLogo,
      isHome: false,
      isB2B: awayB2B,
      ...(gameStakes ? { gameStakes } : {}),
      ...(overUnder !== undefined ? { gameTotal: overUnder } : {}),
      ...(spreadAbs !== undefined ? { spreadAbs } : {}),
      ...(awayImpliedTotal !== undefined
        ? { teamImpliedTotal: awayImpliedTotal }
        : {}),
      ...(homeImpliedTotal !== undefined
        ? { oppImpliedTotal: homeImpliedTotal }
        : {}),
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
  const slateGameIds = new Set<string>();
  const finalGameIds: string[] = [];
  for (const g of games) {
    slateTeamNames.add(normalizeName(g.home.displayName));
    slateTeamNames.add(normalizeName(g.away.displayName));
    slateGameIds.add(g.id);
    if (g.state === "post") finalGameIds.push(g.id);
  }
  const hasUpcomingGames = games.some((g) => g.state === "pre");

  // Fetch team rosters + pre-game odds (only if upcoming games exist) + final box scores + saved pre-game snapshot in parallel
  const teamIds = Array.from(teamToGame.keys());
  const oddsPromise = hasUpcomingGames
    ? keys?.propLineApiKey
      ? fetchPropLineOdds(keys.propLineApiKey, slateTeamNames)
      : keys?.oddsApiKey
        ? fetchTheOddsApiLines(keys.oddsApiKey)
        : Promise.resolve(new Map<string, PlayerOddsEntry>())
    : Promise.resolve(new Map<string, PlayerOddsEntry>());

  const [
    rosters,
    liveOddsMap,
    dkMatchesMap,
    finalBoxScores,
    savedPregameLines,
    espnInjuriesResp,
  ] = await Promise.all([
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
    hasUpcomingGames
      ? fetchDraftKingsBookMatches()
      : Promise.resolve(
          new Map<string, Partial<Record<BookStatKey, StatBookMatches>>>(),
        ),
    fetchFinalBoxScores(finalGameIds),
    fetchSupabasePregameSnapshot(date),
    fetchJson<{
      injuries?: Array<{
        injuries?: Array<{
          status?: string;
          shortComment?: string;
          athlete?: { id?: string; displayName?: string };
        }>;
      }>;
    }>("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries", 5000),
  ]);

  // Index ESPN's dedicated /injuries beat-writer blurbs by athlete ID and normalized name
  const injuryCommentById = new Map<string, { status: string; comment: string }>();
  const injuryCommentByName = new Map<string, { status: string; comment: string }>();
  for (const teamGroup of espnInjuriesResp?.injuries ?? []) {
    for (const item of teamGroup.injuries ?? []) {
      const comment = item.shortComment?.trim() ?? "";
      const status = item.status?.trim() ?? "";
      if (!comment && !status) continue;
      if (item.athlete?.id) {
        injuryCommentById.set(String(item.athlete.id), { status, comment });
      }
      if (item.athlete?.displayName) {
        injuryCommentByName.set(normalizeName(item.athlete.displayName), {
          status,
          comment,
        });
      }
    }
  }

  // Seed FanDuel event IDs from PropLine links (if present) so we fetch exact slate games
  const fdSeedEventIds = new Set<string>();
  for (const entry of liveOddsMap.values()) {
    for (const statLinks of Object.values(entry.links)) {
      const fdUrl =
        statLinks?.over?.fanduel?.url || statLinks?.under?.fanduel?.url;
      const eid = extractFanDuelEventIdFromUrl(fdUrl);
      if (eid) fdSeedEventIds.add(eid);
    }
  }

  // Collect names that sportsbooks already have active pre-game lines for (overrides stale ESPN "Out" tags, e.g. Steph Curry returning!)
  const activeBookNames = new Set<string>();
  for (const name of liveOddsMap.keys()) activeBookNames.add(name);
  for (const name of dkMatchesMap.keys()) activeBookNames.add(name);

  // Include all active roster players (plus any ESPN-"Out" player who has live sportsbook lines or an upgraded news blurb)
  const teamOutMap = new Map<string, string[]>();
  const teamQuestionableMap = new Map<string, string[]>();
  const teamInjuryNotesMap = new Map<
    string,
    Array<{ name: string; status: string; comment?: string }>
  >();
  const candidates: Array<{
    id: string;
    name: string;
    position: string;
    jersey: string;
    headshot: string;
    injuryStatus: string | null;
    injuryNote?: string;
    teamId: string;
  }> = [];

  for (const r of rosters) {
    const outNames: string[] = [];
    const qNames: string[] = [];
    const notes: Array<{ name: string; status: string; comment?: string }> = [];

    for (const a of r.athletes) {
      const feedInfo =
        injuryCommentById.get(String(a.id)) ??
        injuryCommentByName.get(normalizeName(a.displayName));
      const injRaw = a.injuries?.[0]?.status ?? feedInfo?.status ?? "";
      const inj = injRaw.toLowerCase();
      const comment = feedInfo?.comment ?? "";
      const hasLiveBookLine = activeBookNames.has(normalizeName(a.displayName));

      const blurbSaysPlaying =
        /\b(will play|expected to play|available to play|cleared to play|probable|upgraded to available)\b/i.test(
          comment,
        );
      const blurbSaysQuestionable =
        /\b(listed as questionable|upgraded to questionable|is questionable|game-time decision)\b/i.test(
          comment,
        );
      const blurbSaysOut =
        !blurbSaysPlaying &&
        !blurbSaysQuestionable &&
        /\b(has been ruled out|is ruled out|ruled out for (?:tonight|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|will not play|won't play|will sit out|will miss (?:tonight|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|is out (?:for|against|vs)|remains out)\b/i.test(
          comment,
        );

      const isStaleOutOverride =
        inj === "out" &&
        (hasLiveBookLine || blurbSaysPlaying || blurbSaysQuestionable);

      const isRuledOutByBlurb =
        inj !== "out" && blurbSaysOut && !hasLiveBookLine;

      if ((inj === "out" && !isStaleOutOverride) || isRuledOutByBlurb) {
        outNames.push(a.displayName);
        if (comment) {
          notes.push({ name: a.displayName, status: "Out", comment });
        }
        continue;
      }

      const effectiveInjury = isStaleOutOverride
        ? blurbSaysPlaying
          ? "Probable / Playing"
          : hasLiveBookLine
            ? "Questionable (Active on Books)"
            : "Questionable"
        : injRaw || null;

      if (
        isStaleOutOverride ||
        inj.includes("question") ||
        inj.includes("day-to-day") ||
        inj.includes("doubt")
      ) {
        qNames.push(a.displayName);
        if (comment && effectiveInjury) {
          notes.push({
            name: a.displayName,
            status: effectiveInjury,
            comment,
          });
        }
      }

      candidates.push({
        id: a.id,
        name: a.displayName,
        position: a.position?.abbreviation ?? "",
        jersey: a.jersey ?? "",
        headshot: a.headshot?.href || playerHeadshotUrl(a.id),
        injuryStatus: effectiveInjury,
        ...(comment ? { injuryNote: comment } : {}),
        teamId: r.teamId,
      });
    }

    if (outNames.length > 0) teamOutMap.set(r.teamId, outNames);
    if (qNames.length > 0) teamQuestionableMap.set(r.teamId, qNames);
    if (notes.length > 0) teamInjuryNotesMap.set(r.teamId, notes);
  }

  // Attach injury lists & beat-writer blurbs to each game summary for By Game Injury Report
  for (const g of games) {
    const hOut = teamOutMap.get(g.home.id);
    const aOut = teamOutMap.get(g.away.id);
    const hQ = teamQuestionableMap.get(g.home.id);
    const aQ = teamQuestionableMap.get(g.away.id);
    const hNotes = teamInjuryNotesMap.get(g.home.id);
    const aNotes = teamInjuryNotesMap.get(g.away.id);
    if (hOut?.length) g.homeOut = hOut;
    if (aOut?.length) g.awayOut = aOut;
    if (hQ?.length) g.homeQuestionable = hQ;
    if (aQ?.length) g.awayQuestionable = aQ;
    if (hNotes?.length) g.homeInjuryNotes = hNotes;
    if (aNotes?.length) g.awayInjuryNotes = aNotes;
  }

  // Fetch ESPN L10 gamelogs + FanDuel event markets (only if upcoming games exist) concurrently
  const [rawPlayers, fdMatchesMap] = await Promise.all([
    mapWithConcurrency(candidates, 24, async (cand) => {
      const teamMeta = teamToGame.get(cand.teamId);
      if (!teamMeta) return null;

      const gl = await fetchJson<EspnGamelogResponse>(
        `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${cand.id}/gamelog`,
        7000,
      );
      const {
        recent: logs,
        h2h: h2hLogs,
        daysSinceLastGame,
        recentTrade,
      } = extractLast10Logs(
        gl,
        date,
        slateGameIds,
        teamMeta.opponentAbbr,
        teamMeta.teamAbbr,
      );
      if (logs.length < 3) return null;

      const avgMin =
        logs.slice(0, 5).reduce((s, g) => s + g.min, 0) /
        Math.min(5, logs.length);
      const l10AvgMin =
        logs.reduce((s, g) => s + g.min, 0) / logs.length;
      if (avgMin < 14) return null; // rotation players only

      // Filter out low-minute bench players who haven't played in >21 days,
      // while keeping returning core rotation players (20+ min/g) up to 45d off!
      if (daysSinceLastGame > 21 && avgMin < 20) return null;

      // Core rotation player (20+ min) returning after 8+ days off (~3+ missed games)
      const returningDaysOff =
        avgMin >= 20 && daysSinceLastGame >= 8 ? daysSinceLastGame : undefined;

      const minutesRestriction = detectMinutesRestriction(
        cand.injuryNote,
        returningDaysOff,
        logs,
      );

      const teammatesOut = teamOutMap.get(cand.teamId);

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
        gameState: teamMeta.gameState,
        opponentId: teamMeta.opponentId,
        opponentAbbr: teamMeta.opponentAbbr,
        opponentLogo: teamMeta.opponentLogo,
        isHome: teamMeta.isHome,
        ...(teamMeta.gameStakes ? { gameStakes: teamMeta.gameStakes } : {}),
        ...(teamMeta.isB2B ? { isB2B: true } : {}),
        ...(teamMeta.gameTotal !== undefined
          ? { gameTotal: teamMeta.gameTotal }
          : {}),
        ...(teamMeta.spreadAbs !== undefined
          ? { spreadAbs: teamMeta.spreadAbs }
          : {}),
        ...(teamMeta.teamImpliedTotal !== undefined
          ? { teamImpliedTotal: teamMeta.teamImpliedTotal }
          : {}),
        ...(teamMeta.oppImpliedTotal !== undefined
          ? { oppImpliedTotal: teamMeta.oppImpliedTotal }
          : {}),
        ...(teammatesOut?.length ? { teammatesOut } : {}),
        ...(returningDaysOff !== undefined ? { returningDaysOff } : {}),
        ...(minutesRestriction ? { minutesRestriction } : {}),
        ...(recentTrade ? { recentTrade } : {}),
        injuryStatus: cand.injuryStatus,
        ...(cand.injuryNote ? { injuryNote: cand.injuryNote } : {}),
        avgMin: Number(avgMin.toFixed(1)),
        l10AvgMin,
        logs,
        ...(h2hLogs.length > 0 ? { h2hLogs } : {}),
      };
    }),
    hasUpcomingGames
      ? fetchFanDuelBookMatches(fdSeedEventIds)
      : Promise.resolve(
          new Map<string, Partial<Record<BookStatKey, StatBookMatches>>>(),
        ),
  ]);

  const validRawPlayers = rawPlayers.filter(
    (p): p is NonNullable<typeof p> => p !== null,
  );

  // Collect returning core rotation players per team (e.g. Steph Curry returning after 10+ days off)
  const teamReturningMap = new Map<
    string,
    Array<{ name: string; daysOff: number }>
  >();
  for (const p of validRawPlayers) {
    if (p.returningDaysOff !== undefined) {
      const list = teamReturningMap.get(p.teamId) ?? [];
      list.push({ name: p.name, daysOff: p.returningDaysOff });
      teamReturningMap.set(p.teamId, list);
    }
  }
  for (const g of games) {
    const hRet = teamReturningMap.get(g.home.id);
    const aRet = teamReturningMap.get(g.away.id);
    if (hRet?.length) g.homeReturning = hRet;
    if (aRet?.length) g.awayReturning = aRet;
  }

  // Compute projected minutes for every player and index recently traded-in players per team
  const projMinByPlayerId = new Map<
    string,
    { projMin: number; projMinNote?: string }
  >();
  const teamTradedInMap = new Map<
    string,
    Array<{
      name: string;
      prevTeamAbbr: string;
      gamesWithNewTeam: number;
      projMin: number;
    }>
  >();

  for (const p of validRawPlayers) {
    const teammatesRetCount = (teamReturningMap.get(p.teamId) ?? []).filter(
      (r) => r.name !== p.name,
    ).length;
    const proj = computeProjectedMinutes({
      l5AvgMin: p.avgMin,
      l10AvgMin: p.l10AvgMin,
      minutesRestriction: p.minutesRestriction,
      spreadAbs: p.spreadAbs,
      isB2B: p.isB2B,
      teammatesOutCount: p.teammatesOut?.length ?? 0,
      teammatesReturningCount: teammatesRetCount,
      gameStakes: p.gameStakes,
      recentTrade: p.recentTrade,
    });
    projMinByPlayerId.set(p.id, proj);

    if (p.recentTrade) {
      const list = teamTradedInMap.get(p.teamId) ?? [];
      list.push({
        name: p.name,
        prevTeamAbbr: p.recentTrade.prevTeamAbbr,
        gamesWithNewTeam: p.recentTrade.gamesWithNewTeam,
        projMin: proj.projMin,
      });
      teamTradedInMap.set(p.teamId, list);
    }
  }

  for (const g of games) {
    const hTraded = teamTradedInMap.get(g.home.id);
    const aTraded = teamTradedInMap.get(g.away.id);
    if (hTraded?.length) g.homeTradedIn = hTraded;
    if (aTraded?.length) g.awayTradedIn = aTraded;
  }

  // Attach pre-game bookLines + FanDuel/DraftKings deep-link matches (for pre games),
  // or saved pre-game snapshot (lines + odds) + final box score (for post games).
  let anyLiveBookLines = false;
  const freshPregameSnapshot: PregameSnapshotMap = {};
  const freshPregameOdds: PregameOddsMap = {};

  const players = validRawPlayers.map((rawP) => {
    const { opponentId, l10AvgMin: _l10Min, ...basePlayer } = rawP;
    const teammatesReturning = (teamReturningMap.get(rawP.teamId) ?? []).filter(
      (r) => r.name !== rawP.name,
    );
    const opponentReturning = teamReturningMap.get(opponentId) ?? [];
    const teammatesTradedIn = (teamTradedInMap.get(rawP.teamId) ?? []).filter(
      (t) => t.name !== rawP.name,
    );
    const opponentTradedIn = teamTradedInMap.get(opponentId) ?? [];
    const proj = projMinByPlayerId.get(rawP.id);
    const p = {
      ...basePlayer,
      ...(proj ? { projMin: proj.projMin } : {}),
      ...(proj?.projMinNote ? { projMinNote: proj.projMinNote } : {}),
      ...(teammatesReturning.length > 0 ? { teammatesReturning } : {}),
      ...(opponentReturning.length > 0 ? { opponentReturning } : {}),
      ...(teammatesTradedIn.length > 0 ? { teammatesTradedIn } : {}),
      ...(opponentTradedIn.length > 0 ? { opponentTradedIn } : {}),
    };
      if (p.gameState !== "pre") {
        const snapshotLines = savedPregameLines.lines[p.id];
        const snapshotOdds = savedPregameLines.odds[p.id];
        const todayResult =
          p.gameState === "post" ? finalBoxScores.get(p.id) : undefined;
        if (snapshotLines && Object.keys(snapshotLines).length > 0) {
          anyLiveBookLines = true;
        }
        return {
          ...p,
          ...(snapshotLines && Object.keys(snapshotLines).length > 0
            ? { bookLines: snapshotLines }
            : {}),
          ...(snapshotOdds && Object.keys(snapshotOdds).length > 0
            ? { bookOdds: snapshotOdds }
            : {}),
          ...(todayResult ? { todayResult } : {}),
        };
      }

      const norm = normalizeName(p.name);
      const oddsEntry = liveOddsMap.get(norm);
      const fdStats = fdMatchesMap.get(norm);
      const dkStats = dkMatchesMap.get(norm);

      const bookLines: Partial<Record<BookStatKey, number>> = {
        ...(oddsEntry?.lines ?? {}),
      };
      if (Object.keys(bookLines).length > 0) {
        anyLiveBookLines = true;
      }
      const bookMatches: Partial<Record<BookStatKey, StatBookMatches>> = {};
      const playerOdds: Partial<
        Record<BookStatKey, { over?: number; under?: number }>
      > = {};

      const allStats = new Set<BookStatKey>([
        ...(Object.keys(fdStats ?? {}) as BookStatKey[]),
        ...(Object.keys(dkStats ?? {}) as BookStatKey[]),
      ]);

      for (const st of allStats) {
        const fd = fdStats?.[st];
        const dk = dkStats?.[st];
        bookMatches[st] = {
          over: {
            ...(fd?.over?.fanduel ? { fanduel: fd.over.fanduel } : {}),
            ...(dk?.over?.draftkings ? { draftkings: dk.over.draftkings } : {}),
          },
          under: {
            ...(fd?.under?.fanduel ? { fanduel: fd.under.fanduel } : {}),
            ...(dk?.under?.draftkings
              ? { draftkings: dk.under.draftkings }
              : {}),
          },
        };

        // Backfill live line from DraftKings / FanDuel if PropLine didn't have it
        if (bookLines[st] === undefined) {
          const line =
            dk?.over?.draftkings?.line ?? fd?.over?.fanduel?.line;
          if (typeof line === "number") {
            bookLines[st] = line;
            anyLiveBookLines = true;
          }
        }

        // Capture best available pre-game American odds for this stat's line
        const targetLine = bookLines[st];
        if (typeof targetLine === "number") {
          const dkO =
            dk?.over?.draftkings &&
            Math.abs(dk.over.draftkings.line - targetLine) <= 0.001
              ? dk.over.draftkings.odds
              : undefined;
          const fdO =
            fd?.over?.fanduel &&
            Math.abs(fd.over.fanduel.line - targetLine) <= 0.001
              ? fd.over.fanduel.odds
              : undefined;
          const overOdds =
            dkO !== undefined && fdO !== undefined
              ? Math.max(dkO, fdO)
              : (dkO ?? fdO);

          const dkU =
            dk?.under?.draftkings &&
            Math.abs(dk.under.draftkings.line - targetLine) <= 0.001
              ? dk.under.draftkings.odds
              : undefined;
          const fdU =
            fd?.under?.fanduel &&
            Math.abs(fd.under.fanduel.line - targetLine) <= 0.001
              ? fd.under.fanduel.odds
              : undefined;
          const underOdds =
            dkU !== undefined && fdU !== undefined
              ? Math.max(dkU, fdU)
              : (dkU ?? fdU);

          if (overOdds !== undefined || underOdds !== undefined) {
            playerOdds[st] = {
              ...(overOdds !== undefined ? { over: overOdds } : {}),
              ...(underOdds !== undefined ? { under: underOdds } : {}),
            };
          }
        }
      }

      const hasLines = Object.keys(bookLines).length > 0;
      const hasMatches = Object.keys(bookMatches).length > 0;

      if (hasLines) {
        freshPregameSnapshot[p.id] = bookLines;
      }
      if (Object.keys(playerOdds).length > 0) {
        freshPregameOdds[p.id] = playerOdds;
      }

      return {
        ...p,
        ...(hasLines ? { bookLines } : {}),
        ...(hasMatches ? { bookMatches } : {}),
      };
    });

  // Persist pre-game lines + odds snapshot to Supabase so finished slates grade against pre-game book lines & odds
  if (
    Object.keys(freshPregameSnapshot).length > 0 ||
    Object.keys(freshPregameOdds).length > 0
  ) {
    await saveSupabasePregameSnapshot(
      date,
      freshPregameSnapshot,
      freshPregameOdds,
      savedPregameLines,
    );
  }

  return {
    date,
    games,
    players,
    oddsSource: anyLiveBookLines ? ("live" as const) : ("baseline" as const),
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
