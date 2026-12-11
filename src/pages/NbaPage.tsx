import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Flame,
  HelpCircle,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/features/auth/AuthContext";
import { BetSlipBar } from "@/features/nba/BetSlipBar";
import {
  computeH2hLineupDiff,
  fetchH2hLineups,
  type H2hLineupDiff,
} from "@/features/nba/h2hLineup";
import { PlayerLogModal } from "@/features/nba/PlayerLogModal";
import { PropCard, type PropPaceInfo } from "@/features/nba/PropCard";
import {
  loadCustomLines,
  loadPregameSnapshot,
  loadSlip,
  saveCustomLines,
  savePregameSnapshot,
  saveSlip,
} from "@/features/nba/storage";
import {
  buildDraftKingsSlipUrl,
  buildFanDuelSlipUrl,
  fetchDraftKingsBrowserMatches,
  formatAmericanOdds,
  normalizePlayerName,
} from "@/features/nba/sportsbookLinks";
import {
  evaluateProp,
  getStatValue,
  rankHottestProps,
} from "@/features/nba/streakEngine";
import {
  deleteTrackedSlip,
  fetchTrackedSlips,
  loadLocalTrackedSlips,
  saveLocalTrackedSlips,
  upsertTrackedSlip,
} from "@/features/nba/trackerSync";
import {
  CORE_NBA_STATS,
  NBA_STATS,
  type EvaluatedProp,
  type MatchupFilter,
  type NbaDefenseResponse,
  type NbaRecapResponse,
  type NbaSlateResponse,
  type NbaStatKey,
  type PropDirection,
  type PropDirectionFilter,
  type PropSortMode,
  type RecapBucket,
  type SlipLeg,
  type TeamDefenseProfile,
  type TrackedSlip,
} from "@/features/nba/types";

function getCentralTodayIso(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "12";
  const d = parts.find((p) => p.type === "day")?.value ?? "06";
  return `${y}-${m}-${d}`;
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

async function fetchNbaSlate(isoDate: string): Promise<NbaSlateResponse> {
  const yyyymmdd = isoDate.replace(/-/g, "");
  const res = await fetch(`/api/nba/slate?date=${yyyymmdd}`);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} loading NBA slate`);
  }
  return (await res.json()) as NbaSlateResponse;
}

async function fetchNbaDefense(): Promise<NbaDefenseResponse | null> {
  const res = await fetch("/api/nba/defense");
  if (!res.ok) return null;
  return (await res.json()) as NbaDefenseResponse;
}

async function fetchNbaRecap(
  cachedDefense?: Record<string, TeamDefenseProfile>,
): Promise<NbaRecapResponse> {
  const todayIso = getCentralTodayIso();
  const targetIsos = [1, 2, 3, 4, 5].map((i) => shiftIsoDate(todayIso, -i));

  const [defenseByTeam, settledSlates] = await Promise.all([
    cachedDefense
      ? Promise.resolve(cachedDefense)
      : fetchNbaDefense()
          .then((d) => d?.teams)
          .catch(() => undefined),
    Promise.allSettled(
      targetIsos.map(async (iso) => ({
        iso,
        slate: await fetchNbaSlate(iso),
      })),
    ),
  ]);

  const days: NbaRecapResponse["days"] = [];
  const totals: NbaRecapResponse["totals"] = {
    top10Over: { hits: 0, total: 0 },
    top10Under: { hits: 0, total: 0 },
    smashOver: { hits: 0, total: 0 },
    smashUnder: { hits: 0, total: 0 },
  };
  const byStat = {} as Record<
    NbaStatKey,
    { over: RecapBucket; under: RecapBucket }
  >;
  for (const st of CORE_NBA_STATS) {
    byStat[st] = { over: { hits: 0, total: 0 }, under: { hits: 0, total: 0 } };
  }

  for (const res of settledSlates) {
    if (res.status !== "fulfilled") continue;
    const { iso, slate } = res.value;
    const finishedGames = slate.games.filter((g) => g.state === "post").length;
    if (finishedGames === 0) continue;

    const localSnap = loadPregameSnapshot(iso);
    let hasBookLines = slate.oddsSource === "live";
    const players = slate.players.map((p) => {
      if (p.bookLines && Object.keys(p.bookLines).length > 0) {
        hasBookLines = true;
        return p;
      }
      const saved = localSnap[p.id];
      if (saved && Object.keys(saved).length > 0) {
        hasBookLines = true;
        return { ...p, bookLines: saved };
      }
      return p;
    });

    const top10Over: RecapBucket = { hits: 0, total: 0 };
    const top10Under: RecapBucket = { hits: 0, total: 0 };

    for (const direction of ["over", "under"] as PropDirection[]) {
      const ranked = rankHottestProps({
        players,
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
      hasBookLines,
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

export function NbaPage() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [selectedIsoDate, setSelectedIsoDate] = useState(getCentralTodayIso);
  const [view, setView] = useState<"hot" | "games" | "tracked">("hot");
  const [trackedSubTab, setTrackedSubTab] = useState<"slips" | "recap">("slips");
  const [directionFilter, setDirectionFilter] =
    useState<PropDirectionFilter>("ALL");
  const [statFilter, setStatFilter] = useState<NbaStatKey | "ALL">("ALL");
  const [minL5Hits, setMinL5Hits] = useState<number>(4);
  const [matchupFilter, setMatchupFilter] = useState<MatchupFilter>("ALL");
  const [sortBy, setSortBy] = useState<PropSortMode>("hot");
  const [hideRedFlags, setHideRedFlags] = useState<boolean>(false);
  const [booksOnly, setBooksOnly] = useState<boolean>(true);
  const [filterGuideOpen, setFilterGuideOpen] = useState<boolean>(false);
  const [selectedGameId, setSelectedGameId] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [inspectedProp, setInspectedProp] = useState<EvaluatedProp | null>(
    null,
  );
  // Freeze card order & membership while the user adjusts +/- lines so cards never vanish or jump under the cursor
  const [lockedOrderKeys, setLockedOrderKeys] = useState<string[] | null>(null);

  const [customLines, setCustomLines] = useState<Record<string, number>>(() =>
    loadCustomLines(selectedIsoDate),
  );
  const [slip, setSlip] = useState<SlipLeg[]>(() => loadSlip(selectedIsoDate));
  const [trackedSlips, setTrackedSlips] = useState<TrackedSlip[]>(() =>
    loadLocalTrackedSlips(),
  );

  // Sync tracked slips with Supabase as the single source of truth so deletes on one device remove them everywhere
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    async function pullFromSupabase() {
      const remote = await fetchTrackedSlips(userId!);
      if (cancelled || !remote) return;
      const sorted = [...remote].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
      saveLocalTrackedSlips(sorted);
      setTrackedSlips(sorted);
    }

    void pullFromSupabase();

    function onFocusOrVisible() {
      if (document.visibilityState === "visible") {
        void pullFromSupabase();
      }
    }
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [userId, view]);

  useEffect(() => {
    saveLocalTrackedSlips(trackedSlips);
  }, [trackedSlips]);

  useEffect(() => {
    setCustomLines(loadCustomLines(selectedIsoDate));
    setSlip(loadSlip(selectedIsoDate));
    setSelectedGameId("ALL");
    setSelectedPlayerId(null);
    setLockedOrderKeys(null);
  }, [selectedIsoDate]);

  useEffect(() => {
    setLockedOrderKeys(null);
  }, [
    view,
    directionFilter,
    statFilter,
    minL5Hits,
    matchupFilter,
    sortBy,
    hideRedFlags,
    booksOnly,
    selectedGameId,
    selectedPlayerId,
    search,
  ]);

  useEffect(() => {
    saveCustomLines(selectedIsoDate, customLines);
  }, [customLines, selectedIsoDate]);

  useEffect(() => {
    saveSlip(selectedIsoDate, slip);
  }, [selectedIsoDate, slip]);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["nba", "slate", selectedIsoDate],
    queryFn: () => fetchNbaSlate(selectedIsoDate),
    staleTime: 5 * 60_000,
  });

  // Fetch DraftKings outcome IDs client-side (DK allows CORS * and blocks Vercel datacenter IPs)
  const { data: dkBrowserMatches } = useQuery({
    queryKey: ["nba", "dk-matches", selectedIsoDate],
    queryFn: fetchDraftKingsBrowserMatches,
    staleTime: 5 * 60_000,
    retry: false,
  });

  // Fetch 30-team Overall Defense + Position DvP rankings in parallel (cached 12h on CDN/Supabase)
  const { data: defenseData } = useQuery({
    queryKey: ["nba", "defense"],
    queryFn: fetchNbaDefense,
    staleTime: 60 * 60_000,
    retry: false,
  });

  const defenseByTeam = defenseData?.teams;

  // Lazy-fetch 5-day Model Recap only when user opens Tracked -> Model Recap
  const { data: recapData, isLoading: recapLoading } = useQuery({
    queryKey: ["nba", "recap"],
    queryFn: () => fetchNbaRecap(defenseByTeam),
    enabled: view === "tracked" && trackedSubTab === "recap",
    staleTime: 60 * 60_000,
    retry: false,
  });

  const games = data?.games ?? [];
  const rawPlayers = data?.players ?? [];

  // Persist any pre-game book lines locally so finished slates can always grade against them
  useEffect(() => {
    const snap: Record<string, Partial<Record<NbaStatKey, number>>> = {};
    for (const p of rawPlayers) {
      if (p.gameState === "pre" && p.bookLines && Object.keys(p.bookLines).length > 0) {
        snap[p.id] = p.bookLines;
      }
    }
    if (Object.keys(snap).length > 0) {
      savePregameSnapshot(selectedIsoDate, snap);
    }
  }, [rawPlayers, selectedIsoDate]);

  const localPregameSnapshot = useMemo(
    () => loadPregameSnapshot(selectedIsoDate),
    [selectedIsoDate],
  );

  const players = useMemo(() => {
    return rawPlayers.map((p) => {
      let updated = p;

      // Restore local pre-game line snapshot for finished games if server snapshot wasn't set yet
      if (
        p.gameState !== "pre" &&
        (!p.bookLines || Object.keys(p.bookLines).length === 0)
      ) {
        const saved = localPregameSnapshot[p.id];
        if (saved && Object.keys(saved).length > 0) {
          updated = { ...updated, bookLines: saved };
        }
      }

      // Never attach live in-game DraftKings lines once a game has started
      if (
        updated.gameState === "pre" &&
        dkBrowserMatches &&
        dkBrowserMatches.size > 0
      ) {
        const dkStats = dkBrowserMatches.get(normalizePlayerName(updated.name));
        if (dkStats) {
          const mergedMatches = { ...(updated.bookMatches ?? {}) };
          const mergedLines = { ...(updated.bookLines ?? {}) };
          for (const [statKey, dkStatMatch] of Object.entries(dkStats)) {
            const st = statKey as NbaStatKey;
            const cur = mergedMatches[st] ?? {};
            mergedMatches[st] = {
              over: {
                ...(cur.over ?? {}),
                ...(dkStatMatch?.over?.draftkings
                  ? { draftkings: dkStatMatch.over.draftkings }
                  : {}),
              },
              under: {
                ...(cur.under ?? {}),
                ...(dkStatMatch?.under?.draftkings
                  ? { draftkings: dkStatMatch.under.draftkings }
                  : {}),
              },
            };
            if (mergedLines[st] === undefined) {
              const dkLine =
                dkStatMatch?.over?.draftkings?.line ??
                dkStatMatch?.under?.draftkings?.line;
              if (typeof dkLine === "number") {
                mergedLines[st] = dkLine;
              }
            }
          }
          updated = {
            ...updated,
            bookMatches: mergedMatches,
            ...(Object.keys(mergedLines).length > 0
              ? { bookLines: mergedLines }
              : {}),
          };
        }
      }

      return updated;
    });
  }, [dkBrowserMatches, localPregameSnapshot, rawPlayers]);

  const playersById = useMemo(
    () => new Map(players.map((p) => [p.id, p])),
    [players],
  );

  // Batch-fetch the most recent prior H2H game rotation for each matchup on tonight's slate (cached 12h on CDN)
  const slateLatestH2hGameIds = useMemo(() => {
    const ids = new Set<string>();
    for (const p of players) {
      const latestId = p.h2hLogs?.[0]?.gameId;
      if (latestId) ids.add(latestId);
    }
    return Array.from(ids).sort();
  }, [players]);

  const { data: h2hSlateData } = useQuery({
    queryKey: ["nba", "h2h-slate", slateLatestH2hGameIds.join(",")],
    queryFn: () => fetchH2hLineups(slateLatestH2hGameIds),
    enabled: slateLatestH2hGameIds.length > 0,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });

  const latestH2hDiffByPlayerId = useMemo(() => {
    const map = new Map<string, H2hLineupDiff>();
    const gamesMap = h2hSlateData?.games;
    if (!gamesMap || players.length === 0) return map;

    for (const p of players) {
      const latestId = p.h2hLogs?.[0]?.gameId;
      if (!latestId) continue;
      const diff = computeH2hLineupDiff({
        gameRotations: gamesMap[latestId],
        teamAbbr: p.teamAbbr,
        opponentAbbr: p.opponentAbbr,
        slatePlayers: players,
      });
      if (diff) map.set(p.id, diff);
    }
    return map;
  }, [h2hSlateData, players]);

  const selectedPlayer = selectedPlayerId
    ? (playersById.get(selectedPlayerId) ?? null)
    : null;

  // Quick-pick player search results across the entire slate (ignores minL5Hits)
  const matchingPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return players
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.teamAbbr.toLowerCase().includes(q) ||
          p.opponentAbbr.toLowerCase().includes(q),
      )
      .sort((a, b) => b.avgMin - a.avgMin)
      .slice(0, 8);
  }, [players, search]);

  // Default to first game when switching into By Game view
  const activeGameIdForTab =
    view === "games"
      ? selectedGameId !== "ALL"
        ? selectedGameId
        : (games[0]?.id ?? "ALL")
      : selectedGameId;

  const rankedProps = useMemo(() => {
    // When inspecting a specific player, show ALL of their props (PTS, REB, AST, 3PM, PRA, STL, BLK, STL+BLK)
    if (selectedPlayer) {
      const statsToShow: NbaStatKey[] =
        statFilter === "ALL" ? NBA_STATS : [statFilter];
      return statsToShow.map((stat) => {
        if (directionFilter !== "ALL") {
          return evaluateProp({
            player: selectedPlayer,
            stat,
            direction: directionFilter,
            customLine: customLines[`${selectedPlayer.id}:${stat}`],
            defenseByTeam,
          });
        }
        const overEval = evaluateProp({
          player: selectedPlayer,
          stat,
          direction: "over",
          customLine: customLines[`${selectedPlayer.id}:${stat}`],
          defenseByTeam,
        });
        const underEval = evaluateProp({
          player: selectedPlayer,
          stat,
          direction: "under",
          customLine: customLines[`${selectedPlayer.id}:${stat}`],
          defenseByTeam,
        });
        return underEval.hotScore > overEval.hotScore ? underEval : overEval;
      });
    }

    const isSearching = search.trim().length > 0;
    const hasUpcomingGames = games.some((g) => g.state === "pre");
    const playersForRanking =
      view === "hot" &&
      !isSearching &&
      activeGameIdForTab === "ALL" &&
      hasUpcomingGames
        ? players.filter((p) => p.gameState === "pre")
        : players;

    const hasAnyBookLines = playersForRanking.some(
      (p) =>
        (activeGameIdForTab === "ALL" || p.gameId === activeGameIdForTab) &&
        p.bookLines &&
        Object.keys(p.bookLines).length > 0,
    );

    return rankHottestProps({
      players: playersForRanking,
      direction: directionFilter,
      statFilter,
      gameFilter: isSearching ? "ALL" : activeGameIdForTab,
      minL5Hits: isSearching || view !== "hot" ? 0 : minL5Hits,
      search,
      customLines,
      defenseByTeam,
      matchupFilter: isSearching ? "ALL" : matchupFilter,
      sortBy,
      hideRedFlags: isSearching ? false : hideRedFlags,
      booksOnly: isSearching ? false : booksOnly && hasAnyBookLines,
      maxFavoriteOdds: isSearching ? undefined : -300,
    });
  }, [
    activeGameIdForTab,
    booksOnly,
    customLines,
    defenseByTeam,
    directionFilter,
    games,
    hideRedFlags,
    matchupFilter,
    minL5Hits,
    players,
    search,
    selectedPlayer,
    sortBy,
    statFilter,
    view,
  ]);

  const displayedProps = useMemo(() => {
    if (!lockedOrderKeys) {
      return rankedProps.slice(0, 48);
    }
    const items: EvaluatedProp[] = [];
    for (const lockedKey of lockedOrderKeys) {
      const parts = lockedKey.split(":");
      if (parts.length < 3) continue;
      const dir = parts[parts.length - 1] as PropDirection;
      const stat = parts[parts.length - 2] as NbaStatKey;
      const playerId = parts.slice(0, -2).join(":");
      const player = playersById.get(playerId);
      if (!player) continue;
      items.push(
        evaluateProp({
          player,
          stat,
          direction: dir,
          customLine: customLines[`${playerId}:${stat}`],
          defenseByTeam,
        }),
      );
    }
    return items;
  }, [
    customLines,
    defenseByTeam,
    lockedOrderKeys,
    playersById,
    rankedProps,
  ]);

  function handleAdjustLine(key: string, nextLine: number) {
    setLockedOrderKeys(
      (prev) =>
        prev ??
        displayedProps.map((p) => `${p.player.id}:${p.stat}:${p.direction}`),
    );
    setCustomLines((prev) => ({ ...prev, [key]: nextLine }));
    setSlip((prev) =>
      prev.map((leg) =>
        `${leg.playerId}:${leg.stat}` === key
          ? { ...leg, line: nextLine }
          : leg,
      ),
    );
  }

  function handleResetLine(key: string) {
    setLockedOrderKeys(
      (prev) =>
        prev ??
        displayedProps.map((p) => `${p.player.id}:${p.stat}:${p.direction}`),
    );
    setCustomLines((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  const slipIds = useMemo(() => new Set(slip.map((l) => l.id)), [slip]);

  function handleToggleSlip(prop: EvaluatedProp) {
    const legId = `${prop.player.id}:${prop.stat}:${prop.direction}`;
    setSlip((prev) => {
      if (prev.some((l) => l.id === legId)) {
        return prev.filter((l) => l.id !== legId);
      }
      const nextLeg: SlipLeg = {
        id: legId,
        playerId: prop.player.id,
        playerName: prop.player.name,
        headshot: prop.player.headshot,
        teamAbbr: prop.player.teamAbbr,
        teamLogo: prop.player.teamLogo,
        opponentAbbr: prop.player.opponentAbbr,
        opponentLogo: prop.player.opponentLogo,
        isHome: prop.player.isHome,
        gameState: prop.player.gameState ?? "pre",
        stat: prop.stat,
        direction: prop.direction,
        line: prop.line,
        l5Hits: prop.l5Hits,
        l5Total: prop.l5Total,
        streak: prop.streak,
        bookMatches: prop.player.bookMatches?.[prop.stat]?.[prop.direction],
      };
      return [...prev, nextLeg];
    });
  }

  function handleRemoveSlipLeg(id: string) {
    setSlip((prev) => prev.filter((l) => l.id !== id));
  }

  function handleClearSlip() {
    setSlip([]);
  }

  const enrichedSlip = useMemo(
    () =>
      slip.map((leg) => {
        const livePlayer = playersById.get(leg.playerId);
        if (!livePlayer) return leg;
        return {
          ...leg,
          gameState: livePlayer.gameState ?? leg.gameState,
          bookMatches:
            livePlayer.bookMatches?.[leg.stat]?.[leg.direction] ??
            leg.bookMatches,
        };
      }),
    [playersById, slip],
  );

  // Auto-grade pending tracked slips across both the active slate AND any prior dates (e.g. yesterday's slips)
  const fetchedGradingDatesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const todayIso = getCentralTodayIso();
    const pendingSlips = trackedSlips.filter(
      (ts) =>
        ts.slateDate <= todayIso &&
        ts.legs.some((l) => !l.grade || l.grade === "pending"),
    );
    if (pendingSlips.length === 0) return;

    function gradeAgainstSlate(
      slips: TrackedSlip[],
      slateDate: string,
      slate: NbaSlateResponse,
    ): TrackedSlip[] {
      const byId = new Map(slate.players.map((p) => [p.id, p]));
      const finishedTeams = new Set<string>();
      for (const g of slate.games) {
        if (g.state === "post") {
          finishedTeams.add(g.home.abbr.toUpperCase());
          finishedTeams.add(g.away.abbr.toUpperCase());
        }
      }

      const changed: TrackedSlip[] = [];
      for (const ts of slips) {
        if (ts.slateDate !== slateDate) continue;
        let slipChanged = false;
        const nextLegs = ts.legs.map((leg) => {
          if (leg.grade && leg.grade !== "pending") return leg;
          const p = byId.get(leg.playerId);
          const tr = p?.todayResult;
          if (tr) {
            slipChanged = true;
            if (tr.didNotPlay || tr.min <= 0) {
              return { ...leg, grade: "dnp" as const, actualValue: 0 };
            }
            const val = getStatValue(tr, leg.stat);
            const hit =
              leg.direction === "over" ? val > leg.line : val < leg.line;
            return {
              ...leg,
              grade: (hit ? "hit" : "miss") as "hit" | "miss",
              actualValue: val,
            };
          }

          // If the player's team finished their game on that slate date and the player wasn't in active box scores, they DNP'd (Out)
          if (finishedTeams.has(leg.teamAbbr.toUpperCase())) {
            slipChanged = true;
            return { ...leg, grade: "dnp" as const, actualValue: 0 };
          }
          return leg;
        });

        if (slipChanged) {
          changed.push({ ...ts, legs: nextLegs });
        }
      }
      return changed;
    }

    function applyGradedSlips(changed: TrackedSlip[]) {
      if (changed.length === 0) return;
      const bySlipId = new Map(changed.map((s) => [s.id, s]));
      setTrackedSlips((prev) => prev.map((s) => bySlipId.get(s.id) ?? s));
      if (userId) {
        for (const s of changed) {
          void upsertTrackedSlip(userId, s);
        }
      }
    }

    // 1. Grade any pending slips matching the currently loaded slate immediately
    if (data && data.games.some((g) => g.state === "post")) {
      const gradedCurrent = gradeAgainstSlate(
        pendingSlips,
        selectedIsoDate,
        data,
      );
      if (gradedCurrent.length > 0) {
        applyGradedSlips(gradedCurrent);
      }
    }

    // 2. Fetch final box scores for any older pending slate dates (e.g. yesterday) automatically
    const otherDates = Array.from(
      new Set(
        pendingSlips
          .map((ts) => ts.slateDate)
          .filter(
            (d) =>
              d !== selectedIsoDate && !fetchedGradingDatesRef.current.has(d),
          ),
      ),
    ).slice(0, 5);

    if (otherDates.length === 0) return;

    let cancelled = false;
    for (const d of otherDates) {
      fetchedGradingDatesRef.current.add(d);
      void fetchNbaSlate(d)
        .then((pastSlate) => {
          if (cancelled || !pastSlate) return;
          const gradedPast = gradeAgainstSlate(pendingSlips, d, pastSlate);
          if (gradedPast.length > 0) {
            applyGradedSlips(gradedPast);
          }
        })
        .catch(() => {
          // Non-fatal if past slate fetch fails
        });
    }

    return () => {
      cancelled = true;
    };
  }, [data, selectedIsoDate, trackedSlips, userId]);

  function handleTrackSlip(projectedOdds: number | null) {
    if (enrichedSlip.length === 0) return;
    const id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `slip-${Date.now()}`;
    const nextSlip: TrackedSlip = {
      id,
      slateDate: selectedIsoDate,
      createdAt: new Date().toISOString(),
      projectedOdds,
      legs: enrichedSlip.map((leg) => {
        const liveOdds =
          leg.bookMatches?.draftkings?.odds ?? leg.bookMatches?.fanduel?.odds;
        return {
          id: leg.id,
          playerId: leg.playerId,
          playerName: leg.playerName,
          headshot: leg.headshot,
          teamAbbr: leg.teamAbbr,
          opponentAbbr: leg.opponentAbbr,
          isHome: leg.isHome,
          stat: leg.stat,
          direction: leg.direction,
          line: leg.line,
          ...(liveOdds !== undefined ? { odds: liveOdds } : {}),
          ...(leg.bookMatches ? { bookMatches: leg.bookMatches } : {}),
          grade: "pending",
        };
      }),
    };
    setTrackedSlips((prev) => [nextSlip, ...prev]);
    if (userId) {
      void upsertTrackedSlip(userId, nextSlip);
    }
  }

  function handleDeleteTrackedSlip(id: string) {
    setTrackedSlips((prev) => prev.filter((s) => s.id !== id));
    if (userId) {
      void deleteTrackedSlip(userId, id);
    }
  }

  return (
    <div className="min-h-dvh bg-bg text-text">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-border bg-bg">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 bg-accent px-2.5 py-1 font-brand text-sm font-extrabold italic text-accent-text">
              <Flame className="h-4 w-4" aria-hidden="true" />
              NBA Prop Analyzer
            </span>
            {data ? (
              <span className="hidden font-mono text-xs text-muted sm:inline">
                {games.length} {games.length === 1 ? "game" : "games"} ·{" "}
                {players.length} players ·{" "}
                {data.oddsSource === "live" ? "Live book lines" : "Baseline .5 lines"}
              </span>
            ) : null}
          </div>

          {/* Date controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous day"
              onClick={() =>
                setSelectedIsoDate((prev) => shiftIsoDate(prev, -1))
              }
              className="flex h-9 w-9 cursor-pointer items-center justify-center border border-border bg-surface text-text hover:border-border-strong"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <input
              type="date"
              aria-label="Slate date"
              value={selectedIsoDate}
              onChange={(e) => {
                if (e.target.value) setSelectedIsoDate(e.target.value);
              }}
              className="h-9 border border-border bg-surface px-2.5 font-mono text-xs text-text focus:border-text focus:outline-none"
            />
            <button
              type="button"
              aria-label="Next day"
              onClick={() =>
                setSelectedIsoDate((prev) => shiftIsoDate(prev, 1))
              }
              className="flex h-9 w-9 cursor-pointer items-center justify-center border border-border bg-surface text-text hover:border-border-strong"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              aria-label="Refresh slate"
              title="Refresh slate"
              className="flex h-9 w-9 cursor-pointer items-center justify-center border border-border bg-surface text-muted hover:border-border-strong hover:text-text disabled:opacity-45"
            >
              <RefreshCw
                className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </header>

      <main
        className={`mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 ${
          slip.length > 0 ? "pb-28 sm:pb-24" : ""
        }`}
      >
        {/* View mode tabs */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid grid-cols-3 border border-border bg-surface sm:inline-grid">
            {(
              [
                { id: "hot", label: "Hottest Today" },
                { id: "games", label: "By Game" },
                {
                  id: "tracked",
                  label: `Tracked (${trackedSlips.length})`,
                },
              ] as const
            ).map((tab) => {
              const active = view === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setView(tab.id)}
                  className={`relative min-h-[42px] cursor-pointer px-5 py-2 text-sm font-medium transition-colors sm:min-h-0 ${
                    active ? "text-bg" : "text-muted hover:text-text"
                  }`}
                >
                  {active ? (
                    <motion.span
                      layoutId="nba-view-tab"
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 bg-text"
                    />
                  ) : null}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Game strip with official NBA team logos */}
        {games.length > 0 ? (
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {view === "hot" ? (
              <button
                type="button"
                onClick={() => setSelectedGameId("ALL")}
                className={`shrink-0 cursor-pointer border px-3.5 py-2.5 text-left transition-colors ${
                  selectedGameId === "ALL"
                    ? "border-text bg-surface-hover text-text"
                    : "border-border bg-surface text-muted hover:border-border-strong"
                }`}
              >
                <span className="block text-xs font-semibold">All Games</span>
                <span className="font-mono text-[11px] text-muted">
                  {games.length} slate
                </span>
              </button>
            ) : null}

            {games.map((g) => {
              const active = activeGameIdForTab === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedGameId(g.id)}
                  className={`shrink-0 cursor-pointer border px-3.5 py-2 text-left transition-colors ${
                    active
                      ? "border-accent bg-surface-hover text-text"
                      : "border-border bg-surface text-muted hover:border-border-strong hover:text-text"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-text">
                      <img
                        src={g.away.logo}
                        alt={g.away.abbr}
                        className="h-5 w-5 object-contain"
                      />
                      {g.away.abbr}
                    </span>
                    <span className="font-mono text-[10px] text-muted">@</span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-text">
                      <img
                        src={g.home.logo}
                        alt={g.home.abbr}
                        className="h-5 w-5 object-contain"
                      />
                      {g.home.abbr}
                    </span>
                    {g.gameStakes ? (
                      <span
                        title={g.gameStakes}
                        className="border border-[#eab308] bg-bg px-1 py-0.5 font-mono text-[9px] font-semibold text-[#eab308]"
                      >
                        {/cup/i.test(g.gameStakes)
                          ? "CUP"
                          : /play-in/i.test(g.gameStakes)
                            ? "PLAY-IN"
                            : "PLAYOFFS"}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-muted">
                    {g.statusDetail}
                    {g.overUnder !== undefined ? ` · O/U ${g.overUnder}` : ""}
                    {g.spreadDetails ? ` · ${g.spreadDetails}` : ""}
                    {g.homeB2B || g.awayB2B ? (
                      <span className="ml-1 font-semibold text-[#eab308]">
                        · B2B
                      </span>
                    ) : null}
                  </p>
                  {g.awayImpliedTotal !== undefined &&
                  g.homeImpliedTotal !== undefined ? (() => {
                    const aPace = defenseByTeam?.[g.away.abbr]?.paceRank;
                    const hPace = defenseByTeam?.[g.home.abbr]?.paceRank;
                    const avgP =
                      aPace !== undefined && hPace !== undefined
                        ? (aPace + hPace) / 2
                        : undefined;
                    return (
                      <p className="mt-0.5 font-mono text-[10px] text-muted">
                        Imp: {g.away.abbr}{" "}
                        <span className="text-text">{g.awayImpliedTotal}</span>
                        {" · "}
                        {g.home.abbr}{" "}
                        <span className="text-text">{g.homeImpliedTotal}</span>
                        {avgP !== undefined && avgP <= 10 ? (
                          <span className="ml-1 font-semibold text-[#22c55e]">
                            · Fast
                          </span>
                        ) : avgP !== undefined && avgP >= 21 ? (
                          <span className="ml-1 font-semibold text-[#eab308]">
                            · Slow
                          </span>
                        ) : null}
                      </p>
                    );
                  })() : null}
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Filter bar (hidden on Tracked tab) */}
        {view !== "tracked" ? (
        <div className="space-y-3 border border-border bg-surface p-3 sm:p-4">
          {/* Row 1: Search + Stat strip */}
          <div className="flex flex-col gap-2.5 lg:flex-row-reverse lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (selectedPlayerId) setSelectedPlayerId(null);
                }}
                placeholder="Find player or team..."
                aria-label="Find player or team"
                className="min-h-[40px] w-full border border-border bg-bg py-1.5 pr-9 pl-9 text-base text-text placeholder:text-muted focus:border-text focus:outline-none sm:min-h-[38px] sm:text-sm"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearch("")}
                  className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-2.5 text-muted hover:text-text"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}

              {/* Quick-pick player lookup dropdown */}
              {searchFocused && matchingPlayers.length > 0 ? (
                <div className="absolute right-0 left-0 z-30 mt-1 border border-border-strong bg-surface">
                  {matchingPlayers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSelectedPlayerId(p.id);
                        setSearch("");
                        setSearchFocused(false);
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 border-b border-border px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-surface-hover"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <img
                          src={p.headshot}
                          alt={p.name}
                          className="h-8 w-10 shrink-0 border border-border bg-bg object-contain object-bottom"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-text">
                            {p.name}
                          </p>
                          <p className="flex items-center gap-1 font-mono text-[11px] text-muted">
                            <img
                              src={p.teamLogo}
                              alt={p.teamAbbr}
                              className="h-3.5 w-3.5 object-contain"
                            />
                            <span>{p.teamAbbr}</span>
                            <span>{p.isHome ? "vs" : "@"}</span>
                            <span>{p.opponentAbbr}</span>
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-muted">
                        {p.avgMin}m
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {/* Single-row horizontally scrollable stat selector */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:pb-0">
              {(["ALL", ...NBA_STATS] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatFilter(st)}
                  className={`h-9 shrink-0 cursor-pointer border px-3 font-mono text-xs font-medium transition-colors ${
                    statFilter === st
                      ? "border-text bg-text text-bg"
                      : "border-border bg-bg text-muted hover:border-border-strong hover:text-text"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Row 2: Structured labeled control grid (clean 2-col on mobile, 5-col on desktop) */}
          <div className="grid grid-cols-2 gap-2.5 border-t border-border pt-3 lg:grid-cols-5">
            <div className="space-y-1">
              <span className="block font-mono text-[10px] text-muted">
                Side
              </span>
              <div className="grid grid-cols-3 border border-border bg-bg">
                {(
                  [
                    { id: "ALL", label: "Both" },
                    { id: "over", label: "Overs" },
                    { id: "under", label: "Unders" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDirectionFilter(opt.id)}
                    className={`h-9 cursor-pointer border-r border-border font-mono text-xs transition-colors last:border-r-0 ${
                      directionFilter === opt.id
                        ? opt.id === "over"
                          ? "bg-[#22c55e] font-semibold text-bg"
                          : opt.id === "under"
                            ? "bg-[#06b6d4] font-semibold text-bg"
                            : "bg-text font-semibold text-bg"
                        : "text-muted hover:text-text"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {view === "hot" ? (
              <div className="space-y-1">
                <span className="block font-mono text-[10px] text-muted">
                  L5 Hit Rate
                </span>
                <div className="grid grid-cols-3 border border-border bg-bg">
                  {[
                    { val: 0, label: "All" },
                    { val: 4, label: "4/5+" },
                    { val: 5, label: "5/5" },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setMinL5Hits(opt.val)}
                      className={`h-9 cursor-pointer border-r border-border font-mono text-xs transition-colors last:border-r-0 ${
                        minL5Hits === opt.val
                          ? "bg-accent font-semibold text-accent-text"
                          : "text-muted hover:text-text"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {defenseByTeam ? (
              <div className="space-y-1">
                <span className="block font-mono text-[10px] text-muted">
                  Matchup
                </span>
                <div className="grid grid-cols-3 border border-border bg-bg">
                  {(
                    [
                      {
                        id: "ALL",
                        label: "Any",
                        tip: "Show all matchups regardless of opponent defense rank",
                      },
                      {
                        id: "FAVORABLE",
                        label: "Good+",
                        tip:
                          directionFilter === "under"
                            ? "Tough defenses (#1–#11 stingiest vs position & team)"
                            : directionFilter === "over"
                              ? "Favorable defenses (#20–#30 softest vs position & team)"
                              : "Favorable matchups for each prop's side (soft for Overs, stingy for Unders)",
                      },
                      {
                        id: "SMASH",
                        label: "Smash",
                        tip:
                          directionFilter === "under"
                            ? "Top Under smash spots (#1–#6 toughest defenses)"
                            : directionFilter === "over"
                              ? "Top Over smash spots (#25–#30 softest defenses)"
                              : "Elite spots for each prop's side (#25–#30 for Overs, #1–#6 for Unders)",
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.tip}
                      onClick={() => setMatchupFilter(opt.id)}
                      className={`h-9 cursor-pointer border-r border-border font-mono text-xs transition-colors last:border-r-0 ${
                        matchupFilter === opt.id
                          ? opt.id === "ALL"
                            ? "bg-text font-semibold text-bg"
                            : "bg-[#22c55e] font-semibold text-bg"
                          : "text-muted hover:text-text"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-1">
              <span className="block font-mono text-[10px] text-muted">
                Sort By
              </span>
              <div className="grid grid-cols-2 border border-border bg-bg">
                {(
                  [
                    {
                      id: "hot",
                      label: "Hottest",
                      tip: "Sort by Hot Score (L5/L10 hit rate + streak + matchup + nudges)",
                    },
                    {
                      id: "edge",
                      label: "Best Edge",
                      tip: "Sort by highest +X% Edge over live sportsbook odds",
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.tip}
                    onClick={() => setSortBy(opt.id)}
                    className={`h-9 cursor-pointer border-r border-border font-mono text-xs transition-colors last:border-r-0 ${
                      sortBy === opt.id
                        ? "bg-text font-semibold text-bg"
                        : "text-muted hover:text-text"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="col-span-2 space-y-1 lg:col-span-1">
              <span className="block font-mono text-[10px] text-muted">
                Safety &amp; Books
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setBooksOnly((prev) => !prev)}
                  title="Show only props with live FanDuel/DraftKings lines (auto-falls back to Avg if books haven't posted yet)"
                  className={`h-9 flex-1 cursor-pointer border px-1.5 font-mono text-[11px] transition-colors ${
                    booksOnly
                      ? "border-text bg-text font-semibold text-bg"
                      : "border-border bg-bg text-muted hover:text-text"
                  }`}
                >
                  Books Only
                </button>
                <button
                  type="button"
                  onClick={() => setHideRedFlags((prev) => !prev)}
                  title="Hide Blowout (11+ spread), B2B, and Minutes Restriction spots"
                  className={`h-9 flex-1 cursor-pointer border px-1.5 font-mono text-[11px] transition-colors ${
                    hideRedFlags
                      ? "border-[#22c55e] bg-[#22c55e] font-semibold text-bg"
                      : "border-border bg-bg text-muted hover:text-text"
                  }`}
                >
                  No Flags
                </button>
                <button
                  type="button"
                  onClick={() => setFilterGuideOpen((prev) => !prev)}
                  aria-expanded={filterGuideOpen}
                  aria-label="Explain matchup and sort filters"
                  title="What do these filters mean?"
                  className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center border transition-colors ${
                    filterGuideOpen
                      ? "border-text bg-text text-bg"
                      : "border-border bg-bg text-muted hover:text-text"
                  }`}
                >
                  <HelpCircle className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {filterGuideOpen ? (
            <div className="grid gap-2 border-t border-border pt-3 font-mono text-[11px] text-muted sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <strong className="text-[#22c55e]">Good+ / Smash</strong>{" "}
                Direction-aware defense ranks: soft defenses (#20–#30) for Overs
                and stingy defenses (#1–#11) for Unders.
              </div>
              <div>
                <strong className="text-text">Hottest / Best Edge</strong>{" "}
                Hottest ranks by L5/L10 hits + streak + matchup; Best Edge ranks
                by highest +X% Edge vs live book odds.
              </div>
              <div>
                <strong className="text-text">Books Only</strong> Hides
                un-offered Avg baseline props so you only see live
                FanDuel/DraftKings lines (auto-falls back if books aren&apos;t
                up yet).
              </div>
              <div>
                <strong className="text-text">No Flags</strong> Hides Blowout
                (11+ spread), B2B (0 days rest), and Minutes Restriction plays.
              </div>
            </div>
          ) : null}
        </div>
        ) : null}

        {/* Individual Player Spotlight Banner */}
        {selectedPlayer ? (
          <div className="flex flex-wrap items-center justify-between gap-4 border border-accent bg-surface p-4">
            <div className="flex items-center gap-4">
              <div className="h-16 w-20 shrink-0 overflow-hidden border border-border-strong bg-bg">
                <img
                  src={selectedPlayer.headshot}
                  alt={selectedPlayer.name}
                  className="h-full w-full object-contain object-bottom"
                />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-text">
                    {selectedPlayer.name}
                  </h2>
                  {selectedPlayer.jersey ? (
                    <span className="font-mono text-xs text-muted">
                      #{selectedPlayer.jersey}
                    </span>
                  ) : null}
                  {selectedPlayer.position ? (
                    <span className="font-mono text-xs text-muted">
                      {selectedPlayer.position}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span className="inline-flex items-center gap-1 font-mono text-text">
                    <img
                      src={selectedPlayer.teamLogo}
                      alt={selectedPlayer.teamAbbr}
                      className="h-4 w-4 object-contain"
                    />
                    {selectedPlayer.teamAbbr}
                  </span>
                  <span>{selectedPlayer.isHome ? "vs" : "@"}</span>
                  <span className="inline-flex items-center gap-1 font-mono text-text">
                    <img
                      src={selectedPlayer.opponentLogo}
                      alt={selectedPlayer.opponentAbbr}
                      className="h-4 w-4 object-contain"
                    />
                    {selectedPlayer.opponentAbbr}
                  </span>
                  <span className="font-mono">
                    · {selectedPlayer.avgMin}m L5
                  </span>
                  {selectedPlayer.projMin !== undefined ? (
                    <span className="font-mono font-semibold text-text">
                      · Proj {selectedPlayer.projMin}m
                    </span>
                  ) : null}
                  {selectedPlayer.injuryStatus ? (
                    <span className="font-mono text-[#eab308]">
                      · {selectedPlayer.injuryStatus}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedPlayerId(null)}
              className="inline-flex cursor-pointer items-center gap-1.5 border border-border bg-bg px-3 py-2 font-mono text-xs text-text transition-colors hover:border-text"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Back to slate
            </button>
          </div>
        ) : null}

        {/* By Game Injury & Lineup Report */}
        {view === "games" && !selectedPlayer ? (() => {
          const activeGame = games.find((g) => g.id === activeGameIdForTab);
          if (!activeGame) return null;
          const hasAny =
            Boolean(activeGame.gameStakes) ||
            (activeGame.awayOut?.length ?? 0) > 0 ||
            (activeGame.homeOut?.length ?? 0) > 0 ||
            (activeGame.awayQuestionable?.length ?? 0) > 0 ||
            (activeGame.homeQuestionable?.length ?? 0) > 0 ||
            (activeGame.awayReturning?.length ?? 0) > 0 ||
            (activeGame.homeReturning?.length ?? 0) > 0 ||
            (activeGame.awayTradedIn?.length ?? 0) > 0 ||
            (activeGame.homeTradedIn?.length ?? 0) > 0;
          if (!hasAny) return null;

          return (
            <div className="space-y-3 border border-border bg-surface p-3.5 text-xs">
              {activeGame.gameStakes ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 font-mono text-[11px]">
                  <span className="font-semibold text-[#eab308]">
                    {activeGame.gameStakes}
                  </span>
                  <span className="text-muted">
                    High-stakes game · tighter starter rotations expected
                  </span>
                </div>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  {
                    team: activeGame.away,
                    out: activeGame.awayOut ?? [],
                    q: activeGame.awayQuestionable ?? [],
                    ret: activeGame.awayReturning ?? [],
                    traded: activeGame.awayTradedIn ?? [],
                    notes: activeGame.awayInjuryNotes ?? [],
                  },
                  {
                    team: activeGame.home,
                    out: activeGame.homeOut ?? [],
                    q: activeGame.homeQuestionable ?? [],
                    ret: activeGame.homeReturning ?? [],
                    traded: activeGame.homeTradedIn ?? [],
                    notes: activeGame.homeInjuryNotes ?? [],
                  },
                ].map((side) => (
                  <div key={side.team.id} className="space-y-1.5">
                    <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-text">
                      <img
                        src={side.team.logo}
                        alt={side.team.abbr}
                        className="h-4 w-4 object-contain"
                      />
                      <span>{side.team.abbr} Lineup &amp; Injury Report</span>
                    </div>
                    {side.traded.length > 0 ? (
                      <p className="font-mono text-[11px] font-semibold text-[#a855f7]">
                        ADDED:{" "}
                        {side.traded
                          .map(
                            (t) =>
                              `${t.name} (from ${t.prevTeamAbbr} · Proj ${t.projMin}m)`,
                          )
                          .join(", ")}
                      </p>
                    ) : null}
                    {side.ret.length > 0 ? (
                      <p className="font-mono text-[11px] font-semibold text-[#06b6d4]">
                        RETURNING:{" "}
                        {side.ret
                          .map((r) => `${r.name} (${r.daysOff}d off)`)
                          .join(", ")}
                      </p>
                    ) : null}
                    {side.out.length > 0 ? (
                      <p className="font-mono text-[11px] text-[#ef4444]">
                        OUT: {side.out.join(", ")}
                      </p>
                    ) : null}
                    {side.q.length > 0 ? (
                      <p className="font-mono text-[11px] text-[#eab308]">
                        GTD/Q: {side.q.join(", ")}
                      </p>
                    ) : null}
                    {side.notes.length > 0 ? (
                      <div className="space-y-1 border-t border-border pt-1.5">
                        {side.notes.slice(0, 4).map((n) => (
                          <p
                            key={`${side.team.id}-${n.name}`}
                            className="text-[11px] leading-snug text-muted"
                          >
                            <span className="font-mono font-semibold text-text">
                              {n.name} ({n.status}):
                            </span>{" "}
                            {n.comment}
                          </p>
                        ))}
                      </div>
                    ) : null}
                    {side.traded.length === 0 &&
                    side.ret.length === 0 &&
                    side.out.length === 0 &&
                    side.q.length === 0 ? (
                      <p className="font-mono text-[11px] text-muted">
                        No reported injuries, trades, or returns
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          );
        })() : null}

        {/* Results / Tracked Slips View */}
        {view === "tracked" ? (() => {
          const allLegs = trackedSlips.flatMap((s) => s.legs);
          const legHits = allLegs.filter((l) => l.grade === "hit").length;
          const legMisses = allLegs.filter((l) => l.grade === "miss").length;
          const legTotal = legHits + legMisses;
          const legPct =
            legTotal > 0 ? Math.round((legHits / legTotal) * 100) : null;

          let slipWins = 0;
          let slipLosses = 0;
          for (const s of trackedSlips) {
            const active = s.legs.filter((l) => l.grade !== "dnp");
            if (active.length === 0) continue;
            if (active.some((l) => l.grade === "miss")) slipLosses += 1;
            else if (active.every((l) => l.grade === "hit")) slipWins += 1;
          }

          return (
            <div className="space-y-4">
              {/* Sub-toggle: My Tracked Slips | Model Recap (L5 Days) */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex border border-border bg-surface">
                  {(
                    [
                      { id: "slips", label: `My Slips (${trackedSlips.length})` },
                      { id: "recap", label: "Model Recap (L5 Days)" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTrackedSubTab(tab.id)}
                      className={`h-9 cursor-pointer border-r border-border px-3.5 font-mono text-xs transition-colors last:border-r-0 ${
                        trackedSubTab === tab.id
                          ? "bg-text font-semibold text-bg"
                          : "text-muted hover:text-text"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {trackedSubTab === "recap" ? (
                recapLoading ? (
                  <div className="border border-border bg-surface p-8 text-center font-mono text-xs text-muted">
                    Grading the last 5 NBA slates...
                  </div>
                ) : !recapData || recapData.days.length === 0 ? (
                  <div className="border border-border bg-surface p-8 text-center font-mono text-xs text-muted">
                    No finished NBA slates found in the last 5 days.
                  </div>
                ) : (() => {
                  const fmtPct = (b: { hits: number; total: number }) =>
                    b.total > 0 ? `${Math.round((b.hits / b.total) * 100)}%` : "—";
                  return (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        {[
                          { label: "Top 10 Overs (L5d)", b: recapData.totals.top10Over },
                          { label: "Top 10 Unders (L5d)", b: recapData.totals.top10Under },
                          { label: "Smash Overs (L5d)", b: recapData.totals.smashOver },
                          { label: "Smash Unders (L5d)", b: recapData.totals.smashUnder },
                        ].map((card) => {
                          const pct =
                            card.b.total > 0
                              ? Math.round((card.b.hits / card.b.total) * 100)
                              : 0;
                          return (
                            <div
                              key={card.label}
                              className="border border-border bg-surface p-3.5 font-mono"
                            >
                              <span className="block text-[10px] text-muted">
                                {card.label}
                              </span>
                              <span className="mt-1 block text-lg font-semibold tabular-nums text-text">
                                {card.b.hits}-{card.b.total - card.b.hits}{" "}
                                <span
                                  className={`text-sm ${
                                    pct >= 55 ? "text-[#22c55e]" : "text-muted"
                                  }`}
                                >
                                  ({fmtPct(card.b)})
                                </span>
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Daily Breakdown */}
                      <div className="border border-border bg-surface">
                        <div className="border-b border-border px-4 py-2.5 font-mono text-xs font-semibold text-text">
                          Daily Top-10 Hottest Breakdown
                        </div>
                        <div className="divide-y divide-border font-mono text-xs">
                          {recapData.days.map((d) => (
                            <div
                              key={d.date}
                              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-text">
                                  {d.date}
                                </span>
                                <span className="text-[11px] text-muted">
                                  · {d.games}g
                                </span>
                                <span
                                  className={`border px-1.5 py-0.5 text-[10px] ${
                                    d.hasBookLines
                                      ? "border-[#22c55e] text-[#22c55e]"
                                      : "border-border text-muted"
                                  }`}
                                >
                                  {d.hasBookLines ? "Book Lines" : "Avg Lines"}
                                </span>
                              </div>
                              <div className="flex items-center gap-4 tabular-nums">
                                <span className="text-muted">
                                  OVR:{" "}
                                  <strong className="text-text">
                                    {d.top10Over.hits}/{d.top10Over.total} (
                                    {fmtPct(d.top10Over)})
                                  </strong>
                                </span>
                                <span className="text-muted">
                                  UND:{" "}
                                  <strong className="text-text">
                                    {d.top10Under.hits}/{d.top10Under.total} (
                                    {fmtPct(d.top10Under)})
                                  </strong>
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* By Stat Hit Rates (4/5+ Pool) */}
                      <div className="border border-border bg-surface p-4">
                        <p className="mb-3 font-mono text-xs font-semibold text-text">
                          Hit Rate by Stat (L5 Days · 4/5+ Pool)
                        </p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                          {CORE_NBA_STATS.map((st) => {
                            const row = recapData.byStat[st];
                            return (
                              <div
                                key={st}
                                className="border border-border bg-bg p-2.5 font-mono text-xs"
                              >
                                <span className="block font-semibold text-accent">
                                  {st}
                                </span>
                                <span className="mt-1 block text-[11px] text-muted">
                                  OVR:{" "}
                                  <strong className="text-text">
                                    {fmtPct(row.over)}
                                  </strong>{" "}
                                  ({row.over.hits}/{row.over.total})
                                </span>
                                <span className="block text-[11px] text-muted">
                                  UND:{" "}
                                  <strong className="text-text">
                                    {fmtPct(row.under)}
                                  </strong>{" "}
                                  ({row.under.hits}/{row.under.total})
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="border border-border bg-surface p-4 font-mono">
                  <span className="block text-[11px] text-muted">
                    Tracked Slips
                  </span>
                  <span className="text-xl font-semibold tabular-nums text-text">
                    {trackedSlips.length}
                  </span>
                </div>
                <div className="border border-border bg-surface p-4 font-mono">
                  <span className="block text-[11px] text-muted">
                    Leg Record (Graded)
                  </span>
                  <span className="text-xl font-semibold tabular-nums text-text">
                    {legHits}-{legMisses}
                    {legPct !== null ? (
                      <span
                        className={`ml-2 text-sm ${
                          legPct >= 55 ? "text-[#22c55e]" : "text-muted"
                        }`}
                      >
                        ({legPct}%)
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="border border-border bg-surface p-4 font-mono">
                  <span className="block text-[11px] text-muted">
                    Slip Record (Graded)
                  </span>
                  <span className="text-xl font-semibold tabular-nums text-text">
                    {slipWins}-{slipLosses}
                  </span>
                </div>
              </div>

              {trackedSlips.length === 0 ? (
                <div className="border border-border bg-surface p-8 text-center text-sm text-muted">
                  No tracked slips yet. Add legs to your bottom slip bar and tap{" "}
                  <strong className="text-text">Track</strong> to save and
                  auto-grade them.
                </div>
              ) : (
                <div className="space-y-3">
                  {trackedSlips.map((ts) => {
                    const active = ts.legs.filter((l) => l.grade !== "dnp");
                    const slipStatus =
                      active.some((l) => l.grade === "miss")
                        ? "miss"
                        : active.length > 0 &&
                            active.every((l) => l.grade === "hit")
                          ? "hit"
                          : "pending";

                    const fdTracked = buildFanDuelSlipUrl(
                      ts.legs.map((l) => ({
                        fanduel: l.bookMatches?.fanduel,
                        line: l.line,
                      })),
                    );
                    const dkTracked = buildDraftKingsSlipUrl(
                      ts.legs.map((l) => ({
                        draftkings: l.bookMatches?.draftkings,
                        line: l.line,
                      })),
                    );

                    const todayIso = getCentralTodayIso();
                    const anyLegStarted =
                      slipStatus !== "pending" ||
                      ts.slateDate < todayIso ||
                      (ts.slateDate === selectedIsoDate &&
                        ts.legs.some((l) => {
                          const liveP = playersById.get(l.playerId);
                          return liveP ? liveP.gameState !== "pre" : false;
                        }));

                    return (
                      <div
                        key={ts.id}
                        className="space-y-3 border border-border bg-surface p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                            <span className="font-semibold text-text">
                              {ts.slateDate}
                            </span>
                            <span className="text-muted">
                              · {ts.legs.length}{" "}
                              {ts.legs.length === 1 ? "Leg" : "Legs"}
                            </span>
                            {ts.projectedOdds !== null ? (
                              <span className="text-accent">
                                · {formatAmericanOdds(ts.projectedOdds)}
                              </span>
                            ) : null}
                            <span
                              className={`px-1.5 py-0.5 text-[10px] font-semibold ${
                                slipStatus === "hit"
                                  ? "bg-[#22c55e] text-bg"
                                  : slipStatus === "miss"
                                    ? "bg-[#ef4444] text-white"
                                    : "border border-border bg-bg text-muted"
                              }`}
                            >
                              {slipStatus === "hit"
                                ? "WON"
                                : slipStatus === "miss"
                                  ? "LOST"
                                  : "PENDING"}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {dkTracked ? (
                              anyLegStarted ? (
                                <span
                                  aria-disabled="true"
                                  title="Game started or slip settled"
                                  className="inline-flex cursor-not-allowed items-center gap-1 border border-border bg-bg px-2.5 py-1 font-mono text-[11px] font-semibold text-muted"
                                >
                                  Open in DraftKings
                                </span>
                              ) : (
                                <a
                                  href={dkTracked}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 border border-[#53d337] bg-[#53d337] px-2.5 py-1 font-mono text-[11px] font-semibold text-bg transition-opacity hover:opacity-90"
                                >
                                  Open in DraftKings
                                  <ExternalLink
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                </a>
                              )
                            ) : null}

                            {fdTracked ? (
                              anyLegStarted ? (
                                <span
                                  aria-disabled="true"
                                  title="Game started or slip settled"
                                  className="inline-flex cursor-not-allowed items-center gap-1 border border-border bg-bg px-2.5 py-1 font-mono text-[11px] font-semibold text-muted"
                                >
                                  Open in FanDuel
                                </span>
                              ) : (
                                <a
                                  href={fdTracked.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 border border-[#1493ff] bg-[#1493ff] px-2.5 py-1 font-mono text-[11px] font-semibold text-white transition-opacity hover:opacity-90"
                                >
                                  Open in FanDuel
                                  <ExternalLink
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                </a>
                              )
                            ) : null}

                            <button
                              type="button"
                              aria-label="Delete tracked slip"
                              onClick={() => handleDeleteTrackedSlip(ts.id)}
                              className="inline-flex cursor-pointer items-center gap-1 font-mono text-xs text-muted hover:text-danger"
                            >
                              <Trash2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Delete
                            </button>
                          </div>
                        </div>

                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {ts.legs.map((leg) => (
                            <div
                              key={`${ts.id}-${leg.id}`}
                              className="flex items-center justify-between gap-2 border border-border bg-bg px-3 py-2"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-text">
                                  {leg.playerName}
                                </p>
                                <p className="font-mono text-xs text-accent">
                                  {leg.direction === "over" ? "O" : "U"}
                                  {leg.line.toFixed(1)} {leg.stat}
                                  {leg.odds !== undefined
                                    ? ` (${formatAmericanOdds(leg.odds)})`
                                    : ""}
                                </p>
                                <p className="font-mono text-[10px] text-muted">
                                  {leg.teamAbbr} {leg.isHome ? "vs" : "@"}{" "}
                                  {leg.opponentAbbr}
                                  {leg.actualValue !== undefined &&
                                  leg.grade !== "dnp"
                                    ? ` · Final: ${leg.actualValue}`
                                    : ""}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                  leg.grade === "hit"
                                    ? "bg-[#22c55e] text-bg"
                                    : leg.grade === "miss"
                                      ? "bg-[#ef4444] text-white"
                                      : leg.grade === "dnp"
                                        ? "bg-surface text-muted"
                                        : "border border-border bg-surface text-muted"
                                }`}
                              >
                                {leg.grade === "hit"
                                  ? "HIT"
                                  : leg.grade === "miss"
                                    ? "MISS"
                                    : leg.grade === "dnp"
                                      ? "DNP"
                                      : "PENDING"}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
                </>
              )}
            </div>
          );
        })() : isLoading ? (
          <div className="border border-border bg-surface p-8 text-center text-sm text-muted">
            Loading today&apos;s NBA slate and last-10 game logs...
          </div>
        ) : error ? (
          <div
            role="alert"
            className="border border-danger bg-surface p-5 text-sm text-danger"
          >
            Could not load NBA slate:{" "}
            {error instanceof Error ? error.message : "Unknown error"}
          </div>
        ) : games.length === 0 ? (
          <div className="border border-border bg-surface p-8 text-center text-sm text-muted">
            No NBA games scheduled for {selectedIsoDate}. Try another date above.
          </div>
        ) : displayedProps.length === 0 ? (
          <div className="border border-border bg-surface p-8 text-center text-sm text-muted">
            No props match your current filters. Try lowering the L5 filter to{" "}
            <button
              type="button"
              onClick={() => setMinL5Hits(0)}
              className="cursor-pointer text-accent underline"
            >
              All
            </button>
            .
          </div>
        ) : (
          <>
            {(() => {
              const recapSource = lockedOrderKeys ? displayedProps : rankedProps;
              const graded = recapSource.filter(
                (p) => p.todayOutcome && !p.todayOutcome.didNotPlay,
              );
              if (graded.length === 0) return null;
              const hits = graded.filter(
                (p) => p.todayOutcome?.status === "hit",
              ).length;
              const pct = Math.round((hits / graded.length) * 100);
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 border border-border-strong bg-surface px-4 py-2.5 font-mono text-xs">
                  <span className="text-muted">
                    Final Slate Recap (
                    {lockedOrderKeys ? "shown props" : "all matching"}):
                  </span>
                  <span
                    className={`font-semibold tabular-nums ${
                      pct >= 55 ? "text-[#22c55e]" : "text-text"
                    }`}
                  >
                    {hits} / {graded.length} HIT ({pct}%)
                  </span>
                </div>
              );
            })()}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <div className="flex flex-wrap items-center gap-2.5">
                <span>
                  {lockedOrderKeys
                    ? `Showing ${displayedProps.length} props (order paused while editing)`
                    : `Showing top ${displayedProps.length} of ${rankedProps.length} props`}{" "}
                  · tap any player for full L10 log
                </span>
                {lockedOrderKeys ? (
                  <button
                    type="button"
                    onClick={() => setLockedOrderKeys(null)}
                    className="cursor-pointer border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-text transition-colors hover:border-text"
                  >
                    Re-sort list
                  </button>
                ) : null}
              </div>
              <span className="font-mono">Matchups vary — verify injury news</span>
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {displayedProps.map((prop) => {
                const legId = `${prop.player.id}:${prop.stat}:${prop.direction}`;
                const tDef = defenseByTeam?.[prop.player.teamAbbr];
                const oDef = defenseByTeam?.[prop.player.opponentAbbr];
                const paceInfo: PropPaceInfo | undefined =
                  tDef?.pace !== undefined && oDef?.pace !== undefined
                    ? {
                        teamPaceRank: tDef.paceRank,
                        oppPaceRank: oDef.paceRank,
                        gamePace: Number(((tDef.pace + oDef.pace) / 2).toFixed(1)),
                      }
                    : undefined;
                return (
                  <PropCard
                    key={`${prop.key}:${prop.direction}`}
                    prop={prop}
                    isInSlip={slipIds.has(legId)}
                    h2hDiff={latestH2hDiffByPlayerId.get(prop.player.id)}
                    paceInfo={paceInfo}
                    onAdjustLine={handleAdjustLine}
                    onResetLine={handleResetLine}
                    onToggleSlip={handleToggleSlip}
                    onInspect={setInspectedProp}
                  />
                );
              })}
            </div>
          </>
        )}
      </main>

      <BetSlipBar
        legs={enrichedSlip}
        onRemoveLeg={handleRemoveSlipLeg}
        onClearSlip={handleClearSlip}
        onTrackSlip={handleTrackSlip}
      />

      <AnimatePresence>
        {inspectedProp ? (
          <PlayerLogModal
            prop={inspectedProp}
            slatePlayers={players}
            h2hGames={h2hSlateData?.games}
            onClose={() => setInspectedProp(null)}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export default NbaPage;
