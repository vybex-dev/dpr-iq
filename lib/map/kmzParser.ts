import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";

export interface ChainagePoint {
  label: string;
  km: number;
  lat: number;
  lng: number;
}

export interface HorizontalCurve {
  startKm: number;
  endKm: number;
  lengthM: number;
  minRadiusM: number;
  avgRadiusM: number;
  direction: "left" | "right";
}

export interface ParsedAlignmentData {
  name: string;
  startKm: number;
  endKm: number;
  totalLengthKm: number;
  computedLengthKm: number;
  centerline: Array<[number, number]>;
  chainageMarkers5km: ChainagePoint[];
  chainagePoints: ChainagePoint[];
  routeLineCount: number;
  horizontalCurves: HorizontalCurve[];
}

/**
 * Parses chainage strings like "116+670", "Km 124+350", "Ch. 132.500", "140.25 km"
 * into numeric kilometers. Requires explicit chainage markers (+, Km, Ch.) so
 * numbers like "IRC:37", "4-Laning", or "7 documents" are never misparsed.
 */
export function parseChainageKm(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const s = raw.trim();

  // Match "116+670" or "Km 116+670" or "Ch. 116 + 670"
  const plusMatch = s.match(/(\d{1,4})\s*\+\s*(\d{2,3}(?:\.\d+)?)/);
  if (plusMatch) {
    const km = Number(plusMatch[1]);
    const m = Number(plusMatch[2]);
    if (Number.isFinite(km) && Number.isFinite(m)) {
      return Number((km + m / 1000).toFixed(3));
    }
  }

  // Match explicit "Km 124.35" or "Ch. 124.35" or "124.35 km"
  const kmPrefixMatch = s.match(/\b(?:km|ch\.?|chainage)\s*[:.]?\s*(\d{1,4}(?:\.\d+)?)\b/i);
  if (kmPrefixMatch) {
    const val = Number(kmPrefixMatch[1]);
    if (Number.isFinite(val) && val >= 0 && val <= 2500) {
      return Number(val.toFixed(3));
    }
  }

  const kmSuffixMatch = s.match(/\b(\d{1,4}(?:\.\d+)?)\s*km\b/i);
  if (kmSuffixMatch) {
    const val = Number(kmSuffixMatch[1]);
    if (Number.isFinite(val) && val >= 0 && val <= 2500) {
      return Number(val.toFixed(3));
    }
  }

  return null;
}

export function formatChainageKm(km: number): string {
  const wholeKm = Math.floor(km);
  const meters = Math.round((km - wholeKm) * 1000);
  return `${wholeKm}+${String(meters).padStart(3, "0")}`;
}

/**
 * Linearly interpolates [lat, lng] along sorted chainagePoints for a given km.
 */
export function interpolateCoordAtKm(
  points: ChainagePoint[],
  km: number
): [number, number] | null {
  if (points.length === 0) return null;
  if (km <= points[0].km) return [points[0].lat, points[0].lng];
  const last = points[points.length - 1];
  if (km >= last.km) return [last.lat, last.lng];

  // Binary search for bracketing segment
  let lo = 0;
  let hi = points.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].km <= km) lo = mid;
    else hi = mid;
  }

  const p0 = points[lo];
  const p1 = points[hi];
  const span = p1.km - p0.km;
  if (span <= 0) return [p0.lat, p0.lng];

  const t = (km - p0.km) / span;
  return [p0.lat + (p1.lat - p0.lat) * t, p0.lng + (p1.lng - p0.lng) * t];
}

function parseCoordinateTuples(raw: unknown): Array<[number, number]> {
  if (typeof raw !== "string") return [];
  const coords: Array<[number, number]> = [];
  const tokens = raw.trim().split(/\s+/);
  for (const tok of tokens) {
    const parts = tok.split(",");
    if (parts.length < 2) continue;
    const lng = Number(parts[0]);
    const lat = Number(parts[1]);
    // Filter out AutoCAD's 0,0,0 origin artifact and invalid coordinates
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      (Math.abs(lat) < 0.001 && Math.abs(lng) < 0.001) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      continue;
    }
    coords.push([lat, lng]);
  }
  return coords;
}

function asArray<T>(val: T | T[] | undefined): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

interface KMLPlacemark {
  name?: string | number;
  Point?: { coordinates?: string };
  LineString?: { coordinates?: string };
  MultiGeometry?: {
    Point?: Array<{ coordinates?: string }> | { coordinates?: string };
    LineString?: Array<{ coordinates?: string }> | { coordinates?: string };
  };
}

interface KMLNode {
  name?: string;
  Folder?: KMLNode | KMLNode[];
  Placemark?: KMLPlacemark | KMLPlacemark[];
}

function collectPlacemarks(node: KMLNode | undefined, out: KMLPlacemark[]) {
  if (!node || typeof node !== "object") return;
  for (const pm of asArray(node.Placemark)) {
    out.push(pm);
  }
  for (const folder of asArray(node.Folder)) {
    collectPlacemarks(folder, out);
  }
}

/**
 * Projects lat/lng points onto a local tangent plane (meters) and extracts
 * horizontal curve segments (radii & lengths) via 3-point circumcircle fitting.
 */
function analyzeHorizontalGeometry(
  centerline: Array<[number, number]>,
  chainagePoints: ChainagePoint[]
): { computedLengthKm: number; horizontalCurves: HorizontalCurve[] } {
  if (centerline.length < 3) {
    return { computedLengthKm: 0, horizontalCurves: [] };
  }

  const lat0 =
    centerline.reduce((acc, p) => acc + p[0], 0) / centerline.length;
  const lng0 =
    centerline.reduce((acc, p) => acc + p[1], 0) / centerline.length;
  const cosLat = Math.cos((lat0 * Math.PI) / 180);

  const xy = centerline.map(([lat, lng]) => ({
    x: (lng - lng0) * 111320 * cosLat,
    y: (lat - lat0) * 110540,
  }));

  const cumDistM: number[] = [0];
  for (let i = 1; i < xy.length; i++) {
    const dx = xy[i].x - xy[i - 1].x;
    const dy = xy[i].y - xy[i - 1].y;
    cumDistM.push(cumDistM[i - 1] + Math.hypot(dx, dy));
  }
  const computedLengthKm = Number((cumDistM[cumDistM.length - 1] / 1000).toFixed(3));

  const getKmAt = (idx: number): number => {
    if (chainagePoints.length === centerline.length) {
      return chainagePoints[idx].km;
    }
    const baseKm = chainagePoints[0]?.km ?? 0;
    return Number((baseKm + cumDistM[idx] / 1000).toFixed(3));
  };

  interface SamplePoint {
    idx: number;
    radiusM: number;
    direction: "left" | "right";
  }

  const samples: SamplePoint[] = [];
  for (let i = 1; i < xy.length - 1; i++) {
    const p1 = xy[i - 1];
    const p2 = xy[i];
    const p3 = xy[i + 1];

    const a = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const b = Math.hypot(p3.x - p2.x, p3.y - p2.y);
    const c = Math.hypot(p3.x - p1.x, p3.y - p1.y);
    if (a < 5 || b < 5 || c < 10) continue;

    const cross = (p2.x - p1.x) * (p3.y - p1.y) - (p2.y - p1.y) * (p3.x - p1.x);
    const area2 = Math.abs(cross);
    if (area2 < 1e-3) continue;

    const radiusM = (a * b * c) / (2 * area2);
    // Treat R < 3000 m as a horizontal curve (R >= 3000 m is effectively tangent)
    if (radiusM >= 3000 || radiusM < 15) continue;

    samples.push({
      idx: i,
      radiusM,
      direction: cross > 0 ? "left" : "right",
    });
  }

  // Group consecutive curved samples with same direction into curves
  const curves: HorizontalCurve[] = [];
  let group: SamplePoint[] = [];

  const flushGroup = () => {
    if (group.length < 2) {
      group = [];
      return;
    }
    const firstIdx = Math.max(0, group[0].idx - 1);
    const lastIdx = Math.min(xy.length - 1, group[group.length - 1].idx + 1);
    const lengthM = Math.round(cumDistM[lastIdx] - cumDistM[firstIdx]);
    const radii = group.map((g) => g.radiusM).sort((a, b) => a - b);
    // Use 25th percentile to avoid single-vertex GPS jitter spikes while capturing tightest curve
    const minIdx = Math.min(radii.length - 1, Math.floor(radii.length * 0.25));
    const minRadiusM = Math.round(radii[minIdx]);
    const avgRadiusM = Math.round(
      radii.reduce((acc, r) => acc + r, 0) / radii.length
    );

    if (lengthM >= 50) {
      curves.push({
        startKm: getKmAt(firstIdx),
        endKm: getKmAt(lastIdx),
        lengthM,
        minRadiusM,
        avgRadiusM,
        direction: group[0].direction,
      });
    }
    group = [];
  };

  for (const s of samples) {
    const prev = group[group.length - 1];
    if (
      prev &&
      s.direction === prev.direction &&
      s.idx - prev.idx <= 2
    ) {
      group.push(s);
    } else {
      flushGroup();
      group.push(s);
    }
  }
  flushGroup();

  return { computedLengthKm, horizontalCurves: curves };
}

/**
 * Parses a KML XML string using fast-xml-parser.
 */
export function parseKMLString(
  kmlXml: string,
  fallbackName = "Highway Alignment"
): ParsedAlignmentData {
  const parser = new XMLParser({
    ignoreAttributes: true,
    trimValues: true,
  });
  const parsed = parser.parse(kmlXml) as {
    kml?: { Document?: KMLNode; Folder?: KMLNode };
  };

  const doc = parsed.kml?.Document ?? parsed.kml?.Folder;
  const name =
    typeof doc?.name === "string" && doc.name.trim()
      ? doc.name.trim()
      : fallbackName;

  const placemarks: KMLPlacemark[] = [];
  collectPlacemarks(doc, placemarks);

  const chainagePoints: ChainagePoint[] = [];
  const lineStrings: Array<Array<[number, number]>> = [];

  for (const pm of placemarks) {
    const label = pm.name !== undefined ? String(pm.name).trim() : "";

    // Point geometry (chainage markers like 116+670)
    const pointCoordsRaw = pm.Point?.coordinates;
    if (pointCoordsRaw) {
      const tuples = parseCoordinateTuples(pointCoordsRaw);
      if (tuples.length > 0) {
        const km = /^\d+\+\d{1,3}$/.test(label)
          ? parseChainageKm(label)
          : null;
        if (km !== null) {
          chainagePoints.push({
            label,
            km,
            lat: tuples[0][0],
            lng: tuples[0][1],
          });
        }
      }
    }

    // LineString geometries
    if (pm.LineString?.coordinates) {
      const pts = parseCoordinateTuples(pm.LineString.coordinates);
      if (pts.length >= 2) lineStrings.push(pts);
    }
    if (pm.MultiGeometry?.LineString) {
      for (const ls of asArray(pm.MultiGeometry.LineString)) {
        const pts = parseCoordinateTuples(ls.coordinates);
        if (pts.length >= 2) lineStrings.push(pts);
      }
    }
  }

  // Deduplicate and sort chainage points by km
  const byKm = new Map<number, ChainagePoint>();
  for (const pt of chainagePoints) {
    if (!byKm.has(pt.km)) {
      byKm.set(pt.km, pt);
    }
  }
  const sortedChainagePoints = Array.from(byKm.values()).sort(
    (a, b) => a.km - b.km
  );

  // Build centerline from sorted chainage points if available (cleanest continuous alignment),
  // otherwise fall back to the longest LineString.
  let centerline: Array<[number, number]> = [];
  if (sortedChainagePoints.length >= 2) {
    centerline = sortedChainagePoints.map((p) => [p.lat, p.lng]);
  } else if (lineStrings.length > 0) {
    const longest = lineStrings.reduce((a, b) =>
      b.length > a.length ? b : a
    );
    centerline = longest;
  }

  const startKm = sortedChainagePoints[0]?.km ?? 0;
  const endKm =
    sortedChainagePoints[sortedChainagePoints.length - 1]?.km ?? 0;
  const totalLengthKm =
    sortedChainagePoints.length >= 2
      ? Number((endKm - startKm).toFixed(2))
      : 0;

  // Build 5km chainage markers
  const chainageMarkers5km: ChainagePoint[] = [];
  if (sortedChainagePoints.length > 0) {
    const first5 = Math.ceil(startKm / 5) * 5;
    // Always include start marker
    chainageMarkers5km.push(sortedChainagePoints[0]);

    for (let target = first5; target <= endKm; target += 5) {
      if (Math.abs(target - startKm) < 0.5 || Math.abs(target - endKm) < 0.5) {
        continue;
      }
      // Find closest chainage point within 0.3 km
      let best: ChainagePoint | null = null;
      let bestDiff = Infinity;
      for (const pt of sortedChainagePoints) {
        const diff = Math.abs(pt.km - target);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = pt;
        }
      }
      if (best && bestDiff <= 0.35) {
        chainageMarkers5km.push({
          ...best,
          label: `${target}+000`,
          km: target,
        });
      }
    }

    // Always include end marker
    const last = sortedChainagePoints[sortedChainagePoints.length - 1];
    if (last.km !== sortedChainagePoints[0].km) {
      chainageMarkers5km.push(last);
    }
  }

  const { computedLengthKm, horizontalCurves } = analyzeHorizontalGeometry(
    centerline,
    sortedChainagePoints
  );

  return {
    name,
    startKm,
    endKm,
    totalLengthKm,
    computedLengthKm,
    centerline,
    chainageMarkers5km,
    chainagePoints: sortedChainagePoints,
    routeLineCount: lineStrings.length,
    horizontalCurves,
  };
}

/**
 * Decompresses a KMZ archive and parses its embedded KML using fast-xml-parser.
 */
export async function parseKMZBuffer(
  buffer: ArrayBuffer | Buffer,
  fallbackName = "NH-753B Alignment"
): Promise<ParsedAlignmentData> {
  const MAX_KML_BYTES = 50 * 1024 * 1024;
  const zip = await JSZip.loadAsync(buffer);
  const kmlFileName = Object.keys(zip.files).find((name) =>
    name.toLowerCase().endsWith(".kml")
  );
  if (!kmlFileName) {
    throw new Error("No .kml file found inside the KMZ archive");
  }
  // Zip-bomb guard: refuse archives that declare an oversized KML before inflating it.
  const declared = (zip.files[kmlFileName] as unknown as { _data?: { uncompressedSize?: number } })
    ._data?.uncompressedSize;
  if (typeof declared === "number" && declared > MAX_KML_BYTES) {
    throw new Error("KML inside the KMZ is too large");
  }
  const kmlXml = await zip.files[kmlFileName].async("string");
  if (kmlXml.length > MAX_KML_BYTES) throw new Error("KML inside the KMZ is too large");
  return parseKMLString(kmlXml, fallbackName);
}
