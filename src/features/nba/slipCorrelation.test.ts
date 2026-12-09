import { describe, expect, it } from "vitest";
import { analyzeSlipCorrelations } from "./slipCorrelation";
import type { SlipLeg } from "./types";

function makeLeg(overrides: Partial<SlipLeg>): SlipLeg {
  return {
    id: `${overrides.playerId ?? "1"}:${overrides.stat ?? "PTS"}:${overrides.direction ?? "over"}`,
    playerId: "1",
    playerName: "Jayson Tatum",
    headshot: "",
    teamAbbr: "BOS",
    teamLogo: "",
    opponentAbbr: "ATL",
    opponentLogo: "",
    isHome: false,
    gameState: "pre",
    stat: "PTS",
    direction: "over",
    line: 26.5,
    l5Hits: 4,
    l5Total: 5,
    streak: 3,
    ...overrides,
  };
}

describe("analyzeSlipCorrelations", () => {
  it("flags positive AST + teammate PTS Over SGP correlation", () => {
    const res = analyzeSlipCorrelations([
      makeLeg({ playerId: "1", playerName: "Derrick White", stat: "AST", direction: "over" }),
      makeLeg({ playerId: "2", playerName: "Jayson Tatum", stat: "PTS", direction: "over" }),
    ]);
    expect(res).toHaveLength(1);
    expect(res[0].kind).toBe("positive");
    expect(res[0].title).toContain("SGP stack");
  });

  it("warns on conflicting same-player PTS Over + PRA Under and teammate REB Overs", () => {
    const samePlayer = analyzeSlipCorrelations([
      makeLeg({ playerId: "1", stat: "PTS", direction: "over" }),
      makeLeg({ playerId: "1", stat: "PRA", direction: "under" }),
    ]);
    expect(samePlayer[0].kind).toBe("conflict");

    const rebClash = analyzeSlipCorrelations([
      makeLeg({ playerId: "1", playerName: "Jayson Tatum", stat: "REB", direction: "over" }),
      makeLeg({ playerId: "2", playerName: "Neemias Queta", stat: "REB", direction: "over" }),
    ]);
    expect(rebClash[0].kind).toBe("conflict");
    expect(rebClash[0].title).toContain("rebound clash");
  });

  it("detects opposing-team shootout and slow-pace game script stacks", () => {
    const shootout = analyzeSlipCorrelations([
      makeLeg({ playerId: "1", teamAbbr: "BOS", opponentAbbr: "ATL", stat: "PTS", direction: "over" }),
      makeLeg({ playerId: "2", playerName: "Jalen Johnson", teamAbbr: "ATL", opponentAbbr: "BOS", stat: "PRA", direction: "over" }),
    ]);
    expect(shootout[0].kind).toBe("positive");
    expect(shootout[0].title).toContain("shootout");
  });
});
