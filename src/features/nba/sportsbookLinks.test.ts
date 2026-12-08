import { describe, expect, it } from "vitest";
import {
  americanToImpliedProb,
  buildDraftKingsSlipUrl,
  buildFanDuelSlipUrl,
  computeParlayOdds,
  computeProjectedFairOdds,
  computeValueEdge,
  formatAmericanOdds,
  parseAmericanOdds,
  parseDraftKingsMarkets,
  parseFanDuelEventMarkets,
  type DraftKingsRawMarket,
  type DraftKingsRawSelection,
  type FanDuelRawMarket,
} from "./sportsbookLinks";

// Real FanDuel market shapes captured from sbapi.il.sportsbook.fanduel.com
const REAL_FD_MARKETS: FanDuelRawMarket[] = [
  {
    marketId: "717.201483720",
    marketName: "Jabari Smith - 1st Qtr Points",
    marketType: "PLAYER_D_1ST_QUARTER_POINTS",
    eventId: 36394028,
    associatedMarkets: [{ externalMarketId: "42.631606261" }],
    runners: [
      { selectionId: 43049093, runnerName: "Jabari Smith Over", handicap: 3.5 },
      { selectionId: 43049094, runnerName: "Jabari Smith Under", handicap: 3.5 },
    ],
  },
  {
    marketId: "717.201380433",
    marketName: "Devin Booker - Points",
    marketType: "PLAYER_A_TOTAL_POINTS",
    eventId: 36394028,
    associatedMarkets: [{ externalMarketId: "42.631380433" }],
    runners: [
      { selectionId: 12257187, runnerName: "Devin Booker Over", handicap: 26.5 },
      { selectionId: 12257188, runnerName: "Devin Booker Under", handicap: 26.5 },
    ],
  },
  {
    marketId: "717.201382409",
    marketName: "Dillon Brooks - Pts + Reb + Ast",
    marketType: "PLAYER_H_TOTAL_POINTS_+_REB_+_AST",
    eventId: 36394028,
    // State-only fallback test (no associatedMarkets)
    runners: [
      { selectionId: 12798648, runnerName: "Dillon Brooks Over", handicap: 21.5 },
      { selectionId: 12798649, runnerName: "Dillon Brooks Under", handicap: 21.5 },
    ],
  },
];

// Real DraftKings market + selection shapes captured from sportsbook-nash.draftkings.com
const REAL_DK_MARKETS: DraftKingsRawMarket[] = [
  {
    id: "395666908",
    eventId: "35139492",
    name: "Collin Gillespie Points O/U",
    subcategoryId: "12488",
    marketType: { name: "Points O/U" },
  },
  {
    id: "395665144",
    eventId: "35139492",
    name: "Luka Doncic Points O/U",
    subcategoryId: "12488",
    marketType: { name: "Points O/U" },
  },
];

const REAL_DK_SELECTIONS: DraftKingsRawSelection[] = [
  {
    id: "0QA395666908#2395370819_13L42648Q11964356459Q20",
    marketId: "395666908",
    label: "Over",
    outcomeType: "Over",
    points: 10.5,
    tags: ["MainPointLine"],
    participants: [{ name: "Collin Gillespie", type: "Player" }],
  },
  {
    id: "0QA395665144#2395370999_13L42648Q11964356459Q20",
    marketId: "395665144",
    label: "Under",
    outcomeType: "Under",
    points: 31.5,
    tags: ["MainPointLine"],
    participants: [{ name: "Luka Doncic", type: "Player" }],
  },
];

describe("sportsbookLinks", () => {
  it("parses FanDuel markets, prefers 42. shared IDs, and excludes 1st Qtr markets", () => {
    const parsed = parseFanDuelEventMarkets(REAL_FD_MARKETS);

    // 1st Qtr market must be excluded
    expect(parsed.get("jabari smith")).toBeUndefined();

    // Devin Booker gets shared 42. id
    const booker = parsed.get("devin booker")?.PTS?.over?.fanduel;
    expect(booker).toEqual({
      marketId: "42.631380433",
      selectionId: "12257187",
      line: 26.5,
      isStateOnly: false,
    });

    // Dillon Brooks falls back to state-only 717. id flagged as isStateOnly
    const brooks = parsed.get("dillon brooks")?.PRA?.over?.fanduel;
    expect(brooks).toEqual({
      marketId: "717.201382409",
      selectionId: "12798648",
      line: 21.5,
      isStateOnly: true,
    });
  });

  it("builds unencoded multi-leg FanDuel addToBetslip URL and rejects half-matched slips", () => {
    const parsed = parseFanDuelEventMarkets(REAL_FD_MARKETS);
    const booker = parsed.get("devin booker")?.PTS?.over?.fanduel;
    const brooks = parsed.get("dillon brooks")?.PRA?.over?.fanduel;

    const multi = buildFanDuelSlipUrl([
      { fanduel: booker, line: 26.5 },
      { fanduel: brooks, line: 21.5 },
    ]);
    expect(multi).toEqual({
      url: "https://account.sportsbook.fanduel.com/sportsbook/addToBetslip?marketId[0]=42.631380433&selectionId[0]=12257187&marketId[1]=717.201382409&selectionId[1]=12798648",
      hasStateOnlyLeg: true,
    });

    // Never half-match when a leg's line doesn't match or is missing
    expect(
      buildFanDuelSlipUrl([
        { fanduel: booker, line: 27.5 }, // custom line mismatch
      ]),
    ).toBeNull();
    expect(
      buildFanDuelSlipUrl([
        { fanduel: booker, line: 26.5 },
        { fanduel: undefined, line: 10.5 },
      ]),
    ).toBeNull();
  });

  it("parses DraftKings selections and builds comma-joined event URL with encoded # IDs", () => {
    const parsed = parseDraftKingsMarkets(REAL_DK_MARKETS, REAL_DK_SELECTIONS);
    const gillespie = parsed.get("collin gillespie")?.PTS?.over?.draftkings;
    const luka = parsed.get("luka doncic")?.PTS?.under?.draftkings;

    expect(gillespie?.outcomeId).toBe(
      "0QA395666908#2395370819_13L42648Q11964356459Q20",
    );

    const url = buildDraftKingsSlipUrl([
      { draftkings: gillespie, line: 10.5 },
      { draftkings: luka, line: 31.5 },
    ]);
    expect(url).toBe(
      "https://sportsbook.draftkings.com/event/35139492?outcomes=0QA395666908%232395370819_13L42648Q11964356459Q20,0QA395665144%232395370999_13L42648Q11964356459Q20",
    );

    // Never half-match
    expect(
      buildDraftKingsSlipUrl([{ draftkings: gillespie, line: 11.5 }]),
    ).toBeNull();
  });

  it("parses American odds (including Unicode minus) and computes parlay + fair odds", () => {
    expect(parseAmericanOdds("−107")).toBe(-107);
    expect(parseAmericanOdds("+115")).toBe(115);
    expect(parseAmericanOdds(-112)).toBe(-112);
    expect(formatAmericanOdds(115)).toBe("+115");
    expect(formatAmericanOdds(-107)).toBe("-107");

    // Standard 2-leg -110 / -110 parlay is +264
    expect(computeParlayOdds([-110, -110])).toBe(264);
    expect(computeParlayOdds([-115])).toBe(-115);

    // 8/10 hit rate projects negative (favorite) fair odds; 2/10 projects positive (underdog)
    expect(computeProjectedFairOdds(8, 10)!).toBeLessThan(-150);
    expect(computeProjectedFairOdds(2, 10)!).toBeGreaterThan(150);
    // 5/10 is even money (+100, never -100)
    expect(computeProjectedFairOdds(5, 10)).toBe(100);
    // Skewed Under (avg 1.6 vs line 1.5, 8/10 hits) stays realistic instead of blowing up to -340+
    const skewedUnder = computeProjectedFairOdds(8, 10, {
      values: [1, 1, 1, 1, 1, 1, 1, 1, 2, 6],
      line: 1.5,
      direction: "under",
    })!;
    expect(skewedUnder).toBeGreaterThan(-200);
    expect(skewedUnder).toBeLessThan(-100);

    // Implied probability & +Edge value calculation
    expect(americanToImpliedProb(-110)).toBeCloseTo(0.5238, 3);
    expect(americanToImpliedProb(120)).toBeCloseTo(0.4545, 3);
    const edge = computeValueEdge({
      hits: 8,
      total: 10,
      values: [28, 30, 27, 29, 31, 26, 28, 29, 22, 24],
      line: 24.5,
      direction: "over",
      bookOdds: -110,
      matchupGrade: "smash",
    });
    expect(edge!.edgePct).toBeGreaterThanOrEqual(15);
  });

  it("parses DraftKings defense subcategories (STL 13508, BLK 13780, STL+BLK 13781)", () => {
    const dkDefMarkets: DraftKingsRawMarket[] = [
      { id: "m-stl", eventId: "35151110", subcategoryId: "13508", marketType: { name: "Steals O/U" } },
      { id: "m-blk", eventId: "35151110", subcategoryId: "13780", marketType: { name: "Blocks O/U" } },
      { id: "m-sb", eventId: "35151110", subcategoryId: "13781", marketType: { name: "Steals + Blocks O/U" } },
    ];
    const dkDefSelections: DraftKingsRawSelection[] = [
      {
        id: "sel-stl",
        marketId: "m-stl",
        outcomeType: "Over",
        points: 2.5,
        displayOdds: { american: "+110" },
        tags: ["MainPointLine"],
        participants: [{ name: "Dyson Daniels" }],
      },
      {
        id: "sel-blk",
        marketId: "m-blk",
        outcomeType: "Over",
        points: 0.5,
        displayOdds: { american: "-125" },
        tags: ["MainPointLine"],
        participants: [{ name: "Derrick White" }],
      },
      {
        id: "sel-sb",
        marketId: "m-sb",
        outcomeType: "Over",
        points: 1.5,
        displayOdds: { american: "-105" },
        tags: ["MainPointLine"],
        participants: [{ name: "Derrick White" }],
      },
    ];

    const parsed = parseDraftKingsMarkets(dkDefMarkets, dkDefSelections);
    expect(parsed.get("dyson daniels")?.STL?.over?.draftkings).toEqual({
      eventId: "35151110",
      outcomeId: "sel-stl",
      line: 2.5,
      odds: 110,
    });
    expect(parsed.get("derrick white")?.BLK?.over?.draftkings?.line).toBe(0.5);
    expect(parsed.get("derrick white")?.["STL+BLK"]?.over?.draftkings?.line).toBe(1.5);
  });
});
