import type { BookLegMatches, StatBookMatches } from "./sportsbookLinks";

export type NbaStatKey =
  | "PTS"
  | "REB"
  | "AST"
  | "3PM"
  | "PRA"
  | "STL"
  | "BLK"
  | "STL+BLK";

/** Core two-way markets included in the default ALL feed and Model Recap. */
export const CORE_NBA_STATS: NbaStatKey[] = [
  "PTS",
  "REB",
  "AST",
  "3PM",
  "PRA",
];

/** All selectable stat tabs (STL & BLK are opt-in tabs so they never skew ALL/Unders). */
export const NBA_STATS: NbaStatKey[] = [
  ...CORE_NBA_STATS,
  "STL",
  "BLK",
];

export type PropDirection = "over" | "under";

export type PropDirectionFilter = "ALL" | PropDirection;

export type NbaPosition = "G" | "F" | "C";

export type MatchupFilter = "ALL" | "FAVORABLE" | "SMASH";

export type PropSortMode = "hot" | "edge";

export interface MatchupStatRank {
  rank: number; // 1 (toughest / lowest allowed) .. 30 (softest / highest allowed)
  allowed: number;
}

export interface TeamDefenseProfile {
  teamAbbr: string;
  games: number;
  pace?: number; // avg possessions per game
  paceRank?: number; // 1 (fastest) .. 30 (slowest)
  overall: Record<NbaStatKey, MatchupStatRank>;
  byPosition: Partial<Record<NbaPosition, Record<NbaStatKey, MatchupStatRank>>>;
}

export interface NbaDefenseResponse {
  cacheDate: string;
  windowDays: number;
  gamesAnalyzed: number;
  teams: Record<string, TeamDefenseProfile>;
  generatedAt: string;
}

export interface MatchupInsight {
  opponentAbbr: string;
  position: NbaPosition | null;
  overallRank: number; // 1..30
  overallAllowed: number;
  dvpRank: number | null; // 1..30 vs player's position
  dvpAllowedPer36: number | null;
  grade: "smash" | "good" | "neutral" | "tough"; // direction-aware
  scoreDelta: number; // +8 smash, +3.5 good, 0 neutral, -6 tough
  headline: string; // e.g. "vs #29 PG PTS" or "#28 Team REB"
}

export interface PlayerGameLog {
  gameId: string;
  date: string; // "YYYY-MM-DD"
  opponent: string; // e.g. "BOS"
  opponentLogo: string;
  isHome: boolean;
  result: string; // e.g. "W 118-109"
  min: number;
  pts: number;
  reb: number;
  ast: number;
  tpm: number; // 3-pointers made
  pra: number;
  stl: number;
  blk: number;
  stocks: number; // stl + blk
}

export interface NbaTeamInfo {
  id: string;
  abbr: string;
  name: string;
  displayName: string;
  logo: string;
  record: string;
  score: string;
}

export interface ReturningPlayerInfo {
  name: string;
  daysOff: number;
}

export interface RecentTradeInfo {
  prevTeamAbbr: string;
  gamesWithNewTeam: number;
}

export interface TradedInPlayerInfo {
  name: string;
  prevTeamAbbr: string;
  gamesWithNewTeam: number;
  projMin: number;
}

export interface H2hRotationPlayer {
  id: string;
  name: string;
  min: number;
}

export interface NbaH2hResponse {
  games: Record<string, Record<string, H2hRotationPlayer[]>>;
}

export interface RecapBucket {
  hits: number;
  total: number;
}

export interface NbaRecapResponse {
  generatedAt: string;
  days: Array<{
    date: string;
    games: number;
    hasBookLines: boolean;
    top10Over: RecapBucket;
    top10Under: RecapBucket;
  }>;
  totals: {
    top10Over: RecapBucket;
    top10Under: RecapBucket;
    smashOver: RecapBucket;
    smashUnder: RecapBucket;
  };
  byStat: Record<NbaStatKey, { over: RecapBucket; under: RecapBucket }>;
}

export interface InjuryNote {
  name: string;
  status: string;
  comment?: string;
}

export interface NbaGameSummary {
  id: string;
  date: string;
  shortName: string;
  statusDetail: string;
  state: "pre" | "in" | "post";
  home: NbaTeamInfo;
  away: NbaTeamInfo;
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
  homeReturning?: ReturningPlayerInfo[];
  awayReturning?: ReturningPlayerInfo[];
  homeTradedIn?: TradedInPlayerInfo[];
  awayTradedIn?: TradedInPlayerInfo[];
  homeInjuryNotes?: InjuryNote[];
  awayInjuryNotes?: InjuryNote[];
}

export interface TodayGameResult {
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

export interface NbaPlayerSlateData {
  id: string;
  name: string;
  position: string;
  jersey: string;
  headshot: string;
  teamId: string;
  teamAbbr: string;
  teamLogo: string;
  gameId: string;
  gameState: "pre" | "in" | "post";
  opponentAbbr: string;
  opponentLogo: string;
  isHome: boolean;
  injuryStatus: string | null;
  injuryNote?: string;
  avgMin: number;
  projMin?: number;
  projMinNote?: string;
  gameStakes?: string;
  recentTrade?: RecentTradeInfo;
  teammatesTradedIn?: TradedInPlayerInfo[];
  opponentTradedIn?: TradedInPlayerInfo[];
  logs: PlayerGameLog[]; // newest first (up to 10 pre-game logs)
  h2hLogs?: PlayerGameLog[]; // season games vs tonight's opponent
  isB2B?: boolean;
  gameTotal?: number;
  spreadAbs?: number;
  teamImpliedTotal?: number;
  oppImpliedTotal?: number;
  teammatesOut?: string[];
  returningDaysOff?: number;
  minutesRestriction?: string;
  teammatesReturning?: ReturningPlayerInfo[];
  opponentReturning?: ReturningPlayerInfo[];
  bookLines?: Partial<Record<NbaStatKey, number>>;
  bookOdds?: Partial<Record<NbaStatKey, { over?: number; under?: number }>>;
  bookMatches?: Partial<Record<NbaStatKey, StatBookMatches>>;
  todayResult?: TodayGameResult;
}

export interface TrackedSlipLeg {
  id: string;
  playerId: string;
  playerName: string;
  headshot: string;
  teamAbbr: string;
  opponentAbbr: string;
  isHome: boolean;
  stat: NbaStatKey;
  direction: PropDirection;
  line: number;
  odds?: number;
  bookMatches?: BookLegMatches;
  grade?: "pending" | "hit" | "miss" | "dnp";
  actualValue?: number;
}

export interface TrackedSlip {
  id: string;
  slateDate: string; // YYYY-MM-DD
  createdAt: string;
  projectedOdds: number | null;
  legs: TrackedSlipLeg[];
}

export interface SlipLeg {
  id: string; // `${playerId}:${stat}:${direction}`
  playerId: string;
  playerName: string;
  headshot: string;
  teamAbbr: string;
  teamLogo: string;
  opponentAbbr: string;
  opponentLogo: string;
  isHome: boolean;
  gameState: "pre" | "in" | "post";
  stat: NbaStatKey;
  direction: PropDirection;
  line: number;
  l5Hits: number;
  l5Total: number;
  streak: number;
  bookMatches?: BookLegMatches;
}

export interface NbaSlateResponse {
  date: string; // YYYYMMDD
  games: NbaGameSummary[];
  players: NbaPlayerSlateData[];
  oddsSource: "live" | "baseline";
  fetchedAt: string;
}

export interface EvaluatedProp {
  key: string; // `${player.id}:${stat}`
  player: NbaPlayerSlateData;
  stat: NbaStatKey;
  line: number;
  defaultLine: number;
  isCustomLine: boolean;
  isLiveBookLine: boolean;
  direction: PropDirection;
  l5Hits: number;
  l5Total: number;
  l5Rate: number; // 0..1
  l10Hits: number;
  l10Total: number;
  l10Rate: number; // 0..1
  streak: number; // consecutive games hitting in `direction` from most recent
  l5Avg: number;
  l10Avg: number;
  avgMarginL5: number;
  heatingUp: boolean; // L5 avg > L10 avg (for over) or < (for under)
  hotScore: number;
  bookOdds?: number; // best available live American odds matching `line`
  edgePct?: number; // model prob minus book implied prob (percentage points)
  matchup?: MatchupInsight;
  todayOutcome?: {
    value: number;
    didNotPlay: boolean;
    status: "hit" | "miss" | "dnp";
  };
  recentValues: Array<{
    gameId: string;
    date: string;
    opponent: string;
    opponentLogo: string;
    isHome: boolean;
    value: number;
    hit: boolean;
    min: number;
  }>;
}
