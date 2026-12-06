import fs from "node:fs";
import path from "node:path";

const METERS_URL =
  "https://raw.githubusercontent.com/stevevance/Chicago-Parking-Meters/master/chicago_parking_meters_2019-06-26.geojson";

const OUT_DIR = path.join(process.cwd(), "public", "data");

const CENTRAL_BOUNDS = {
  southLat: 41.8673,
  northLat: 41.9103,
  westLng: -87.6475,
  eastLng: -87.58,
};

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
  ["PKWY", "PKWY"],
  ["LN", "LN"],
  ["WAY", "WAY"],
  ["CIR", "CIR"],
  ["SQ", "SQ"],
  ["HWY", "HWY"],
  ["PLZ", "PLZ"],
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
  const s = String(val).trim().toUpperCase().replace(/\./g, "");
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
    .replace(/^MC /, "MC");
}

function parseStreetDisplay(st) {
  const parts = String(st ?? "")
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return { dir: "", name: "", type: "" };
  let dir = "";
  if (["N", "S", "E", "W"].includes(parts[0]) && parts.length > 1) {
    dir = parts.shift();
  }
  let type = "";
  if (
    parts.length > 1 &&
    TYPE_MAP.has(parts[parts.length - 1].replace(/\./g, ""))
  ) {
    type = normType(parts.pop());
  }
  return { dir, name: normName(parts.join(" ")), type };
}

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
  if (
    restParts.length > 1 &&
    TYPE_MAP.has(restParts[restParts.length - 1].replace(/\./g, ""))
  ) {
    type = normType(restParts.pop());
  }
  return {
    num,
    dir,
    name: normName(restParts.join(" ")),
    type,
    parity: num % 2 === 1 ? "O" : "E",
  };
}

async function main() {
  console.log("Downloading Chicago Parking Meters GeoJSON...");
  const res = await fetch(METERS_URL, {
    headers: { "User-Agent": "dacias-disciples-parking/1.0" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching meters`);
  const metersGeo = await res.json();

  const permitGeo = JSON.parse(
    fs.readFileSync(path.join(OUT_DIR, "permit-blocks.geojson"), "utf8"),
  );
  const freeGeo = JSON.parse(
    fs.readFileSync(path.join(OUT_DIR, "free-blocks.geojson"), "utf8"),
  );
  const existingMeterPath = path.join(OUT_DIR, "meter-blocks.geojson");
  const existingMeters = fs.existsSync(existingMeterPath)
    ? JSON.parse(fs.readFileSync(existingMeterPath, "utf8")).features
    : [];

  const allFeatures = [
    ...permitGeo.features,
    ...freeGeo.features,
    ...existingMeters,
  ];

  const byDirNameType = new Map();
  const byDirName = new Map();

  function addIndex(map, key, feat) {
    let arr = map.get(key);
    if (!arr) {
      arr = [];
      map.set(key, arr);
    }
    arr.push(feat);
  }

  for (const f of allFeatures) {
    delete f.id;
    f.properties.mt = 0;
    f.properties.mc = 0;
    const parsed = parseStreetDisplay(f.properties.st);
    addIndex(byDirNameType, `${parsed.dir}|${parsed.name}|${parsed.type}`, f);
    addIndex(byDirName, `${parsed.dir}|${parsed.name}`, f);
  }

  let activeMeters = 0;
  let matchedMeters = 0;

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
        const sp = seg.properties;
        if (sp.hi < parsed.num || sp.lo > parsed.num) continue;
        if (parsed.parity === "O" && sp.sd === "E") continue;
        if (parsed.parity === "E" && sp.sd === "O") continue;
        sp.mt = 1;
        sp.mc = isCentral ? 1 : 0;
        hit = true;
      }
    }
    if (hit) matchedMeters += 1;
  }

  const meterFeatures = allFeatures.filter((f) => f.properties.mt === 1);
  const permitFeatures = allFeatures.filter(
    (f) => f.properties.mt !== 1 && Boolean(f.properties.zn),
  );
  const freeFeatures = allFeatures.filter(
    (f) => f.properties.mt !== 1 && !f.properties.zn,
  );

  fs.writeFileSync(
    existingMeterPath,
    JSON.stringify({ type: "FeatureCollection", features: meterFeatures }),
  );
  fs.writeFileSync(
    path.join(OUT_DIR, "permit-blocks.geojson"),
    JSON.stringify({ type: "FeatureCollection", features: permitFeatures }),
  );
  fs.writeFileSync(
    path.join(OUT_DIR, "free-blocks.geojson"),
    JSON.stringify({ type: "FeatureCollection", features: freeFeatures }),
  );

  const meterMb = (
    fs.statSync(existingMeterPath).size /
    (1024 * 1024)
  ).toFixed(2);
  console.log(
    `Matched ${matchedMeters}/${activeMeters} active meter pay boxes -> ${meterFeatures.length} metered block-sides (${meterMb} MB)`,
  );
  console.log(
    `Remaining permit blocks: ${permitFeatures.length}, free blocks: ${freeFeatures.length}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
