import {
  Clock,
  Crosshair,
  Download,
  Layers,
  Pencil,
  Search,
  Upload,
  X,
} from "lucide-react";
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type ExpressionSpecification,
  type GeoJSONSource,
  type MapMouseEvent,
} from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";

setWorkerUrl(maplibreWorkerUrl);
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { BlockInspector } from "@/features/parking/BlockInspector";
import { METER_RULES } from "@/features/parking/meterRules";
import {
  deleteSharedZoneHours,
  fetchSharedZoneHours,
  upsertManySharedZoneHours,
  upsertSharedZoneHours,
} from "@/features/parking/parkingSync";
import {
  evaluateBlockStatus,
  isMeterActiveAt,
  isWinterOvernightBanActiveAt,
  isZoneRestrictedAt,
} from "@/features/parking/statusEngine";
import {
  exportParkingJson,
  loadParkingState,
  parseParkingImportJson,
  saveParkingState,
  type StoredParkingState,
} from "@/features/parking/storage";
import {
  ALL_DAYS,
  type DayOfWeek,
  type DrawnMeteredBlock,
  type ParkingBlockProps,
  type ZoneHoursEntry,
} from "@/features/parking/types";

const CHICAGO_CENTER: [number, number] = [-87.65, 41.895];
const COLOR_FREE = "#22c55e";
const COLOR_PERMIT = "#eab308";
const COLOR_METER = "#3b82f6";
const COLOR_UNKNOWN = "#a1a1aa";
const COLOR_BAN = "#ef4444";

function formatSliderTime(minutes: number): string {
  const h24 = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

function buildDateForDayAndMinutes(dayIndex: number, minutes: number): Date {
  const now = new Date();
  const diff = dayIndex - now.getDay();
  const target = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + diff,
    Math.floor(minutes / 60),
    minutes % 60,
    0,
    0,
  );
  return target;
}

export function ParkingPage() {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const searchMarkerRef = useRef<Marker | null>(null);
  const userMarkerRef = useRef<Marker | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [freeLoaded, setFreeLoaded] = useState(false);

  const [dayIndex, setDayIndex] = useState(() => new Date().getDay());
  const [timeMinutes, setTimeMinutes] = useState(() => {
    const n = new Date();
    return n.getHours() * 60 + Math.floor(n.getMinutes() / 15) * 15;
  });

  const [stored, setStored] = useState<StoredParkingState>(() =>
    loadParkingState(),
  );

  const [showPermits, setShowPermits] = useState(true);
  const [showFreeStreets, setShowFreeStreets] = useState(true);
  const [showMeters, setShowMeters] = useState(true);
  const [showWinterBan, setShowWinterBan] = useState(true);
  const [showSnowRoutes, setShowSnowRoutes] = useState(false);
  const [onlyFreeNow, setOnlyFreeNow] = useState(false);

  const [layersOpen, setLayersOpen] = useState(false);
  const [drawMeterMode, setDrawMeterMode] = useState(false);
  const [drawStartPt, setDrawStartPt] = useState<[number, number] | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const [selectedBlock, setSelectedBlock] = useState<{
    props: ParkingBlockProps;
    lng: number;
    lat: number;
  } | null>(null);

  const activeDate = useMemo(
    () => buildDateForDayAndMinutes(dayIndex, timeMinutes),
    [dayIndex, timeMinutes],
  );

  const winterBanActiveNow = useMemo(
    () => isWinterOvernightBanActiveAt(activeDate, METER_RULES),
    [activeDate],
  );

  const meteredIdSet = useMemo(
    () => new Set(stored.meteredBlockIds),
    [stored.meteredBlockIds],
  );

  useEffect(() => {
    saveParkingState(stored);
  }, [stored]);

  const showToast = useCallback((msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => {
      setStatusToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Load shared zone hours from Supabase on mount and push any unsynced local zones
  useEffect(() => {
    let cancelled = false;
    async function syncZones() {
      const remote = await fetchSharedZoneHours();
      if (cancelled || !remote) return;

      const localZones = loadParkingState().zoneHours;
      const missingRemote = Object.values(localZones).filter(
        (entry) => !remote[entry.zone],
      );

      if (missingRemote.length > 0) {
        const ok = await upsertManySharedZoneHours(missingRemote);
        if (!cancelled && ok) {
          showToast(
            `Synced ${missingRemote.length} saved ${missingRemote.length === 1 ? "zone" : "zones"} for everyone`,
          );
        }
      }

      if (cancelled) return;
      setStored((prev) => ({
        ...prev,
        zoneHours: {
          ...prev.zoneHours,
          ...remote,
        },
      }));
    }

    void syncZones();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // Initialize MapLibre GL map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: mapContainerRef.current,
        style: {
          version: 8,
          glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
          sources: {
            osm: {
              type: "raster",
              tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
              tileSize: 256,
              attribution:
                "&copy; OpenStreetMap contributors · Data: Chicago Data Portal",
            },
          },
          layers: [
            {
              id: "basemap",
              type: "raster",
              source: "osm",
              paint: {
                "raster-saturation": -0.9,
                "raster-brightness-max": 0.42,
                "raster-contrast": 0.25,
              },
            },
          ],
        },
        center: CHICAGO_CENTER,
        zoom: 14.5,
        minZoom: 10,
        maxZoom: 19,
      });
    } catch (err) {
      setMapError(
        err instanceof Error ? err.message : "WebGL map failed to initialize.",
      );
      return;
    }

    map.on("error", (ev) => {
      const msg =
        (ev as { error?: { message?: string } })?.error?.message ?? "";
      if (msg && !msg.includes("AbortError") && !msg.includes("tile")) {
        setMapError(msg);
      }
    });

    map.addControl(
      new NavigationControl({ showCompass: false }),
      "bottom-right",
    );

    map.once("style.load", () => {
      // 1. Free street blocks (every non-permit street in Chicago, visible at all zooms)
      map.addSource("free-blocks", {
        type: "geojson",
        promoteId: "id",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "free-blocks-line",
        type: "line",
        source: "free-blocks",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": COLOR_FREE,
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            10,
            1,
            13,
            2.4,
            15,
            4,
            17,
            6.5,
          ],
          "line-opacity": 0.9,
        },
      });

      // 2. Residential permit blocks (loaded via main-thread fetch so MapLibre blob worker never fails on relative URLs)
      map.addSource("permit-blocks", {
        type: "geojson",
        promoteId: "id",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "permit-blocks-line",
        type: "line",
        source: "permit-blocks",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": COLOR_UNKNOWN,
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            11,
            2,
            14,
            4,
            17,
            7,
          ],
          "line-opacity": 0.95,
        },
      });
      map.addLayer({
        id: "permit-blocks-label",
        type: "symbol",
        source: "permit-blocks",
        minzoom: 14,
        layout: {
          "symbol-placement": "line",
          "text-field": ["concat", "Z", ["get", "zn"]],
          "text-font": ["Noto Sans Bold"],
          "text-size": 11,
          "symbol-spacing": 140,
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": COLOR_UNKNOWN,
          "text-halo-color": "#0b0b0c",
          "text-halo-width": 2,
        },
      });

      // 2b. Metered street blocks (from Chicago Parking Meters dataset)
      map.addSource("meter-blocks", {
        type: "geojson",
        promoteId: "id",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "meter-blocks-line",
        type: "line",
        source: "meter-blocks",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": COLOR_METER,
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            11,
            2,
            14,
            4.5,
            17,
            7.5,
          ],
          "line-opacity": 1,
        },
      });
      map.addLayer({
        id: "meter-blocks-label",
        type: "symbol",
        source: "meter-blocks",
        minzoom: 14.5,
        layout: {
          "symbol-placement": "line",
          "text-field": "METER",
          "text-font": ["Noto Sans Bold"],
          "text-size": 10,
          "symbol-spacing": 160,
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#93c5fd",
          "text-halo-color": "#0b0b0c",
          "text-halo-width": 2,
        },
      });

      // 3. User-drawn manual metered blocks
      map.addSource("drawn-meters", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "drawn-meters-line",
        type: "line",
        source: "drawn-meters",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": COLOR_METER,
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            11,
            3,
            15,
            6,
          ],
          "line-opacity": 1,
        },
      });
      map.addLayer({
        id: "drawn-meters-label",
        type: "symbol",
        source: "drawn-meters",
        minzoom: 13.5,
        layout: {
          "symbol-placement": "line",
          "text-field": "METER",
          "text-font": ["Noto Sans Bold"],
          "text-size": 11,
          "symbol-spacing": 120,
        },
        paint: {
          "text-color": "#ffffff",
          "text-halo-color": "#1d4ed8",
          "text-halo-width": 2,
        },
      });

      // 4. Winter Overnight Ban (red overlay)
      map.addSource("winter-ban", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "winter-ban-line",
        type: "line",
        source: "winter-ban",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": COLOR_BAN,
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            10,
            2.5,
            15,
            5,
          ],
          "line-dasharray": [2, 1.5],
          "line-opacity": 0.55,
        },
      });
      map.addLayer({
        id: "winter-ban-label",
        type: "symbol",
        source: "winter-ban",
        minzoom: 12.5,
        layout: {
          "symbol-placement": "line",
          "text-field": "3AM–7AM WINTER BAN",
          "text-font": ["Noto Sans Bold"],
          "text-size": 11,
          "symbol-spacing": 240,
        },
        paint: {
          "text-color": "#fca5a5",
          "text-halo-color": "#0b0b0c",
          "text-halo-width": 2,
        },
      });

      // 5. 2-Inch Snow Ban Routes (red overlay)
      map.addSource("snow-routes", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "snow-routes-line",
        type: "line",
        source: "snow-routes",
        layout: {
          "line-cap": "round",
          "line-join": "round",
          visibility: "none",
        },
        paint: {
          "line-color": COLOR_BAN,
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            10,
            2,
            15,
            4.5,
          ],
          "line-opacity": 0.85,
        },
      });
      map.addLayer({
        id: "snow-routes-label",
        type: "symbol",
        source: "snow-routes",
        minzoom: 12.5,
        layout: {
          "symbol-placement": "line",
          "text-field": '2" SNOW ROUTE',
          "text-font": ["Noto Sans Bold"],
          "text-size": 11,
          "symbol-spacing": 240,
          visibility: "none",
        },
        paint: {
          "text-color": "#fca5a5",
          "text-halo-color": "#0b0b0c",
          "text-halo-width": 2,
        },
      });

      // Hover cursor
      for (const layerId of [
        "permit-blocks-line",
        "meter-blocks-line",
        "free-blocks-line",
      ]) {
        map.on("mouseenter", layerId, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", layerId, () => {
          map.getCanvas().style.cursor = "";
        });
      }

      setMapReady(true);

      const loadGeoJsonIntoSource = async (url: string, sourceId: string) => {
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} loading ${url}`);
        }
        const geojson = (await res.json()) as {
          type: "FeatureCollection";
          features: Array<{ id?: unknown; properties: Record<string, unknown>; geometry: unknown; type: "Feature" }>;
        };
        if (!mapRef.current) return;
        // Remove string top-level feature.id so MapLibre promoteId handles IDs cleanly
        if (Array.isArray(geojson.features)) {
          for (const f of geojson.features) {
            if (typeof f.id === "string") {
              delete f.id;
            }
          }
        }
        const src = mapRef.current.getSource(sourceId) as
          | GeoJSONSource
          | undefined;
        if (src) {
          src.setData(geojson as GeoJSON.FeatureCollection);
        }
      };

      // Load permit zones + metered blocks + winter/snow bans immediately
      Promise.all([
        loadGeoJsonIntoSource("/data/permit-blocks.geojson", "permit-blocks"),
        loadGeoJsonIntoSource("/data/meter-blocks.geojson", "meter-blocks"),
        loadGeoJsonIntoSource("/data/winter-ban.geojson", "winter-ban"),
        loadGeoJsonIntoSource("/data/snow-routes.geojson", "snow-routes"),
      ]).catch((err) => {
        setMapError(
          err instanceof Error ? err.message : "Failed to load parking layers.",
        );
      });

      // Lazy-load free blocks right after
      loadGeoJsonIntoSource("/data/free-blocks.geojson", "free-blocks")
        .then(() => setFreeLoaded(true))
        .catch(() => {
          // Ignore optional free-blocks background error
        });
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Handle map clicks (either draw metered block or inspect clicked street block)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    function handleClick(e: MapMouseEvent) {
      if (drawMeterMode) {
        const pt: [number, number] = [
          Number(e.lngLat.lng.toFixed(5)),
          Number(e.lngLat.lat.toFixed(5)),
        ];
        if (!drawStartPt) {
          setDrawStartPt(pt);
          showToast("Tap end point of metered block");
        } else {
          const newBlock: DrawnMeteredBlock = {
            id: `drawn-${Date.now()}`,
            label: "Manual metered block",
            coordinates: [drawStartPt, pt],
            createdAt: new Date().toISOString(),
          };
          setStored((prev) => ({
            ...prev,
            drawnMeteredBlocks: [...prev.drawnMeteredBlocks, newBlock],
          }));
          setDrawStartPt(null);
          setDrawMeterMode(false);
          showToast("Metered block added");
        }
        return;
      }

      const activeMap = mapRef.current;
      if (!activeMap) return;
      const features = activeMap.queryRenderedFeatures(e.point, {
        layers: ["meter-blocks-line", "permit-blocks-line", "free-blocks-line"],
      });
      const hit = features[0];
      if (!hit || !hit.properties) {
        setSelectedBlock(null);
        return;
      }

      const p = hit.properties as Record<string, unknown>;
      const props: ParkingBlockProps = {
        id: String(p.id ?? ""),
        st: String(p.st ?? "Unknown street"),
        sd: String(p.sd ?? "B"),
        lo: Number(p.lo ?? 0),
        hi: Number(p.hi ?? 0),
        zn: p.zn ? String(p.zn) : null,
        wd: p.wd ? String(p.wd) : null,
        bf: Number(p.bf ?? 0),
        mt: Number(p.mt ?? 0),
        mc: Number(p.mc ?? 0),
      };

      setSelectedBlock({
        props,
        lng: e.lngLat.lng,
        lat: e.lngLat.lat,
      });
    }

    map.on("click", handleClick);
    return () => {
      map.off("click", handleClick);
    };
  }, [drawMeterMode, drawStartPt, mapReady, showToast]);

  // Sync user-drawn metered blocks source
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("drawn-meters") as GeoJSONSource | undefined;
    if (!src) return;

    const features = stored.drawnMeteredBlocks.map((b) => {
      const midLng =
        (b.coordinates[0][0] + b.coordinates[b.coordinates.length - 1][0]) / 2;
      const midLat =
        (b.coordinates[0][1] + b.coordinates[b.coordinates.length - 1][1]) / 2;
      const meterState = isMeterActiveAt(
        midLng,
        midLat,
        activeDate,
        METER_RULES,
      );
      return {
        type: "Feature" as const,
        properties: {
          id: b.id,
          active: meterState.active ? 1 : 0,
        },
        geometry: {
          type: "LineString" as const,
          coordinates: b.coordinates,
        },
      };
    });

    src.setData({ type: "FeatureCollection", features });
  }, [activeDate, mapReady, stored.drawnMeteredBlocks]);

  // Instant GPU recoloring whenever time, zone hours, manual meters, or filters change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    // Classify every known zone right now
    const activeZones: string[] = [];
    const freeZones: string[] = [];

    for (const [zone, entry] of Object.entries(stored.zoneHours)) {
      const state = isZoneRestrictedAt(entry, activeDate);
      if (state === "active") activeZones.push(zone);
      else if (state === "inactive") freeZones.push(zone);
    }

    // Check central vs neighborhood meter active state at this time
    const neighborhoodMeterActive = isMeterActiveAt(
      -87.7,
      41.92,
      activeDate,
      METER_RULES,
    ).active;
    const centralMeterActive = isMeterActiveAt(
      -87.629,
      41.882,
      activeDate,
      METER_RULES,
    ).active;
    const meteredIds = stored.meteredBlockIds;

    // Dataset meter-blocks layer (distinguishes central/downtown vs neighborhood automatically!)
    map.setLayoutProperty(
      "meter-blocks-line",
      "visibility",
      showMeters ? "visible" : "none",
    );
    map.setLayoutProperty(
      "meter-blocks-label",
      "visibility",
      showMeters ? "visible" : "none",
    );
    // Always render metered roads as solid blue so they stand out clearly at any hour
    map.setPaintProperty("meter-blocks-line", "line-color", COLOR_METER);
    if (onlyFreeNow) {
      if (centralMeterActive && neighborhoodMeterActive) {
        map.setFilter("meter-blocks-line", ["==", ["get", "id"], "__none__"]);
        map.setFilter("meter-blocks-label", ["==", ["get", "id"], "__none__"]);
      } else if (centralMeterActive && !neighborhoodMeterActive) {
        map.setFilter("meter-blocks-line", ["==", ["get", "mc"], 0]);
        map.setFilter("meter-blocks-label", ["==", ["get", "mc"], 0]);
      } else if (!centralMeterActive && neighborhoodMeterActive) {
        map.setFilter("meter-blocks-line", ["==", ["get", "mc"], 1]);
        map.setFilter("meter-blocks-label", ["==", ["get", "mc"], 1]);
      } else {
        map.setFilter("meter-blocks-line", null);
        map.setFilter("meter-blocks-label", null);
      }
    } else {
      map.setFilter("meter-blocks-line", null);
      map.setFilter("meter-blocks-label", null);
    }

    // Build MapLibre color expression for permit-blocks-line
    const permitColorCases: unknown[] = [];
    if (showMeters && meteredIds.length > 0) {
      permitColorCases.push(
        ["in", ["get", "id"], ["literal", meteredIds]],
        COLOR_METER,
      );
    }
    if (activeZones.length > 0) {
      permitColorCases.push(
        ["in", ["get", "zn"], ["literal", activeZones]],
        COLOR_PERMIT,
      );
    }
    if (freeZones.length > 0) {
      permitColorCases.push(
        ["in", ["get", "zn"], ["literal", freeZones]],
        COLOR_FREE,
      );
    }

    const permitColorExpr: ExpressionSpecification | string =
      permitColorCases.length > 0
        ? (["case", ...permitColorCases, COLOR_UNKNOWN] as ExpressionSpecification)
        : COLOR_UNKNOWN;

    map.setPaintProperty("permit-blocks-line", "line-color", permitColorExpr);
    map.setPaintProperty("permit-blocks-label", "text-color", permitColorExpr);

    // Filter for "Show only free right now" on permit blocks
    if (!showPermits) {
      map.setLayoutProperty("permit-blocks-line", "visibility", "none");
      map.setLayoutProperty("permit-blocks-label", "visibility", "none");
    } else {
      map.setLayoutProperty("permit-blocks-line", "visibility", "visible");
      map.setLayoutProperty("permit-blocks-label", "visibility", "visible");
      if (onlyFreeNow) {
        const freeConditions: unknown[] = [];
        if (freeZones.length > 0) {
          freeConditions.push(["in", ["get", "zn"], ["literal", freeZones]]);
        }
        if (showMeters && !neighborhoodMeterActive && meteredIds.length > 0) {
          freeConditions.push(["in", ["get", "id"], ["literal", meteredIds]]);
        }
        const filterExpr: ExpressionSpecification =
          freeConditions.length === 0
            ? ["==", ["get", "id"], "__none__"]
            : (["any", ...freeConditions] as ExpressionSpecification);
        map.setFilter("permit-blocks-line", filterExpr);
        map.setFilter("permit-blocks-label", filterExpr);
      } else {
        map.setFilter("permit-blocks-line", null);
        map.setFilter("permit-blocks-label", null);
      }
    }

    // Free streets layer (recolor manually metered blocks on free streets)
    if (!showFreeStreets) {
      map.setLayoutProperty("free-blocks-line", "visibility", "none");
    } else {
      map.setLayoutProperty("free-blocks-line", "visibility", "visible");
      if (showMeters && meteredIds.length > 0) {
        map.setPaintProperty("free-blocks-line", "line-color", [
          "case",
          ["in", ["get", "id"], ["literal", meteredIds]],
          COLOR_METER,
          COLOR_FREE,
        ]);
        if (onlyFreeNow && neighborhoodMeterActive) {
          map.setFilter("free-blocks-line", [
            "!",
            ["in", ["get", "id"], ["literal", meteredIds]],
          ]);
        } else {
          map.setFilter("free-blocks-line", null);
        }
      } else {
        map.setPaintProperty("free-blocks-line", "line-color", COLOR_FREE);
        map.setFilter("free-blocks-line", null);
      }
    }

    // Drawn meters layer
    map.setLayoutProperty(
      "drawn-meters-line",
      "visibility",
      showMeters ? "visible" : "none",
    );
    map.setLayoutProperty(
      "drawn-meters-label",
      "visibility",
      showMeters ? "visible" : "none",
    );
    map.setPaintProperty("drawn-meters-line", "line-color", COLOR_METER);
    if (onlyFreeNow) {
      map.setFilter("drawn-meters-line", ["==", ["get", "active"], 0]);
      map.setFilter("drawn-meters-label", ["==", ["get", "active"], 0]);
    } else {
      map.setFilter("drawn-meters-line", null);
      map.setFilter("drawn-meters-label", null);
    }

    // Winter overnight ban & 2-inch snow routes
    map.setLayoutProperty(
      "winter-ban-line",
      "visibility",
      showWinterBan ? "visible" : "none",
    );
    map.setLayoutProperty(
      "winter-ban-label",
      "visibility",
      showWinterBan ? "visible" : "none",
    );
    map.setPaintProperty(
      "winter-ban-line",
      "line-opacity",
      winterBanActiveNow ? 0.95 : 0.45,
    );
    map.setLayoutProperty(
      "snow-routes-line",
      "visibility",
      showSnowRoutes ? "visible" : "none",
    );
    map.setLayoutProperty(
      "snow-routes-label",
      "visibility",
      showSnowRoutes ? "visible" : "none",
    );
  }, [
    activeDate,
    mapReady,
    onlyFreeNow,
    showFreeStreets,
    showMeters,
    showPermits,
    showSnowRoutes,
    showWinterBan,
    stored.meteredBlockIds,
    stored.zoneHours,
    winterBanActiveNow,
  ]);

  function handleResetNow() {
    const n = new Date();
    setDayIndex(n.getDay());
    setTimeMinutes(n.getHours() * 60 + Math.floor(n.getMinutes() / 15) * 15);
  }

  async function handleAddressSearch(e: FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q || !mapRef.current) return;

    setSearching(true);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&viewbox=-87.95,42.03,-87.52,41.64&bounded=1&q=${encodeURIComponent(`${q}, Chicago, IL`)}`;
      const res = await fetch(url);
      const results = (await res.json()) as Array<{
        lat: string;
        lon: string;
        display_name: string;
      }>;

      if (!results || results.length === 0) {
        showToast("Address not found in Chicago");
        return;
      }

      const lat = Number(results[0].lat);
      const lng = Number(results[0].lon);

      mapRef.current.flyTo({ center: [lng, lat], zoom: 16.5, duration: 700 });
      searchMarkerRef.current?.remove();
      searchMarkerRef.current = new Marker({ color: "#d92323" })
        .setLngLat([lng, lat])
        .addTo(mapRef.current);
    } catch {
      showToast("Search failed");
    } finally {
      setSearching(false);
    }
  }

  function handleNearMe() {
    if (!navigator.geolocation || !mapRef.current) {
      showToast("Geolocation unavailable");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lng = pos.coords.longitude;
        const lat = pos.coords.latitude;
        mapRef.current?.flyTo({
          center: [lng, lat],
          zoom: 16.5,
          duration: 700,
        });
        userMarkerRef.current?.remove();
        userMarkerRef.current = new Marker({ color: "#3b82f6" })
          .setLngLat([lng, lat])
          .addTo(mapRef.current!);
      },
      () => showToast("Location permission denied"),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  function handleExportJson() {
    const json = exportParkingJson(stored);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chicago-parking-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Backup JSON exported");
  }

  function handleImportJson(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const next = parseParkingImportJson(String(reader.result ?? ""));
        setStored(next);
        const importedEntries = Object.values(next.zoneHours);
        if (importedEntries.length > 0) {
          void upsertManySharedZoneHours(importedEntries);
        }
        showToast(
          `Imported ${importedEntries.length} zones & ${next.meteredBlockIds.length + next.drawnMeteredBlocks.length} meters`,
        );
      } catch {
        showToast("Invalid JSON backup file");
      }
    };
    reader.readAsText(file);
  }

  function handleToggleMetered(blockId: string) {
    setStored((prev) => {
      const exists = prev.meteredBlockIds.includes(blockId);
      return {
        ...prev,
        meteredBlockIds: exists
          ? prev.meteredBlockIds.filter((id) => id !== blockId)
          : [...prev.meteredBlockIds, blockId],
      };
    });
  }

  function handleSaveZoneHours(entry: ZoneHoursEntry) {
    setStored((prev) => ({
      ...prev,
      zoneHours: {
        ...prev.zoneHours,
        [entry.zone]: entry,
      },
    }));
    void upsertSharedZoneHours(entry).then((ok) => {
      showToast(
        ok
          ? `Saved Zone ${entry.zone} for everyone`
          : `Saved Zone ${entry.zone} locally (cloud sync unavailable)`,
      );
    });
  }

  function handleDeleteZoneHours(zone: string) {
    setStored((prev) => {
      const next = { ...prev.zoneHours };
      delete next[zone];
      return { ...prev, zoneHours: next };
    });
    void deleteSharedZoneHours(zone).then((ok) => {
      showToast(
        ok
          ? `Cleared Zone ${zone} for everyone`
          : `Cleared Zone ${zone} locally`,
      );
    });
  }

  const selectedStatus = useMemo(() => {
    if (!selectedBlock) return null;
    const isDatasetMetered = selectedBlock.props.mt === 1;
    return evaluateBlockStatus({
      props: selectedBlock.props,
      lng: selectedBlock.lng,
      lat: selectedBlock.lat,
      date: activeDate,
      zoneHours: stored.zoneHours,
      isMetered: isDatasetMetered || meteredIdSet.has(selectedBlock.props.id),
      config: METER_RULES,
    });
  }, [activeDate, meteredIdSet, selectedBlock, stored.zoneHours]);

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-bg text-text">
      <div
        ref={mapContainerRef}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      />
      {mapError ? (
        <div
          role="alert"
          className="fixed inset-x-4 top-24 z-40 mx-auto max-w-md border border-danger bg-surface p-4 text-sm text-danger"
        >
          Map error: {mapError}
        </div>
      ) : null}

      {/* Top search & quick actions bar */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 p-3 sm:p-4">
        <div className="mx-auto flex max-w-2xl flex-col gap-2">
          <div className="pointer-events-auto flex items-center gap-2 border border-border-strong bg-bg p-2">
            <span className="hidden shrink-0 bg-accent px-2 py-1 font-brand text-xs font-extrabold italic text-accent-text sm:inline-block">
              Can I park here?
            </span>

            <form
              onSubmit={(e) => void handleAddressSearch(e)}
              className="relative flex flex-1 items-center"
            >
              <Search
                className="pointer-events-none absolute left-2.5 h-4 w-4 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (!val.trim()) {
                    searchMarkerRef.current?.remove();
                    searchMarkerRef.current = null;
                  }
                }}
                placeholder="Search Chicago address..."
                aria-label="Search Chicago address"
                className="min-h-[38px] w-full bg-surface py-1.5 pr-8 pl-8 text-base text-text placeholder:text-muted focus:outline-none sm:text-sm"
              />
              {searching ? (
                <span className="pr-2 font-mono text-[11px] text-muted">
                  ...
                </span>
              ) : searchQuery ? (
                <button
                  type="button"
                  aria-label="Clear search and remove pin"
                  onClick={() => {
                    setSearchQuery("");
                    searchMarkerRef.current?.remove();
                    searchMarkerRef.current = null;
                  }}
                  className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-2 text-muted hover:text-text"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </form>

            <button
              type="button"
              onClick={handleNearMe}
              title="Near me"
              aria-label="Near me"
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center border border-border bg-surface text-text hover:border-border-strong"
            >
              <Crosshair className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setLayersOpen((prev) => !prev)}
              title="Layers & legend"
              aria-label="Layers and legend"
              className={`flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center border transition-colors ${
                layersOpen
                  ? "border-accent bg-accent text-accent-text"
                  : "border-border bg-surface text-text hover:border-border-strong"
              }`}
            >
              <Layers className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyFreeNow((prev) => !prev)}
              className={`cursor-pointer border px-3 py-1.5 text-xs font-medium transition-colors ${
                onlyFreeNow
                  ? "border-[#22c55e] bg-[#22c55e] text-bg"
                  : "border-border-strong bg-bg text-text hover:border-text"
              }`}
            >
              {onlyFreeNow ? "Showing only free now" : "Show only free now"}
            </button>

            {winterBanActiveNow && showWinterBan ? (
              <span className="border border-[#ef4444] bg-bg px-2.5 py-1.5 font-mono text-xs text-[#ef4444]">
                Winter overnight ban active (3am–7am)
              </span>
            ) : null}

            {drawMeterMode ? (
              <button
                type="button"
                onClick={() => {
                  setDrawMeterMode(false);
                  setDrawStartPt(null);
                }}
                className="cursor-pointer border border-[#3b82f6] bg-[#3b82f6] px-3 py-1.5 text-xs font-medium text-white"
              >
                {drawStartPt ? "Tap end point (Cancel)" : "Tap start point (Cancel)"}
              </button>
            ) : null}

            {statusToast ? (
              <span className="border border-border-strong bg-surface px-3 py-1.5 text-xs text-text">
                {statusToast}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Layers, Legend & JSON Backup Drawer */}
      {layersOpen ? (
        <div className="fixed top-28 right-3 left-3 z-30 max-h-[60dvh] overflow-y-auto border border-border-strong bg-surface p-4 sm:left-auto sm:right-4 sm:w-80">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-text">
                Layers & Legend
              </h2>
              <button
                type="button"
                onClick={() => setLayersOpen(false)}
                className="cursor-pointer text-muted hover:text-text"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-[#22c55e]" />
                <span>Free now</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-[#eab308]" />
                <span>Permit active</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-[#3b82f6]" />
                <span>Meter active</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-[#71717a]" />
                <span>Unknown hours</span>
              </div>
              <div className="col-span-2 flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-[#ef4444]" />
                <span>Winter ban / 2" snow route</span>
              </div>
            </div>

            <div className="space-y-2 border-t border-border pt-3 text-xs">
              <label className="flex cursor-pointer items-center justify-between py-1">
                <span>Residential permit zones</span>
                <input
                  type="checkbox"
                  checked={showPermits}
                  onChange={(e) => setShowPermits(e.target.checked)}
                  className="accent-accent"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between py-1">
                <span>
                  Free residential streets {!freeLoaded ? "(loading...)" : ""}
                </span>
                <input
                  type="checkbox"
                  checked={showFreeStreets}
                  onChange={(e) => setShowFreeStreets(e.target.checked)}
                  className="accent-accent"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between py-1">
                <span>
                  Manual metered blocks (
                  {stored.meteredBlockIds.length +
                    stored.drawnMeteredBlocks.length}
                  )
                </span>
                <input
                  type="checkbox"
                  checked={showMeters}
                  onChange={(e) => setShowMeters(e.target.checked)}
                  className="accent-accent"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between py-1">
                <span>Winter overnight ban (3am–7am)</span>
                <input
                  type="checkbox"
                  checked={showWinterBan}
                  onChange={(e) => setShowWinterBan(e.target.checked)}
                  className="accent-accent"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between py-1">
                <span>2-inch snow ban routes</span>
                <input
                  type="checkbox"
                  checked={showSnowRoutes}
                  onChange={(e) => setShowSnowRoutes(e.target.checked)}
                  className="accent-accent"
                />
              </label>
            </div>

            <div className="space-y-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => {
                  setDrawMeterMode(true);
                  setDrawStartPt(null);
                  setLayersOpen(false);
                  showToast("Tap start point of metered block");
                }}
                className="flex w-full cursor-pointer items-center justify-center gap-2 border border-border bg-bg px-3 py-2 text-xs font-medium text-text hover:border-border-strong"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Draw metered block</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="flex cursor-pointer items-center justify-center gap-1.5 border border-border bg-bg px-3 py-2 text-xs text-muted hover:border-border-strong hover:text-text"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="flex cursor-pointer items-center justify-center gap-1.5 border border-border bg-bg px-3 py-2 text-xs text-muted hover:border-border-strong hover:text-text"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Import JSON</span>
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json"
                  onChange={handleImportJson}
                  className="hidden"
                />
              </div>

              <p className="font-mono text-[11px] text-muted">
                Saved zones: {Object.keys(stored.zoneHours).length} · Meters:{" "}
                {stored.meteredBlockIds.length +
                  stored.drawnMeteredBlocks.length}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* Bottom Always-Visible Legend + Time Control Dock */}
      {!selectedBlock ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 p-3 sm:p-4">
          <div className="pointer-events-auto mx-auto max-w-xl space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border border-border-strong bg-bg px-3 py-2 text-[11px] text-text">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 bg-[#22c55e]" />
                Free
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 bg-[#eab308]" />
                Permit active
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 bg-[#3b82f6]" />
                Meter
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 bg-[#a1a1aa]" />
                Zone (check sign)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 bg-[#ef4444]" />
                Ban / Snow
              </span>
            </div>

            <div className="space-y-2.5 border border-border-strong bg-bg p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
                <span className="font-mono text-sm font-semibold tabular-nums text-text">
                  {ALL_DAYS[dayIndex]} · {formatSliderTime(timeMinutes)}
                </span>
              </div>

              <button
                type="button"
                onClick={handleResetNow}
                className="cursor-pointer border border-accent bg-accent px-2.5 py-1 text-xs font-medium text-accent-text hover:bg-accent-hover"
              >
                Now
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1">
              {ALL_DAYS.map((day: DayOfWeek, idx) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => setDayIndex(idx)}
                  className={`cursor-pointer border py-1 font-mono text-xs transition-colors ${
                    dayIndex === idx
                      ? "border-text bg-text text-bg"
                      : "border-border bg-surface text-muted hover:text-text"
                  }`}
                >
                  {day}
                </button>
              ))}
            </div>

            <input
              type="range"
              aria-label="Time of day"
              min={0}
              max={1425}
              step={15}
              value={timeMinutes}
              onChange={(e) => setTimeMinutes(Number(e.target.value))}
              className="w-full accent-accent"
            />
            </div>
          </div>
        </div>
      ) : null}

      {/* Block Inspector Sheet */}
      {selectedBlock && selectedStatus ? (
        <BlockInspector
          block={selectedBlock.props}
          lat={selectedBlock.lat}
          lng={selectedBlock.lng}
          status={selectedStatus}
          existingHours={
            selectedBlock.props.zn
              ? stored.zoneHours[selectedBlock.props.zn]
              : undefined
          }
          isMetered={
            selectedBlock.props.mt === 1 ||
            meteredIdSet.has(selectedBlock.props.id)
          }
          onToggleMetered={handleToggleMetered}
          onSaveZoneHours={handleSaveZoneHours}
          onDeleteZoneHours={handleDeleteZoneHours}
          onClose={() => setSelectedBlock(null)}
        />
      ) : null}
    </div>
  );
}

export default ParkingPage;
