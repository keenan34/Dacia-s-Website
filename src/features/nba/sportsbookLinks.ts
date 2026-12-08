import type { NbaStatKey, PropDirection } from "./types";

export interface FanDuelLegMatch {
  marketId: string; // e.g. "42.631380433" (shared) or "717.201483720" (state)
  selectionId: string; // e.g. "12257187"
  line: number;
  odds?: number; // American odds integer, e.g. -112 or 105
  isStateOnly: boolean; // true if marketId does NOT start with "42."
}

export interface DraftKingsLegMatch {
  eventId: string;
  outcomeId: string; // e.g. "0QA395666908#2395370819_13L42648Q11964356459Q20"
  line: number;
  odds?: number; // American odds integer, e.g. -107 or 115
}

export function parseAmericanOdds(raw: unknown): number | undefined {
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

export function formatAmericanOdds(odds: number): string {
  return odds > 0 ? `+${odds}` : String(odds);
}

export function americanToDecimal(odds: number): number {
  if (odds > 0) return 1 + odds / 100;
  return 1 + 100 / Math.abs(odds);
}

export function decimalToAmerican(decimal: number): number {
  if (decimal >= 2) {
    return Math.round((decimal - 1) * 100);
  }
  if (decimal <= 1.01) return -10000;
  return Math.round(-100 / (decimal - 1));
}

export function computeParlayOdds(americanOddsList: number[]): number | null {
  if (americanOddsList.length === 0) return null;
  if (americanOddsList.length === 1) return americanOddsList[0];
  const combinedDecimal = americanOddsList.reduce(
    (acc, o) => acc * americanToDecimal(o),
    1,
  );
  return decimalToAmerican(combinedDecimal);
}

// Fast Abramowitz & Stegun approximation for the standard normal CDF
function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t) *
      Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

/**
 * Projects realistic fair American odds from a player's L10 game values and hit rate.
 * Uses a Beta(3,3) Bayesian prior on the empirical hit rate blended 50/50 with a
 * normal distribution model around the line so skewed Unders and small samples
 * stay realistic (and 50/50 returns +100 instead of -100).
 */
export function computeProjectedFairOdds(
  hits: number,
  total: number,
  context?: {
    values: number[];
    line: number;
    direction: PropDirection;
  },
): number | null {
  if (total <= 0) return null;

  // Beta(3, 3) shrinkage toward 50/50 prevents small-sample blowups (e.g. -2100 on 10/10)
  const pEmp = (hits + 3) / (total + 6);
  let p = pEmp;

  if (context && context.values.length >= 3) {
    const vals = context.values;
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    const variance =
      vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
    // Floor std dev at max(1.2, sqrt(mean)) so low-count stats (3PM/STL/BLK) don't overfit
    const std = Math.max(Math.sqrt(variance), Math.sqrt(Math.max(mean, 0.5)), 1.2);
    const z =
      context.direction === "over"
        ? (mean - context.line) / std
        : (context.line - mean) / std;
    const pDist = normalCdf(z);
    p = 0.5 * pEmp + 0.5 * pDist;
  }

  // Clamp to realistic sportsbook prop range (+455 to -455)
  const clamped = Math.max(0.18, Math.min(0.82, p));
  if (Math.abs(clamped - 0.5) < 0.005) return 100;
  if (clamped > 0.5) {
    return Math.round(-(clamped / (1 - clamped)) * 100);
  }
  return Math.round(((1 - clamped) / clamped) * 100);
}

export function americanToImpliedProb(odds: number): number {
  if (odds < 0) {
    const a = Math.abs(odds);
    return a / (a + 100);
  }
  return 100 / (odds + 100);
}

/**
 * Compares our L10 + distribution + matchup probability against the live
 * sportsbook's implied probability from American odds.
 * Returns percentage-point edge (e.g. +8 means +8% edge over the book price).
 */
export function computeValueEdge(input: {
  hits: number;
  total: number;
  values: number[];
  line: number;
  direction: PropDirection;
  bookOdds: number;
  matchupGrade?: "smash" | "good" | "neutral" | "tough";
}): { edgePct: number; modelProb: number; impliedProb: number } | null {
  const { hits, total, values, line, direction, bookOdds, matchupGrade } = input;
  if (total <= 0) return null;

  const pEmp = (hits + 3) / (total + 6);
  let modelProb = pEmp;

  if (values.length >= 3) {
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const variance =
      values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
    const std = Math.max(Math.sqrt(variance), Math.sqrt(Math.max(mean, 0.5)), 1.2);
    const z = direction === "over" ? (mean - line) / std : (line - mean) / std;
    modelProb = 0.5 * pEmp + 0.5 * normalCdf(z);
  }

  // Small directional matchup nudge
  if (matchupGrade === "smash") modelProb += 0.04;
  else if (matchupGrade === "good") modelProb += 0.02;
  else if (matchupGrade === "tough") modelProb -= 0.04;

  modelProb = Math.max(0.15, Math.min(0.85, modelProb));
  const impliedProb = americanToImpliedProb(bookOdds);
  const edgePct = Math.round((modelProb - impliedProb) * 100);

  return { edgePct, modelProb, impliedProb };
}

export interface BookLegMatches {
  fanduel?: FanDuelLegMatch;
  draftkings?: DraftKingsLegMatch;
}

export type StatBookMatches = {
  over?: BookLegMatches;
  under?: BookLegMatches;
};

const FD_MARKET_ID_RE = /^\d+\.\d+$/;
const FD_SELECTION_ID_RE = /^\d+$/;

export function normalizePlayerName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\b(jr|sr|ii|iii|iv)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function isValidFanDuelIds(
  marketId: string,
  selectionId: string,
): boolean {
  return (
    FD_MARKET_ID_RE.test(marketId) && FD_SELECTION_ID_RE.test(selectionId)
  );
}

/**
 * Builds a FanDuel addToBetslip deep link.
 * Brackets are intentionally NOT URL-encoded per FanDuel's requirement.
 * Returns null if ANY leg is missing a valid FanDuel match (never half-matches).
 */
export function buildFanDuelSlipUrl(
  legs: Array<{
    fanduel?: FanDuelLegMatch;
    line: number;
  }>,
): { url: string; hasStateOnlyLeg: boolean } | null {
  if (legs.length === 0) return null;

  const matched: FanDuelLegMatch[] = [];
  let hasStateOnlyLeg = false;

  for (const leg of legs) {
    const fd = leg.fanduel;
    if (!fd) return null;
    if (Math.abs(fd.line - leg.line) > 0.001) return null;
    if (!isValidFanDuelIds(fd.marketId, fd.selectionId)) return null;
    if (fd.isStateOnly || !fd.marketId.startsWith("42.")) {
      hasStateOnlyLeg = true;
    }
    matched.push(fd);
  }

  const q = matched
    .map((l, i) => `marketId[${i}]=${l.marketId}&selectionId[${i}]=${l.selectionId}`)
    .join("&");

  return {
    url: `https://account.sportsbook.fanduel.com/sportsbook/addToBetslip?${q}`,
    hasStateOnlyLeg,
  };
}

/**
 * Builds a DraftKings deep link with outcome IDs joined by comma ",".
 * Each individual outcome ID is percent-encoded (DK IDs contain "#" characters),
 * while the "," separator between outcomes is left unencoded.
 * Always routes via /event/<eventId>?outcomes=... so DK's betslip loader attaches.
 * Returns null if ANY leg is missing a valid DraftKings match (never half-matches).
 */
export function buildDraftKingsSlipUrl(
  legs: Array<{
    draftkings?: DraftKingsLegMatch;
    line: number;
  }>,
): string | null {
  if (legs.length === 0) return null;

  const matched: DraftKingsLegMatch[] = [];
  for (const leg of legs) {
    const dk = leg.draftkings;
    if (!dk || !dk.outcomeId || !dk.eventId) return null;
    if (Math.abs(dk.line - leg.line) > 0.001) return null;
    matched.push(dk);
  }

  const encodedOutcomes = matched
    .map((m) => encodeURIComponent(m.outcomeId))
    .join(",");
  const eventId = matched[0].eventId;
  return `https://sportsbook.draftkings.com/event/${encodeURIComponent(eventId)}?outcomes=${encodedOutcomes}`;
}

// ---------------------------------------------------------------------------
// FanDuel event-page JSON parser (defensive: checks both marketType & marketName)
// ---------------------------------------------------------------------------

export interface FanDuelRawMarket {
  marketId?: string;
  marketName?: string;
  marketType?: string;
  eventId?: number | string;
  associatedMarkets?: Array<{
    externalMarketId?: string;
  }>;
  runners?: Array<{
    selectionId?: number | string;
    runnerName?: string;
    handicap?: number;
    winRunnerOdds?: {
      americanDisplayOdds?: { americanOddsInt?: number; americanOdds?: number };
    };
  }>;
}

function classifyFanDuelStat(market: FanDuelRawMarket): NbaStatKey | null {
  const name = market.marketName ?? "";
  const type = market.marketType ?? "";

  // Exclude quarters, halves, and alternate lines
  if (/1st|2nd|3rd|4th|quarter|qtr|half|alt/i.test(name)) return null;
  if (/QUARTER|HALF|ALT/i.test(type)) return null;

  if (/_TOTAL_POINTS_\+_REB_\+_AST$/i.test(type) || /-\s*Pts \+ Reb \+ Ast$/i.test(name)) {
    return "PRA";
  }
  if (/_TOTAL_POINTS$/i.test(type) || /-\s*Points$/i.test(name)) {
    return "PTS";
  }
  if (/_TOTAL_REBOUNDS$/i.test(type) || /-\s*Rebounds$/i.test(name)) {
    return "REB";
  }
  if (/_TOTAL_ASSISTS$/i.test(type) || /-\s*Assists$/i.test(name)) {
    return "AST";
  }
  if (
    /_TOTAL_MADE_3_POINT_FIELD_GOALS$/i.test(type) ||
    /-\s*Made Threes$/i.test(name)
  ) {
    return "3PM";
  }
  if (/_TOTAL_STEALS_\+_BLOCKS$/i.test(type) || /-\s*Steals \+ Blocks$/i.test(name)) {
    return "STL+BLK";
  }
  if (/_TOTAL_STEALS$/i.test(type) || /-\s*Steals$/i.test(name)) {
    return "STL";
  }
  if (/_TOTAL_BLOCKS$/i.test(type) || /-\s*Blocks$/i.test(name)) {
    return "BLK";
  }
  return null;
}

export function resolveFanDuelMarketId(market: FanDuelRawMarket): {
  marketId: string;
  isStateOnly: boolean;
} | null {
  // Always prefer the universal "42." shared id from associatedMarkets
  const shared = (market.associatedMarkets ?? [])
    .map((a) => String(a.externalMarketId ?? ""))
    .find((id) => id.startsWith("42.") && FD_MARKET_ID_RE.test(id));
  if (shared) {
    return { marketId: shared, isStateOnly: false };
  }

  const rawId = String(market.marketId ?? "");
  if (FD_MARKET_ID_RE.test(rawId)) {
    return { marketId: rawId, isStateOnly: !rawId.startsWith("42.") };
  }
  return null;
}

export function parseFanDuelEventMarkets(
  markets: FanDuelRawMarket[],
): Map<string, Partial<Record<NbaStatKey, StatBookMatches>>> {
  const result = new Map<string, Partial<Record<NbaStatKey, StatBookMatches>>>();

  for (const market of markets) {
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

      const playerRaw = dirMatch[1].trim();
      const direction: PropDirection =
        dirMatch[2].toLowerCase() === "over" ? "over" : "under";
      const line =
        typeof runner.handicap === "number" && Number.isFinite(runner.handicap)
          ? runner.handicap
          : dirMatch[3]
            ? Number.parseFloat(dirMatch[3])
            : Number.NaN;
      if (!Number.isFinite(line) || line <= 0) continue;

      const normPlayer = normalizePlayerName(playerRaw);
      if (!normPlayer) continue;

      const byStat = result.get(normPlayer) ?? {};
      const byDir = byStat[stat] ?? {};
      const existing = byDir[direction]?.fanduel;

      // Prefer a 42. shared ID over a state-only ID if we see duplicates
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

  return result;
}

// ---------------------------------------------------------------------------
// DraftKings leagueSubcategory JSON parser
// ---------------------------------------------------------------------------

export interface DraftKingsRawMarket {
  id?: string;
  eventId?: string;
  name?: string;
  subcategoryId?: string | number;
  marketType?: { name?: string };
}

export interface DraftKingsRawSelection {
  id?: string;
  marketId?: string;
  label?: string;
  outcomeType?: string;
  points?: number;
  displayOdds?: { american?: string | number };
  tags?: string[];
  participants?: Array<{ name?: string; type?: string }>;
}

const DK_SUBCAT_TO_STAT: Record<string, NbaStatKey> = {
  "12488": "PTS",
  "12492": "REB",
  "12495": "AST",
  "12497": "3PM",
  "5001": "PRA",
  "13508": "STL",
  "13780": "BLK",
  "13781": "STL+BLK",
};

function classifyDraftKingsStat(market: DraftKingsRawMarket): NbaStatKey | null {
  const sub = String(market.subcategoryId ?? "");
  if (DK_SUBCAT_TO_STAT[sub]) return DK_SUBCAT_TO_STAT[sub];

  const mt = market.marketType?.name ?? market.name ?? "";
  if (/Points \+ Rebounds \+ Assists O\/U/i.test(mt)) return "PRA";
  if (/Three Pointers Made O\/U/i.test(mt)) return "3PM";
  if (/Points O\/U/i.test(mt)) return "PTS";
  if (/Rebounds O\/U/i.test(mt)) return "REB";
  if (/Assists O\/U/i.test(mt)) return "AST";
  if (/Steals \+ Blocks O\/U/i.test(mt)) return "STL+BLK";
  if (/Steals O\/U/i.test(mt)) return "STL";
  if (/Blocks O\/U/i.test(mt)) return "BLK";
  return null;
}

export function parseDraftKingsMarkets(
  markets: DraftKingsRawMarket[],
  selections: DraftKingsRawSelection[],
): Map<string, Partial<Record<NbaStatKey, StatBookMatches>>> {
  const result = new Map<string, Partial<Record<NbaStatKey, StatBookMatches>>>();

  const marketById = new Map<
    string,
    { eventId: string; stat: NbaStatKey }
  >();
  for (const m of markets) {
    if (!m.id || !m.eventId) continue;
    const stat = classifyDraftKingsStat(m);
    if (!stat) continue;
    marketById.set(m.id, { eventId: String(m.eventId), stat });
  }

  for (const sel of selections) {
    if (!sel.id || !sel.marketId) continue;
    const mInfo = marketById.get(sel.marketId);
    if (!mInfo) continue;

    // Prefer main point lines if tagged
    const line = sel.points;
    if (typeof line !== "number" || !Number.isFinite(line) || line <= 0) {
      continue;
    }

    const dirRaw = (sel.outcomeType ?? sel.label ?? "").toLowerCase();
    const direction: PropDirection | null =
      dirRaw === "over" ? "over" : dirRaw === "under" ? "under" : null;
    if (!direction) continue;

    const playerName = sel.participants?.find((p) => p.name)?.name ?? "";
    const normPlayer = normalizePlayerName(playerName);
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

const DK_BROWSER_MARKETS_URL =
  "https://sportsbook-nash.draftkings.com/sites/US-IL-SB/api/sportscontent/controldata/league/leagueSubcategory/v1/markets" +
  "?isBatchable=false&templateVars=42648" +
  "&eventsQuery=%24filter%3DleagueId%20eq%20%2742648%27" +
  "&marketsQuery=%24filter%3DclientMetadata%2FsubCategoryId%20in%20%28%2712488%27%2C%2712492%27%2C%2712495%27%2C%2712497%27%2C%275001%27%2C%2713508%27%2C%2713780%27%2C%2713781%27%29" +
  "&include=Events&entity=events";

/**
 * Fetches DraftKings NBA player prop outcome IDs directly from the user's browser.
 * DraftKings returns Access-Control-Allow-Origin: * and blocks datacenter IPs (Vercel),
 * so fetching client-side from the user's residential/mobile IP matches 70+ players cleanly.
 */
export async function fetchDraftKingsBrowserMatches(): Promise<
  Map<string, Partial<Record<NbaStatKey, StatBookMatches>>>
> {
  try {
    const res = await fetch(DK_BROWSER_MARKETS_URL, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return new Map();
    const payload = (await res.json()) as {
      markets?: DraftKingsRawMarket[];
      selections?: DraftKingsRawSelection[];
    };
    return parseDraftKingsMarkets(
      payload.markets ?? [],
      payload.selections ?? [],
    );
  } catch {
    return new Map();
  }
}
