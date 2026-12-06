import fs from "node:fs";
import path from "node:path";

// Full Parking Permit Zones dataset (9,947 ACTIVE rows; qiag-khha is a small filtered subset)
const PERMITS_URL = "https://data.cityofchicago.org/resource/u9xt-hiju.json";
// Street Center Lines (pr57-gg9e, backing dataset for map 6imu-meau)
const STREETS_CSV_URL =
  "https://data.cityofchicago.org/api/views/pr57-gg9e/rows.csv?accessType=DOWNLOAD";
// Winter Overnight Parking Restrictions (3am-7am, Dec 1 - Apr 1)
const WINTER_BAN_URL =
  "https://data.cityofchicago.org/api/geospatial/mcad-r2g5?method=export&format=GeoJSON";
// 2-Inch Snow Route Parking Restrictions
const SNOW_ROUTES_URL =
  "https://data.cityofchicago.org/api/geospatial/i6k4-giaj?method=export&format=GeoJSON";
// Community-archived Chicago Parking Meters (pay boxes, 2019 snapshot with address + coords)
const METERS_URL =
  "https://raw.githubusercontent.com/stevevance/Chicago-Parking-Meters/master/chicago_parking_meters_2019-06-26.geojson";

// Central/Downtown meter boundary (matches src/features/parking/meterRules.ts)
const CENTRAL_BOUNDS = {
  southLat: 41.8673,
  northLat: 41.9103,
  westLng: -87.6475,
  eastLng: -87.58,
};

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "public", "data");
const CSV_PATH = path.join(ROOT, "scripts", "unmatched-permits.csv");

// ~4.5m perpendicular offset at Chicago latitude (~41.88 deg)
const OFFSET_METERS = 4.5;
const METERS_PER_DEG_LAT = 111320;
const METERS_PER_DEG_LNG = 111320 * Math.cos((41.88 * Math.PI) / 180);

const TYPE_MAP = new Map([
  ["AV", "AVE"],
  ["AVE", "AVE"],
  ["AVENUE", "AVE"],
  ["ST", "ST"],
  ["STR", "ST"],
  ["STREET", "ST"],
  ["BLVD", "BLVD"],
  ["BOULEVARD", "BLVD"],
  ["DR", "DR"],
  ["DRIVE", "DR"],
  ["PL", "PL"],
  ["PLACE", "PL"],
  ["RD", "RD"],
  ["ROAD", "RD"],
  ["CT", "CT"],
  ["COURT", "CT"],
  ["TER", "TER"],
  ["TERR", "TER"],
  ["TERRACE", "TER"],
  ["PKWY", "PKWY"],
  ["PKY", "PKWY"],
  ["PARKWAY", "PKWY"],
  ["LN", "LN"],
  ["LANE", "LN"],
  ["WAY", "WAY"],
  ["CIR", "CIR"],
  ["CIRCLE", "CIR"],
  ["SQ", "SQ"],
  ["SQUARE", "SQ"],
  ["HWY", "HWY"],
  ["EXPY", "EXPY"],
  ["PLZ", "PLZ"],
  ["ROW", "ROW"],
  ["WALK", "WALK"],
]);

function normDir(val) {
  if (!val) return "";
  const s = String(val).trim().toUpperCase();
  if (s === "NORTH") return "N";
  if (s === "SOUTH") return "S";
  if (s === "EAST") return "E";
  if (s === "WEST") return "W";
  return s.slice(0, 1);
}

function normType(val) {
  if (!val) return "";
  const s = String(val)
    .trim()
    .toUpperCase()
    .replace(/\./g, "");
  return TYPE_MAP.get(s) ?? s;
}

function normName(val) {
  if (!val) return "";
  return String(val)
    .trim()
    .toUpperCase()
    .replace(/[.'’]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^SAINT /, "ST ")
    .replace(/^MT /, "MOUNT ")
    .replace(/^DR MARTIN LUTHER KING JR$/, "KING")
    .replace(/^MARTIN LUTHER KING JR$/, "KING")
    .replace(/^MARTIN LUTHER KING$/, "KING")
    .replace(/^DR MARTIN LUTHER KING$/, "KING")
    .replace(/^MC /, "MC");
}

function toInt(val) {
  if (val === null || val === undefined || val === "") return 0;
  const n = Number.parseInt(String(val), 10);
  return Number.isFinite(n) ? n : 0;
}

function inferParity(explicitParity, low, high) {
  const p = String(explicitParity ?? "")
    .trim()
    .toUpperCase();
  if (p === "O" || p === "ODD") return "O";
  if (p === "E" || p === "EVEN") return "E";
  if (low > 0) return low % 2 === 1 ? "O" : "E";
  if (high > 0) return high % 2 === 1 ? "O" : "E";
  return "B";
}

function roundCoord(n) {
  return Math.round(n * 100000) / 100000;
}

function offsetLine(coords, sideSign) {
  if (!Array.isArray(coords) || coords.length < 2) return coords;
  const out = [];

  for (let i = 0; i < coords.length; i++) {
    const prev = coords[Math.max(0, i - 1)];
    const next = coords[Math.min(coords.length - 1, i + 1)];

    const dxMeters = (next[0] - prev[0]) * METERS_PER_DEG_LNG;
    const dyMeters = (next[1] - prev[1]) * METERS_PER_DEG_LAT;
    const len = Math.hypot(dxMeters, dyMeters);

    if (len < 0.001) {
      out.push([roundCoord(coords[i][0]), roundCoord(coords[i][1])]);
      continue;
    }

    const nx = (-dyMeters / len) * sideSign;
    const ny = (dxMeters / len) * sideSign;

    const lng = coords[i][0] + (nx * OFFSET_METERS) / METERS_PER_DEG_LNG;
    const lat = coords[i][1] + (ny * OFFSET_METERS) / METERS_PER_DEG_LAT;
    out.push([roundCoord(lng), roundCoord(lat)]);
  }

  return out;
}

function perpendicularDistMeters(pt, lineStart, lineEnd) {
  const x = pt[0] * METERS_PER_DEG_LNG;
  const y = pt[1] * METERS_PER_DEG_LAT;
  const x1 = lineStart[0] * METERS_PER_DEG_LNG;
  const y1 = lineStart[1] * METERS_PER_DEG_LAT;
  const x2 = lineEnd[0] * METERS_PER_DEG_LNG;
  const y2 = lineEnd[1] * METERS_PER_DEG_LAT;

  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return Math.hypot(x - x1, y - y1);

  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}

function simplifyCoords(coords, epsilonMeters = 2.0) {
  if (!Array.isArray(coords) || coords.length <= 2) return coords;

  let maxDist = 0;
  let splitIdx = 0;
  const end = coords.length - 1;

  for (let i = 1; i < end; i++) {
    const d = perpendicularDistMeters(coords[i], coords[0], coords[end]);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }

  if (maxDist > epsilonMeters) {
    const left = simplifyCoords(coords.slice(0, splitIdx + 1), epsilonMeters);
    const right = simplifyCoords(coords.slice(splitIdx), epsilonMeters);
    return [...left.slice(0, -1), ...right];
  }

  return [coords[0], coords[end]];
}

function parseCsvLine(line) {
  const fields = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

function parseWktLines(wkt) {
  if (!wkt) return [];
  const matches = wkt.match(/\([^()]+\)/g);
  if (!matches) return [];
  const lines = [];
  for (const group of matches) {
    const inner = group.slice(1, -1).trim();
    const coords = [];
    for (const pair of inner.split(",")) {
      const parts = pair.trim().split(/\s+/);
      if (parts.length >= 2) {
        const lng = Number(parts[0]);
        const lat = Number(parts[1]);
        if (Number.isFinite(lng) && Number.isFinite(lat)) {
          coords.push([lng, lat]);
        }
      }
    }
    if (coords.length >= 2) {
      lines.push(coords);
    }
  }
  return lines;
}

function csvEscape(val) {
  const s = val === null || val === undefined ? "" : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

async function fetchWithRetry(url, retries = 4) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "dacias-disciples-parking/1.0",
        Accept: "*/*",
      },
    });
    if (res.ok) return res;
    if ((res.status === 503 || res.status === 429 || res.status >= 500) && attempt < retries) {
      const waitMs = attempt * 2500;
      console.log(`    HTTP ${res.status} on attempt ${attempt}, retrying in ${waitMs / 1000}s...`);
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  throw new Error(`Failed after ${retries} attempts: ${url}`);
}

async function fetchJson(url) {
  const res = await fetchWithRetry(url);
  return res.json();
}

async function fetchAllActivePermits() {
  const rows = [];
  const limit = 50000;
  let offset = 0;

  while (true) {
    const url = `${PERMITS_URL}?$where=upper(status)='ACTIVE'&$limit=${limit}&$offset=${offset}`;
    const batch = await fetchJson(url);
    rows.push(...batch);
    if (batch.length < limit) break;
    offset += limit;
  }

  return rows;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log("1/4 Downloading ACTIVE residential permit zones (u9xt-hiju)...");
  const permits = await fetchAllActivePermits();
  console.log(`    Downloaded ${permits.length} ACTIVE permit rows.`);

  console.log("2/4 Downloading Street Center Lines CSV (pr57-gg9e)...");
  const csvRes = await fetchWithRetry(STREETS_CSV_URL);
  const csvText = await csvRes.text();
  const csvRows = csvText.split(/\r?\n/).filter((l) => l.length > 0);
  const headers = parseCsvLine(csvRows[0]).map((h) => h.trim().toUpperCase());
  const colIdx = (name) => headers.indexOf(name);

  const iGeom = colIdx("THE_GEOM");
  const iTransId = colIdx("TRANS_ID");
  const iObjId = colIdx("OBJECTID");
  const iPreDir = colIdx("PRE_DIR");
  const iStreetNam = colIdx("STREET_NAM");
  const iStreetTyp = colIdx("STREET_TYP");
  const iLF = colIdx("L_F_ADD");
  const iLT = colIdx("L_T_ADD");
  const iRF = colIdx("R_F_ADD");
  const iRT = colIdx("R_T_ADD");
  const iLPar = colIdx("L_PARITY");
  const iRPar = colIdx("R_PARITY");
  const iClass = colIdx("CLASS");

  console.log(`    Parsed ${csvRows.length - 1} street center line rows.`);

  console.log(
    "3/5 Downloading Winter Overnight Ban (mcad-r2g5), 2-Inch Snow Routes (i6k4-giaj), & Parking Meters...",
  );
  async function fetchJsonWithLocalFallback(url, localPath) {
    try {
      return await fetchJson(url);
    } catch (err) {
      if (fs.existsSync(localPath)) {
        console.log(`    Using cached ${path.basename(localPath)} after portal 503.`);
        return JSON.parse(fs.readFileSync(localPath, "utf8"));
      }
      throw err;
    }
  }
  const [winterBan, snowRoutes, metersGeo] = await Promise.all([
    fetchJsonWithLocalFallback(WINTER_BAN_URL, path.join(OUT_DIR, "winter-ban.geojson")),
    fetchJsonWithLocalFallback(SNOW_ROUTES_URL, path.join(OUT_DIR, "snow-routes.geojson")),
    fetchJson(METERS_URL),
  ]);
  console.log(
    `    Downloaded ${winterBan.features.length} winter ban routes, ${snowRoutes.features.length} snow routes, and ${metersGeo.features.length} meter pay boxes.`,
  );

  console.log("4/5 Building offset block sides and joining permit zones...");
  const sides = [];
  const byDirNameType = new Map();
  const byDirName = new Map();
  const byNameOnly = new Map();

  function addToIndex(map, key, sideObj) {
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push(sideObj);
  }

  // Skip expressways, ramps, alleys
  const SKIP_CLASSES = new Set(["1", "E", "R", "99", "S"]);

  for (let r = 1; r < csvRows.length; r++) {
    const cols = parseCsvLine(csvRows[r]);
    const cls = String(cols[iClass] ?? "").trim().toUpperCase();
    if (SKIP_CLASSES.has(cls)) continue;

    const dir = normDir(cols[iPreDir]);
    const rawName = String(cols[iStreetNam] ?? "").trim();
    const name = normName(rawName);
    const type = normType(cols[iStreetTyp]);
    if (!name) continue;

    const lines = parseWktLines(cols[iGeom]);
    if (lines.length === 0) continue;
    const mainLine = simplifyCoords(
      lines.reduce((a, b) => (b.length > a.length ? b : a), lines[0]),
    );
    if (mainLine.length < 2) continue;

    const transId = String(cols[iTransId] || cols[iObjId] || r);
    const displayStreet = [dir, rawName, type].filter(Boolean).join(" ");

    const rawSides = [
      {
        side: "L",
        sign: 1,
        f: toInt(cols[iLF]),
        t: toInt(cols[iLT]),
        parity: inferParity(cols[iLPar], toInt(cols[iLF]), toInt(cols[iLT])),
      },
      {
        side: "R",
        sign: -1,
        f: toInt(cols[iRF]),
        t: toInt(cols[iRT]),
        parity: inferParity(cols[iRPar], toInt(cols[iRF]), toInt(cols[iRT])),
      },
    ];

    for (const s of rawSides) {
      const low = Math.min(s.f, s.t);
      const high = Math.max(s.f, s.t);
      if (low === 0 && high === 0) continue;

      const coords = offsetLine(mainLine, s.sign);
      const sideObj = {
        id: `${transId}-${s.side}`,
        dir,
        name,
        type,
        street: displayStreet,
        side: s.side,
        parity: s.parity,
        low,
        high,
        zone: null,
        ward: null,
        buffer: false,
        metered: false,
        meterCentral: false,
        coords,
      };

      sides.push(sideObj);
      addToIndex(byDirNameType, `${dir}|${name}|${type}`, sideObj);
      addToIndex(byDirName, `${dir}|${name}`, sideObj);
      addToIndex(byNameOnly, name, sideObj);
    }
  }

  let matchedPermits = 0;
  let matchedStrict = 0;
  let matchedFallbackType = 0;
  let matchedFallbackDir = 0;
  const unmatchedRows = [];
  const unmatchedReasons = new Map();

  function recordUnmatched(row, reason) {
    unmatchedReasons.set(reason, (unmatchedReasons.get(reason) ?? 0) + 1);
    unmatchedRows.push({
      row_id: row.row_id ?? "",
      zone: row.zone ?? "",
      odd_even: row.odd_even ?? "",
      address_range_low: row.address_range_low ?? "",
      address_range_high: row.address_range_high ?? "",
      street_direction: row.street_direction ?? "",
      street_name: row.street_name ?? "",
      street_type: row.street_type ?? "",
      ward_low: row.ward_low ?? "",
      ward_high: row.ward_high ?? "",
      reason,
    });
  }

  function tryMatchCandidates(
    candidates,
    pLow,
    pHigh,
    wantParity,
    zone,
    ward,
    isBuffer,
  ) {
    let hits = 0;
    for (const seg of candidates) {
      if (seg.high < pLow || seg.low > pHigh) continue;
      if (wantParity === "O" && seg.parity === "E") continue;
      if (wantParity === "E" && seg.parity === "O") continue;

      if (!seg.zone || (seg.buffer && !isBuffer)) {
        seg.zone = zone;
        seg.ward = ward;
        seg.buffer = isBuffer;
      }
      hits += 1;
    }
    return hits;
  }

  for (const row of permits) {
    const dir = normDir(row.street_direction);
    const name = normName(row.street_name);
    const type = normType(row.street_type);
    const pLow = toInt(row.address_range_low);
    const pHigh = toInt(row.address_range_high);
    const zone = String(row.zone ?? "").trim();
    const oddEven = String(row.odd_even ?? "")
      .trim()
      .toUpperCase();
    const wantParity =
      oddEven === "O" || oddEven === "ODD"
        ? "O"
        : oddEven === "E" || oddEven === "EVEN"
          ? "E"
          : "B";
    const ward =
      row.ward_low && row.ward_high && row.ward_low !== row.ward_high
        ? `${row.ward_low}-${row.ward_high}`
        : String(row.ward_low ?? row.ward_high ?? "");
    const isBuffer = String(row.buffer ?? "").trim().toUpperCase() === "Y";

    if (!name || (pLow === 0 && pHigh === 0)) {
      recordUnmatched(row, "missing_name_or_range");
      continue;
    }

    const rLow = Math.min(pLow, pHigh);
    const rHigh = Math.max(pLow, pHigh);

    const exactCandidates = byDirNameType.get(`${dir}|${name}|${type}`) ?? [];
    if (
      tryMatchCandidates(
        exactCandidates,
        rLow,
        rHigh,
        wantParity,
        zone,
        ward,
        isBuffer,
      ) > 0
    ) {
      matchedPermits += 1;
      matchedStrict += 1;
      continue;
    }

    const dirNameCandidates = byDirName.get(`${dir}|${name}`) ?? [];
    if (
      tryMatchCandidates(
        dirNameCandidates,
        rLow,
        rHigh,
        wantParity,
        zone,
        ward,
        isBuffer,
      ) > 0
    ) {
      matchedPermits += 1;
      matchedFallbackType += 1;
      continue;
    }

    const nameCandidates = byNameOnly.get(name) ?? [];
    if (
      !dir &&
      tryMatchCandidates(
        nameCandidates,
        rLow,
        rHigh,
        wantParity,
        zone,
        ward,
        isBuffer,
      ) > 0
    ) {
      matchedPermits += 1;
      matchedFallbackDir += 1;
      continue;
    }

    if (dirNameCandidates.length === 0 && nameCandidates.length === 0) {
      recordUnmatched(row, "street_name_not_found");
    } else if (dirNameCandidates.length === 0) {
      recordUnmatched(row, "direction_mismatch");
    } else {
      recordUnmatched(row, "address_range_or_parity_no_overlap");
    }
  }

  // 5/5 Join active parking meter pay boxes to street block sides
  console.log("5/5 Joining Chicago parking meter pay boxes to street blocks...");
  let activeMeters = 0;
  let matchedMeters = 0;

  function parseMeterAddress(addr) {
    if (!addr) return null;
    const m = String(addr)
      .trim()
      .toUpperCase()
      .match(/^(\d+)\s+([NSEW])\s+(.+)$/);
    if (!m) return null;
    const num = Number.parseInt(m[1], 10);
    const dir = normDir(m[2]);
    const restParts = m[3].trim().split(/\s+/);
    let type = "";
    if (restParts.length > 1 && TYPE_MAP.has(restParts[restParts.length - 1].replace(/\./g, ""))) {
      type = normType(restParts.pop());
    }
    const name = normName(restParts.join(" "));
    return {
      num,
      dir,
      name,
      type,
      parity: num % 2 === 1 ? "O" : "E",
    };
  }

  for (const feat of metersGeo.features ?? []) {
    const p = feat.properties ?? {};
    const status = String(p.status ?? "").trim().toUpperCase();
    if (status && status !== "ACTIVE") continue;
    activeMeters += 1;

    const parsed = parseMeterAddress(p.address);
    const coords = feat.geometry?.coordinates;
    const lng = Number(p.longitude ?? coords?.[0] ?? 0);
    const lat = Number(p.latitude ?? coords?.[1] ?? 0);
    const isCentral =
      lat >= CENTRAL_BOUNDS.southLat &&
      lat <= CENTRAL_BOUNDS.northLat &&
      lng >= CENTRAL_BOUNDS.westLng &&
      lng <= CENTRAL_BOUNDS.eastLng;

    let hit = false;
    if (parsed && parsed.name && parsed.num > 0) {
      const candidates =
        byDirNameType.get(`${parsed.dir}|${parsed.name}|${parsed.type}`) ??
        byDirName.get(`${parsed.dir}|${parsed.name}`) ??
        [];
      for (const seg of candidates) {
        if (seg.high < parsed.num || seg.low > parsed.num) continue;
        if (parsed.parity === "O" && seg.parity === "E") continue;
        if (parsed.parity === "E" && seg.parity === "O") continue;
        seg.metered = true;
        seg.meterCentral = isCentral;
        hit = true;
      }
    }
    if (hit) matchedMeters += 1;
  }

  const toFeature = (s) => ({
    type: "Feature",
    properties: {
      id: s.id,
      st: s.street,
      sd: s.parity,
      lo: s.low,
      hi: s.high,
      zn: s.zone,
      wd: s.ward,
      bf: s.buffer ? 1 : 0,
      mt: s.metered ? 1 : 0,
      mc: s.meterCentral ? 1 : 0,
    },
    geometry: {
      type: "LineString",
      coordinates: s.coords,
    },
  });

  const meterFeatures = sides.filter((s) => s.metered).map(toFeature);
  const permitFeatures = sides
    .filter((s) => !s.metered && Boolean(s.zone))
    .map(toFeature);
  const freeFeatures = sides
    .filter((s) => !s.metered && !s.zone)
    .map(toFeature);

  const legacyPath = path.join(OUT_DIR, "parking-blocks.geojson");
  if (fs.existsSync(legacyPath)) {
    fs.unlinkSync(legacyPath);
  }

  const meterPath = path.join(OUT_DIR, "meter-blocks.geojson");
  const permitPath = path.join(OUT_DIR, "permit-blocks.geojson");
  const freePath = path.join(OUT_DIR, "free-blocks.geojson");
  const winterPath = path.join(OUT_DIR, "winter-ban.geojson");
  const snowPath = path.join(OUT_DIR, "snow-routes.geojson");

  fs.writeFileSync(
    meterPath,
    JSON.stringify({ type: "FeatureCollection", features: meterFeatures }),
  );
  fs.writeFileSync(
    permitPath,
    JSON.stringify({ type: "FeatureCollection", features: permitFeatures }),
  );
  fs.writeFileSync(
    freePath,
    JSON.stringify({ type: "FeatureCollection", features: freeFeatures }),
  );
  fs.writeFileSync(winterPath, JSON.stringify(winterBan));
  fs.writeFileSync(snowPath, JSON.stringify(snowRoutes));

  const csvHeaders = [
    "row_id",
    "zone",
    "odd_even",
    "address_range_low",
    "address_range_high",
    "street_direction",
    "street_name",
    "street_type",
    "ward_low",
    "ward_high",
    "reason",
  ];
  const csvOut = [
    csvHeaders.join(","),
    ...unmatchedRows.map((r) =>
      csvHeaders.map((h) => csvEscape(r[h])).join(","),
    ),
  ];
  fs.writeFileSync(CSV_PATH, csvOut.join("\n"));

  const pct =
    permits.length > 0
      ? ((matchedPermits / permits.length) * 100).toFixed(2)
      : "0.00";
  const meterPct =
    activeMeters > 0
      ? ((matchedMeters / activeMeters) * 100).toFixed(2)
      : "0.00";
  const meterMb = (fs.statSync(meterPath).size / (1024 * 1024)).toFixed(2);
  const permitMb = (fs.statSync(permitPath).size / (1024 * 1024)).toFixed(2);
  const freeMb = (fs.statSync(freePath).size / (1024 * 1024)).toFixed(2);

  console.log("\n=== PREPROCESS SUMMARY ===");
  console.log(`ACTIVE permit rows:     ${permits.length}`);
  console.log(
    `Matched permit rows:    ${matchedPermits} (${pct}%) [strict: ${matchedStrict}, type-fallback: ${matchedFallbackType}, dir-fallback: ${matchedFallbackDir}]`,
  );
  console.log(
    `Matched meter payboxes: ${matchedMeters} / ${activeMeters} (${meterPct}%) -> ${meterFeatures.length} metered block-sides`,
  );
  console.log(`Unmatched permit rows:  ${unmatchedRows.length}`);
  for (const [reason, count] of unmatchedReasons.entries()) {
    console.log(`  - ${reason}: ${count}`);
  }
  console.log(
    `Split layers:           meter-blocks.geojson (${meterFeatures.length} features, ${meterMb} MB), permit-blocks.geojson (${permitFeatures.length} features, ${permitMb} MB), free-blocks.geojson (${freeFeatures.length} features, ${freeMb} MB)`,
  );
  console.log(`Unmatched CSV written:  scripts/unmatched-permits.csv`);
}

main().catch((err) => {
  console.error("Preprocess failed:", err);
  process.exit(1);
});
