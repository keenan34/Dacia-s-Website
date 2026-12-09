import { describe, expect, it } from "vitest";
import {
  computeBaselineLine,
  evaluateMatchup,
  evaluateProp,
  rankHottestProps,
} from "./streakEngine";
import type {
  NbaPlayerSlateData,
  PlayerGameLog,
  TeamDefenseProfile,
} from "./types";

function makeLog(
  idx: number,
  pts: number,
  reb: number,
  ast: number,
  tpm: number,
  stl = 1,
  blk = 1,
): PlayerGameLog {
  return {
    gameId: `g-${idx}`,
    date: `2026-12-0${idx}`,
    opponent: "BOS",
    opponentLogo: "https://a.espncdn.com/i/teamlogos/nba/500/bos.png",
    isHome: idx % 2 === 0,
    result: "W 115-108",
    min: 34,
    pts,
    reb,
    ast,
    tpm,
    pra: pts + reb + ast,
    stl,
    blk,
    stocks: stl + blk,
  };
}

const hotPlayer: NbaPlayerSlateData = {
  id: "101",
  name: "Jalen Brunson",
  position: "PG",
  jersey: "11",
  headshot: "https://a.espncdn.com/i/headshots/nba/players/full/3934672.png",
  teamId: "18",
  teamAbbr: "NYK",
  teamLogo: "https://a.espncdn.com/i/teamlogos/nba/500/ny.png",
  gameId: "game-1",
  gameState: "pre",
  opponentAbbr: "BOS",
  opponentLogo: "https://a.espncdn.com/i/teamlogos/nba/500/bos.png",
  isHome: false,
  injuryStatus: null,
  avgMin: 35.2,
  logs: [
    makeLog(1, 32, 4, 8, 4),
    makeLog(2, 29, 3, 7, 3),
    makeLog(3, 31, 5, 9, 4),
    makeLog(4, 28, 3, 6, 2),
    makeLog(5, 30, 4, 8, 3),
    makeLog(6, 22, 2, 5, 1),
    makeLog(7, 24, 3, 6, 2),
    makeLog(8, 21, 3, 5, 1),
  ],
};

describe("NBA streakEngine", () => {
  it("computes .5 baseline line from L10 average", () => {
    expect(computeBaselineLine(hotPlayer.logs, "PTS")).toBe(27.5);
  });

  it("evaluates L5/L10 hit rate, streak, and margin accurately", () => {
    const res = evaluateProp({
      player: hotPlayer,
      stat: "PTS",
      direction: "over",
      customLine: 26.5,
    });

    expect(res.l5Hits).toBe(5);
    expect(res.l5Total).toBe(5);
    expect(res.l10Hits).toBe(5);
    expect(res.l10Total).toBe(8);
    expect(res.streak).toBe(5);
    expect(res.l5Avg).toBe(30);
    expect(res.avgMarginL5).toBe(3.5);
    expect(res.heatingUp).toBe(true);
    expect(res.isCustomLine).toBe(true);
  });

  it("supports under direction and PRA combo stat", () => {
    const res = evaluateProp({
      player: hotPlayer,
      stat: "PRA",
      direction: "under",
      customLine: 45.5,
    });

    // PRA values newest-first: 44, 39, 45, 37, 42 -> all 5 under 45.5
    expect(res.l5Hits).toBe(5);
    expect(res.streak).toBe(8);
  });

  it("ranks hottest props highest and respects minL5Hits filter", () => {
    const ranked = rankHottestProps({
      players: [hotPlayer],
      direction: "over",
      statFilter: "ALL",
      gameFilter: "ALL",
      minL5Hits: 4,
      search: "",
      customLines: { "101:PTS": 26.5 },
    });

    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0].l5Hits).toBeGreaterThanOrEqual(4);
    expect(ranked[0].hotScore).toBeGreaterThanOrEqual(
      ranked[ranked.length - 1].hotScore,
    );
  });

  it("evaluates defensive props (STL, BLK, STL+BLK)", () => {
    const stocks = evaluateProp({
      player: hotPlayer,
      stat: "STL+BLK",
      direction: "over",
      customLine: 1.5,
    });
    expect(stocks.l5Hits).toBe(5);
    expect(stocks.l5Avg).toBe(2);
  });

  it("evaluates matchup DvP + Overall defense and flips polarity between Over and Under", () => {
    const makeProfile = (
      teamAbbr: string,
      overallRank: number,
      pgRank: number,
    ): TeamDefenseProfile => {
      const ov = { rank: overallRank, allowed: 118 };
      const pg = { rank: pgRank, allowed: 26.5 };
      const allStats = {
        PTS: ov,
        REB: ov,
        AST: ov,
        "3PM": ov,
        PRA: ov,
        STL: ov,
        BLK: ov,
        "STL+BLK": ov,
      };
      const pgStats = {
        PTS: pg,
        REB: pg,
        AST: pg,
        "3PM": pg,
        PRA: pg,
        STL: pg,
        BLK: pg,
        "STL+BLK": pg,
      };
      return {
        teamAbbr,
        games: 9,
        overall: allStats,
        byPosition: { G: pgStats },
      };
    };

    const defenseByTeam: Record<string, TeamDefenseProfile> = {
      WAS: makeProfile("WAS", 28, 29), // softest defense
      BOS: makeProfile("BOS", 2, 3), // toughest defense
    };

    const overSmash = evaluateMatchup({
      opponentAbbr: "WAS",
      playerPosition: "PG",
      stat: "PTS",
      direction: "over",
      defenseByTeam,
    });
    expect(overSmash?.grade).toBe("smash");
    expect(overSmash?.scoreDelta).toBe(11);
    expect(overSmash?.headline).toBe("vs #29 G PTS");

    const underTough = evaluateMatchup({
      opponentAbbr: "WAS",
      playerPosition: "PG",
      stat: "PTS",
      direction: "under",
      defenseByTeam,
    });
    expect(underTough?.grade).toBe("tough");
    expect(underTough?.scoreDelta).toBe(-8);

    const underSmash = evaluateMatchup({
      opponentAbbr: "BOS",
      playerPosition: "PG",
      stat: "PTS",
      direction: "under",
      defenseByTeam,
    });
    expect(underSmash?.grade).toBe("smash");

    // Hot Score boosts smash matchup above identical streak vs tough defense
    const vsWas = evaluateProp({
      player: { ...hotPlayer, opponentAbbr: "WAS" },
      stat: "PTS",
      direction: "over",
      customLine: 26.5,
      defenseByTeam,
    });
    const vsBos = evaluateProp({
      player: { ...hotPlayer, opponentAbbr: "BOS" },
      stat: "PTS",
      direction: "over",
      customLine: 26.5,
      defenseByTeam,
    });
    expect(vsWas.hotScore).toBeGreaterThan(vsBos.hotScore);

    // matchupFilter: "SMASH" keeps only smash matchups
    const smashOnly = rankHottestProps({
      players: [
        { ...hotPlayer, id: "p-was", opponentAbbr: "WAS" },
        { ...hotPlayer, id: "p-bos", opponentAbbr: "BOS" },
      ],
      direction: "over",
      statFilter: "PTS",
      gameFilter: "ALL",
      minL5Hits: 4,
      search: "",
      customLines: { "p-was:PTS": 26.5, "p-bos:PTS": 26.5 },
      defenseByTeam,
      matchupFilter: "SMASH",
    });
    expect(smashOnly.map((p) => p.player.id)).toEqual(["p-was"]);
  });

  it("applies Blowout/B2B/Team-Return nudges, supports hideRedFlags and Best Edge sorting", () => {
    const clean = { ...hotPlayer, id: "clean" };
    const risky = {
      ...hotPlayer,
      id: "risky",
      isB2B: true,
      spreadAbs: 13.5,
      teammatesReturning: [{ name: "Star Player", daysOff: 15 }],
    };

    const overClean = evaluateProp({
      player: clean,
      stat: "PTS",
      direction: "over",
      customLine: 26.5,
    });
    const overRisky = evaluateProp({
      player: risky,
      stat: "PTS",
      direction: "over",
      customLine: 26.5,
    });
    expect(overClean.hotScore).toBeGreaterThan(overRisky.hotScore);

    // On Unders, Blowout/B2B/Team-Return slightly boost Hot Score
    const underClean = evaluateProp({
      player: clean,
      stat: "PTS",
      direction: "under",
      customLine: 26.5,
    });
    const underRisky = evaluateProp({
      player: risky,
      stat: "PTS",
      direction: "under",
      customLine: 26.5,
    });
    expect(underRisky.hotScore).toBeGreaterThan(underClean.hotScore);

    // hideRedFlags filters out B2B / Blowout / Min Limit players
    const filtered = rankHottestProps({
      players: [clean, risky],
      direction: "over",
      statFilter: "PTS",
      gameFilter: "ALL",
      minL5Hits: 4,
      search: "",
      customLines: { "clean:PTS": 26.5, "risky:PTS": 26.5 },
      hideRedFlags: true,
    });
    expect(filtered.map((p) => p.player.id)).toEqual(["clean"]);
  });

  it("hides un-offered baseline props when booksOnly is true", () => {
    const offered: NbaPlayerSlateData = {
      ...hotPlayer,
      id: "offered",
      bookLines: { STL: 0.5 },
    };
    const unoffered: NbaPlayerSlateData = {
      ...hotPlayer,
      id: "unoffered",
      bookLines: { PTS: 26.5 },
    };

    const stlBooksOnly = rankHottestProps({
      players: [offered, unoffered],
      direction: "over",
      statFilter: "STL",
      gameFilter: "ALL",
      minL5Hits: 0,
      search: "",
      customLines: {},
      booksOnly: true,
    });
    expect(stlBooksOnly.map((p) => p.player.id)).toEqual(["offered"]);

    // When booksOnly is false, both offered and un-offered baseline props appear
    const stlAll = rankHottestProps({
      players: [offered, unoffered],
      direction: "over",
      statFilter: "STL",
      gameFilter: "ALL",
      minL5Hits: 0,
      search: "",
      customLines: {},
      booksOnly: false,
    });
    expect(stlAll.map((p) => p.player.id)).toEqual(["offered", "unoffered"]);

    // Direction-aware Books Only: if only Over is offered on FD/DK (no Under), hide it on Unders
    const overOnlyStl: NbaPlayerSlateData = {
      ...hotPlayer,
      id: "over-only",
      bookLines: { STL: 0.5 },
      bookMatches: {
        STL: {
          over: {
            draftkings: { eventId: "1", outcomeId: "o1", line: 0.5, odds: -120 },
          },
        },
      },
    };
    const bothSidesStl: NbaPlayerSlateData = {
      ...hotPlayer,
      id: "both-sides",
      bookLines: { STL: 1.5 },
      bookMatches: {
        STL: {
          over: {
            draftkings: { eventId: "1", outcomeId: "o2", line: 1.5, odds: 110 },
          },
          under: {
            draftkings: { eventId: "1", outcomeId: "u2", line: 1.5, odds: -140 },
          },
        },
      },
    };

    const stlUnders = rankHottestProps({
      players: [overOnlyStl, bothSidesStl],
      direction: "under",
      statFilter: "STL",
      gameFilter: "ALL",
      minL5Hits: 0,
      search: "",
      customLines: {},
      booksOnly: true,
    });
    expect(stlUnders.map((p) => p.player.id)).toEqual(["both-sides"]);

    // maxFavoriteOdds: -300 excludes -400 heavy juice while keeping -300 and +110
    const heavyJuice: NbaPlayerSlateData = {
      ...hotPlayer,
      id: "heavy-juice",
      bookLines: { STL: 0.5 },
      bookMatches: {
        STL: {
          over: {
            draftkings: { eventId: "1", outcomeId: "o3", line: 0.5, odds: -400 },
          },
        },
      },
    };
    const rightAtCap: NbaPlayerSlateData = {
      ...hotPlayer,
      id: "at-cap",
      bookLines: { STL: 0.5 },
      bookMatches: {
        STL: {
          over: {
            draftkings: { eventId: "1", outcomeId: "o4", line: 0.5, odds: -300 },
          },
        },
      },
    };
    const capped = rankHottestProps({
      players: [heavyJuice, rightAtCap, bothSidesStl],
      direction: "over",
      statFilter: "STL",
      gameFilter: "ALL",
      minL5Hits: 0,
      search: "",
      customLines: {},
      booksOnly: true,
      maxFavoriteOdds: -300,
    });
    expect(capped.map((p) => p.player.id).sort()).toEqual([
      "at-cap",
      "both-sides",
    ]);

    // sortBy: "edge" ranks higher +Edge underdog (+135) above heavily juiced favorite (-260)
    const heavyFav: NbaPlayerSlateData = {
      ...hotPlayer,
      id: "fav",
      bookLines: { PTS: 26.5 },
      bookMatches: {
        PTS: {
          over: {
            draftkings: { eventId: "1", outcomeId: "f1", line: 26.5, odds: -260 },
          },
        },
      },
    };
    const valueDog: NbaPlayerSlateData = {
      ...hotPlayer,
      id: "dog",
      isB2B: true, // slightly lower hotScore than fav
      bookLines: { PTS: 26.5 },
      bookMatches: {
        PTS: {
          over: {
            draftkings: { eventId: "1", outcomeId: "d1", line: 26.5, odds: 135 },
          },
        },
      },
    };

    const byHot = rankHottestProps({
      players: [heavyFav, valueDog],
      direction: "over",
      statFilter: "PTS",
      gameFilter: "ALL",
      minL5Hits: 4,
      search: "",
      customLines: {},
      sortBy: "hot",
    });
    expect(byHot.map((p) => p.player.id)).toEqual(["fav", "dog"]);

    const byEdge = rankHottestProps({
      players: [heavyFav, valueDog],
      direction: "over",
      statFilter: "PTS",
      gameFilter: "ALL",
      minL5Hits: 4,
      search: "",
      customLines: {},
      sortBy: "edge",
    });
    expect(byEdge.map((p) => p.player.id)).toEqual(["dog", "fav"]);
  });

  it("unifies Overs and Unders when direction is ALL and de-duplicates each player/stat to the stronger side", () => {
    const overGuy: NbaPlayerSlateData = {
      ...hotPlayer,
      id: "over-guy",
      bookLines: { PTS: 26.5 }, // hits 5/5 OVER (32,29,31,28,30)
    };
    const underGuy: NbaPlayerSlateData = {
      ...hotPlayer,
      id: "under-guy",
      bookLines: { PTS: 35.5 }, // hits 5/5 UNDER
    };

    const mixed = rankHottestProps({
      players: [overGuy, underGuy],
      direction: "ALL",
      statFilter: "PTS",
      gameFilter: "ALL",
      minL5Hits: 0,
      search: "",
      customLines: {},
    });

    // Exactly 1 card per (player, stat) — no duplicate Over+Under for the same player
    expect(mixed).toHaveLength(2);
    const byId = new Map(mixed.map((p) => [p.player.id, p.direction]));
    expect(byId.get("over-guy")).toBe("over");
    expect(byId.get("under-guy")).toBe("under");
  });
});
