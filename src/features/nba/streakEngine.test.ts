import { describe, expect, it } from "vitest";
import {
  computeBaselineLine,
  evaluateProp,
  rankHottestProps,
} from "./streakEngine";
import type { NbaPlayerSlateData, PlayerGameLog } from "./types";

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
});
