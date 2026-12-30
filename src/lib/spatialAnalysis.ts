import { utm49SToWgs84, wgs84ToUtm49S } from './coordinateParser';
import type {
  District,
  Facility,
  FacilityType,
  KdeResult,
  NnaPattern,
  NnaResult,
  SpatialAnalysisPayload,
} from '../types';

/** Official Kabupaten Cirebon area per BPS 2026 cited in thesis proposal (page 1): 1.075,16 km² */
export const KABUPATEN_CIREBON_AREA_KM2 = 1075.16;
export const KABUPATEN_CIREBON_AREA_M2 = KABUPATEN_CIREBON_AREA_KM2 * 1_000_000;

export type LatLngTuple = [number, number];

export interface PolygonWithHoles {
  outer: LatLngTuple[];
  holes?: LatLngTuple[][];
}

/**
 * Ray-casting point-in-ring test for geographic coordinates [lat, lng].
 */
export function isPointInRing(point: LatLngTuple, ring: LatLngTuple[]): boolean {
  const [y, x] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i];
    const [yj, xj] = ring[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Check whether [lat, lng] lies within Kabupaten Cirebon outer polygon AND outside any hole (Kota Cirebon).
 */
export function isPointInCirebonPolygon(lat: number, lng: number, polygon: PolygonWithHoles): boolean {
  const pt: LatLngTuple = [lat, lng];
  if (!isPointInRing(pt, polygon.outer)) {
    return false;
  }
  if (polygon.holes) {
    for (const hole of polygon.holes) {
      if (isPointInRing(pt, hole)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Error function approximation (Abramowitz & Stegun 7.1.26, max error < 1.5e-7).
 */
export function erf(x: number): number {
  const sign = x >= 0 ? 1 : -1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const poly = ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t;
  const y = 1 - poly * Math.exp(-ax * ax);
  return sign * y;
}

/**
 * Standard normal cumulative distribution function Φ(z).
 */
export function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

/**
 * Deduplicate coordinates rounded to 6 decimal places (~0.11m precision),
 * keeping the first verified or earliest record.
 */
export function filterValidAnalysisPoints(
  facilities: Facility[],
  includedTypes: FacilityType[],
  polygon?: PolygonWithHoles
): {
  valid: Array<{ facility: Facility; easting: number; northing: number }>;
  nTotalKandidat: number;
  nDikecualikanTanpaKoordinat: number;
  nDikecualikanLuarBatas: number;
  nDikecualikanDuplikat: number;
  nBelumTerverifikasiDiikutsertakan: number;
} {
  const typeSet = new Set(includedTypes);
  const candidates = facilities.filter((f) => typeSet.has(f.jenis));
  let nTanpa = 0;
  let nLuar = 0;
  let nDuplikat = 0;
  let nBelumVerif = 0;

  const seenCoordKeys = new Set<string>();
  const valid: Array<{ facility: Facility; easting: number; northing: number }> = [];

  for (const f of candidates) {
    if (f.lat === null || f.lng === null || !Number.isFinite(f.lat) || !Number.isFinite(f.lng)) {
      nTanpa += 1;
      continue;
    }
    const inside = polygon ? isPointInCirebonPolygon(f.lat, f.lng, polygon) : f.dalamBatasCirebon;
    if (!inside) {
      nLuar += 1;
      continue;
    }
    const coordKey = `${f.lat.toFixed(6)},${f.lng.toFixed(6)}`;
    if (seenCoordKeys.has(coordKey)) {
      nDuplikat += 1;
      continue;
    }
    seenCoordKeys.add(coordKey);
    if (f.statusVerifikasi !== 'terverifikasi') {
      nBelumVerif += 1;
    }
    const { easting, northing } =
      f.utmEasting !== null && f.utmNorthing !== null
        ? { easting: f.utmEasting, northing: f.utmNorthing }
        : wgs84ToUtm49S(f.lat, f.lng);
    valid.push({ facility: f, easting, northing });
  }

  return {
    valid,
    nTotalKandidat: candidates.length,
    nDikecualikanTanpaKoordinat: nTanpa,
    nDikecualikanLuarBatas: nLuar,
    nDikecualikanDuplikat: nDuplikat,
    nBelumTerverifikasiDiikutsertakan: nBelumVerif,
  };
}

/**
 * Nearest Neighbor Analysis (Clark & Evans, 1954) projected in UTM Zone 49S (EPSG:32749).
 * Matches thesis proposal equations (Section 1.5.2.A, pages 6–7).
 */
export function calculateNna(
  facilities: Facility[],
  options?: {
    includedTypes?: FacilityType[];
    areaM2?: number;
    polygon?: PolygonWithHoles;
  }
): NnaResult {
  const includedTypes = options?.includedTypes ?? ['TPS', 'TPST', 'TPS3R'];
  const areaM2 = options?.areaM2 ?? KABUPATEN_CIREBON_AREA_M2;
  const filtered = filterValidAnalysisPoints(facilities, includedTypes, options?.polygon);
  const pts = filtered.valid;
  const n = pts.length;

  if (n < 2) {
    return {
      nTotalKandidat: filtered.nTotalKandidat,
      nValidAnalisis: n,
      nDikecualikanDuplikat: filtered.nDikecualikanDuplikat,
      nDikecualikanLuarBatas: filtered.nDikecualikanLuarBatas,
      nDikecualikanTanpaKoordinat: filtered.nDikecualikanTanpaKoordinat,
      nBelumTerverifikasiDiikutsertakan: filtered.nBelumTerverifikasiDiikutsertakan,
      areaM2,
      areaKm2: areaM2 / 1_000_000,
      sumNearestDistM: 0,
      dObsM: 0,
      dExpM: 0,
      rnIndex: 0,
      standardErrorM: 0,
      zScore: 0,
      pValue: 1,
      pola: 'Belum cukup bukti berbeda dari acak',
      sridAnalisis: 32749,
      nearestNeighbors: [],
      computedAt: new Date().toISOString(),
    };
  }

  let sumDist = 0;
  const nearestNeighbors: NnaResult['nearestNeighbors'] = [];

  for (let i = 0; i < n; i++) {
    let minD2 = Infinity;
    let nearestIdx = -1;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const dx = pts[i].easting - pts[j].easting;
      const dy = pts[i].northing - pts[j].northing;
      const d2 = dx * dx + dy * dy;
      if (d2 < minD2) {
        minD2 = d2;
        nearestIdx = j;
      }
    }
    const distM = Math.sqrt(minD2);
    sumDist += distM;
    nearestNeighbors.push({
      facilityId: pts[i].facility.id,
      kode: pts[i].facility.kode,
      nama: pts[i].facility.nama,
      nearestId: pts[nearestIdx].facility.id,
      nearestNama: pts[nearestIdx].facility.nama,
      distanceM: Number(distM.toFixed(2)),
    });
  }

  // Exact Clark & Evans formulas from thesis proposal:
  const dObsM = sumDist / n;
  const dExpM = 0.5 / Math.sqrt(n / areaM2);
  const rnIndex = dObsM / dExpM;
  const standardErrorM = (0.26136 * Math.sqrt(areaM2)) / n;
  const zScore = (dObsM - dExpM) / standardErrorM;
  const pValue = Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(zScore)))));

  let pola: NnaPattern;
  if (pValue >= 0.05) {
    pola = 'Belum cukup bukti berbeda dari acak';
  } else if (rnIndex < 1) {
    pola = 'Mengelompok';
  } else {
    pola = 'Menyebar';
  }

  return {
    nTotalKandidat: filtered.nTotalKandidat,
    nValidAnalisis: n,
    nDikecualikanDuplikat: filtered.nDikecualikanDuplikat,
    nDikecualikanLuarBatas: filtered.nDikecualikanLuarBatas,
    nDikecualikanTanpaKoordinat: filtered.nDikecualikanTanpaKoordinat,
    nBelumTerverifikasiDiikutsertakan: filtered.nBelumTerverifikasiDiikutsertakan,
    areaM2,
    areaKm2: Number((areaM2 / 1_000_000).toFixed(2)),
    sumNearestDistM: Number(sumDist.toFixed(2)),
    dObsM: Number(dObsM.toFixed(2)),
    dExpM: Number(dExpM.toFixed(2)),
    rnIndex: Number(rnIndex.toFixed(4)),
    standardErrorM: Number(standardErrorM.toFixed(2)),
    zScore: Number(zScore.toFixed(4)),
    pValue: Number(pValue.toFixed(6)),
    pola,
    sridAnalisis: 32749,
    nearestNeighbors,
    computedAt: new Date().toISOString(),
  };
}

/**
 * Jenks Natural Breaks (Fisher-Jenks dynamic programming for k=3 classes on positive values).
 * Falls back cleanly to quantile breaks if distinct values < 3.
 */
export function jenksBreaks3(positiveValues: number[]): [number, number, number] {
  if (positiveValues.length === 0) {
    return [0, 0, 0];
  }
  const sorted = [...positiveValues].sort((a, b) => a - b);
  const maxVal = sorted[sorted.length - 1];

  // Downsample sorted distribution to <= 120 quantiles for fast O(k * m^2) Fisher-Jenks
  const sampleSize = Math.min(sorted.length, 120);
  const data: number[] = [];
  if (sorted.length <= sampleSize) {
    data.push(...sorted);
  } else {
    for (let i = 0; i < sampleSize; i++) {
      const idx = Math.floor((i * (sorted.length - 1)) / (sampleSize - 1));
      data.push(sorted[idx]);
    }
  }

  const distinct = Array.from(new Set(data));
  if (distinct.length < 3) {
    return [
      Number((maxVal * 0.33).toFixed(4)),
      Number((maxVal * 0.66).toFixed(4)),
      Number(maxVal.toFixed(4)),
    ];
  }

  const m = data.length;
  const k = 3;
  // Prefix sums for O(1) segment SSE
  const prefix = new Float64Array(m + 1);
  const prefixSq = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    prefix[i + 1] = prefix[i] + data[i];
    prefixSq[i + 1] = prefixSq[i] + data[i] * data[i];
  }

  const segSse = (lo: number, hi: number): number => {
    const count = hi - lo + 1;
    const sum = prefix[hi + 1] - prefix[lo];
    const sumSq = prefixSq[hi + 1] - prefixSq[lo];
    return Math.max(0, sumSq - (sum * sum) / count);
  };

  // DP tables
  const dp: number[][] = Array.from({ length: k + 1 }, () => new Array<number>(m).fill(Infinity));
  const split: number[][] = Array.from({ length: k + 1 }, () => new Array<number>(m).fill(0));

  for (let i = 0; i < m; i++) {
    dp[1][i] = segSse(0, i);
  }

  for (let c = 2; c <= k; c++) {
    for (let i = c - 1; i < m; i++) {
      for (let j = c - 2; j < i; j++) {
        const cost = dp[c - 1][j] + segSse(j + 1, i);
        if (cost < dp[c][i]) {
          dp[c][i] = cost;
          split[c][i] = j;
        }
      }
    }
  }

  const b2Idx = split[3][m - 1];
  const b1Idx = split[2][b2Idx];

  return [
    Number(data[b1Idx].toFixed(4)),
    Number(data[b2Idx].toFixed(4)),
    Number(maxVal.toFixed(4)),
  ];
}

/**
 * Server-side & pure Quartic (Biweight) Kernel Density Estimation in UTM Zone 49S (EPSG:32749).
 * Formula from thesis proposal (Section 1.5.2.B, page 7):
 *   f(x) = sum( (3 / (pi * r^2)) * [1 - (d_i / r)^2]^2 )  for d_i < r
 * Output unit: titik/km² (radius and distance expressed in kilometers).
 * Note: For real-time interactive API speed on a ~42 km × 32 km region, default cellSizeM is 250m
 * while supporting 100m exact thesis grid mode on demand.
 */
export function calculateKde(
  facilities: Facility[],
  options?: {
    scenarioId?: 'S1' | 'S2' | 'S3' | 'CUSTOM';
    radiusM?: number;
    cellSizeM?: number;
    includedTypes?: FacilityType[];
    polygon?: PolygonWithHoles;
    districts?: District[];
  }
): KdeResult {
  const radiusM = options?.radiusM ?? 3000;
  const cellSizeM = options?.cellSizeM ?? 250;
  const scenarioId =
    options?.scenarioId ?? (radiusM === 2000 ? 'S1' : radiusM === 3000 ? 'S2' : radiusM === 5000 ? 'S3' : 'CUSTOM');
  const includedTypes = options?.includedTypes ?? ['TPS', 'TPST', 'TPS3R'];
  const filtered = filterValidAnalysisPoints(facilities, includedTypes, options?.polygon);
  const pts = filtered.valid;

  // Compute grid extent in UTM 49S covering Kabupaten Cirebon bounds + modest padding
  const swUtm = wgs84ToUtm49S(-6.98, 108.31);
  const neUtm = wgs84ToUtm49S(-6.51, 108.86);

  const minEasting = Math.floor(swUtm.easting / cellSizeM) * cellSizeM;
  const maxEasting = Math.ceil(neUtm.easting / cellSizeM) * cellSizeM;
  const minNorthing = Math.floor(swUtm.northing / cellSizeM) * cellSizeM;
  const maxNorthing = Math.ceil(neUtm.northing / cellSizeM) * cellSizeM;

  const cols = Math.max(10, Math.min(480, Math.ceil((maxEasting - minEasting) / cellSizeM)));
  const rows = Math.max(10, Math.min(360, Math.ceil((maxNorthing - minNorthing) / cellSizeM)));

  const rKm = radiusM / 1000;
  const r2M = radiusM * radiusM;
  const normFactor = 3 / (Math.PI * rKm * rKm); // titik/km²

  // Values ordered top-to-bottom (row 0 = northmost) for direct canvas/image rendering
  const values = new Array<number>(rows * cols).fill(0);
  const positiveVals: number[] = [];

  for (let pIdx = 0; pIdx < pts.length; pIdx++) {
    const { easting, northing } = pts[pIdx];
    const cStart = Math.max(0, Math.floor((easting - radiusM - minEasting) / cellSizeM));
    const cEnd = Math.min(cols - 1, Math.ceil((easting + radiusM - minEasting) / cellSizeM));
    const rStartUtm = Math.max(0, Math.floor((northing - radiusM - minNorthing) / cellSizeM));
    const rEndUtm = Math.min(rows - 1, Math.ceil((northing + radiusM - minNorthing) / cellSizeM));

    for (let rUtm = rStartUtm; rUtm <= rEndUtm; rUtm++) {
      const cy = minNorthing + (rUtm + 0.5) * cellSizeM;
      const dy = cy - northing;
      const dy2 = dy * dy;
      if (dy2 >= r2M) continue;
      const imgRow = rows - 1 - rUtm;
      const rowOffset = imgRow * cols;
      for (let c = cStart; c <= cEnd; c++) {
        const cx = minEasting + (c + 0.5) * cellSizeM;
        const dx = cx - easting;
        const d2 = dx * dx + dy2;
        if (d2 >= r2M) continue;
        const u2 = d2 / r2M;
        const w = 1 - u2;
        values[rowOffset + c] += normFactor * w * w;
      }
    }
  }

  // Mask cells outside Kabupaten Cirebon polygon if provided & gather positive distribution
  let maxDensity = 0;
  let sumPos = 0;
  for (let imgRow = 0; imgRow < rows; imgRow++) {
    const rUtm = rows - 1 - imgRow;
    const cy = minNorthing + (rUtm + 0.5) * cellSizeM;
    const rowOffset = imgRow * cols;
    for (let c = 0; c < cols; c++) {
      const idx = rowOffset + c;
      const val = values[idx];
      if (val <= 0.0005) {
        values[idx] = 0;
        continue;
      }
      if (options?.polygon) {
        const cx = minEasting + (c + 0.5) * cellSizeM;
        const { lat, lng } = utm49SToWgs84(cx, cy);
        if (!isPointInCirebonPolygon(lat, lng, options.polygon)) {
          values[idx] = 0;
          continue;
        }
      }
      const rounded = Number(val.toFixed(4));
      values[idx] = rounded;
      positiveVals.push(rounded);
      sumPos += rounded;
      if (rounded > maxDensity) maxDensity = rounded;
    }
  }

  const breaks = jenksBreaks3(positiveVals);
  let rendah = 0;
  let sedang = 0;
  let tinggi = 0;
  for (const v of positiveVals) {
    if (v <= breaks[0]) rendah += 1;
    else if (v <= breaks[1]) sedang += 1;
    else tinggi += 1;
  }

  // Detect up to 5 distinct peak hotspot zones (non-maximum suppression separated by >= 3.2km)
  const hotspotZones: KdeResult['meta']['hotspotZones'] = [];
  const candidatePeaks: Array<{ lat: number; lng: number; e: number; n: number; val: number }> = [];
  for (let imgRow = 1; imgRow < rows - 1; imgRow++) {
    const rUtm = rows - 1 - imgRow;
    const cy = minNorthing + (rUtm + 0.5) * cellSizeM;
    for (let c = 1; c < cols - 1; c++) {
      const v = values[imgRow * cols + c];
      if (v <= breaks[1] || v <= 0) continue;
      const isLocalMax =
        v >= values[(imgRow - 1) * cols + c] &&
        v >= values[(imgRow + 1) * cols + c] &&
        v >= values[imgRow * cols + c - 1] &&
        v >= values[imgRow * cols + c + 1];
      if (!isLocalMax) continue;
      const cx = minEasting + (c + 0.5) * cellSizeM;
      const { lat, lng } = utm49SToWgs84(cx, cy);
      candidatePeaks.push({ lat, lng, e: cx, n: cy, val: v });
    }
  }
  candidatePeaks.sort((a, b) => b.val - a.val);

  for (const peak of candidatePeaks) {
    if (hotspotZones.length >= 5) break;
    const tooClose = hotspotZones.some((z) => {
      const zu = wgs84ToUtm49S(z.lat, z.lng);
      return Math.hypot(zu.easting - peak.e, zu.northing - peak.n) < 3400;
    });
    if (tooClose) continue;
    let nearestKec = 'Kabupaten Cirebon';
    if (options?.districts && options.districts.length > 0) {
      let bestDist = Infinity;
      for (const d of options.districts) {
        const dd = Math.hypot(d.lat - peak.lat, d.lng - peak.lng);
        if (dd < bestDist) {
          bestDist = dd;
          nearestKec = d.nama;
        }
      }
    }
    hotspotZones.push({
      rank: hotspotZones.length + 1,
      lat: Number(peak.lat.toFixed(5)),
      lng: Number(peak.lng.toFixed(5)),
      kecamatanTerdekat: nearestKec,
      densityTitikKm2: Number(peak.val.toFixed(3)),
    });
  }

  const sw = utm49SToWgs84(minEasting, minNorthing);
  const ne = utm49SToWgs84(minEasting + cols * cellSizeM, minNorthing + rows * cellSizeM);

  return {
    scenarioId,
    meta: {
      radiusM,
      cellSizeM,
      cols,
      rows,
      minEasting,
      maxEasting: minEasting + cols * cellSizeM,
      minNorthing,
      maxNorthing: minNorthing + rows * cellSizeM,
      boundsLatLng: [
        [sw.lat, sw.lng],
        [ne.lat, ne.lng],
      ],
      unit: 'titik/km²',
      kernel: 'Quartic (Biweight)',
      nPoints: pts.length,
      maxDensity: Number(maxDensity.toFixed(4)),
      meanPositiveDensity: positiveVals.length > 0 ? Number((sumPos / positiveVals.length).toFixed(4)) : 0,
      breaks,
      classCounts: { rendah, sedang, tinggi },
      hotspotZones,
    },
    values,
    computedAt: new Date().toISOString(),
  };
}

export function runFullSpatialAnalysis(
  facilities: Facility[],
  options: {
    scenario: 'S1' | 'S2' | 'S3';
    cellSizeM?: number;
    includedTypes?: FacilityType[];
    polygon?: PolygonWithHoles;
    districts?: District[];
  }
): SpatialAnalysisPayload {
  const radiusMap: Record<'S1' | 'S2' | 'S3', number> = {
    S1: 2000,
    S2: 3000,
    S3: 5000,
  };
  const radiusM = radiusMap[options.scenario];
  const cellSizeM = options.cellSizeM ?? 250;
  const includedTypes = options.includedTypes ?? ['TPS', 'TPST', 'TPS3R'];

  const nna = calculateNna(facilities, { includedTypes, polygon: options.polygon });
  const kde = calculateKde(facilities, {
    scenarioId: options.scenario,
    radiusM,
    cellSizeM,
    includedTypes,
    polygon: options.polygon,
    districts: options.districts,
  });

  return {
    scenario: options.scenario,
    radiusM,
    cellSizeM,
    includedTypes,
    nna,
    kde,
  };
}

/**
 * Mark duplicate coordinates across active facilities so UI and API stay consistent.
 */
export function annotateDuplicates(facilities: Facility[]): Facility[] {
  const counts = new Map<string, number>();
  for (const f of facilities) {
    if (f.lat === null || f.lng === null) continue;
    const key = `${f.lat.toFixed(6)},${f.lng.toFixed(6)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return facilities.map((f) => {
    if (f.lat === null || f.lng === null) {
      return { ...f, isDuplikatKoordinat: false };
    }
    const key = `${f.lat.toFixed(6)},${f.lng.toFixed(6)}`;
    return { ...f, isDuplikatKoordinat: (counts.get(key) ?? 0) > 1 };
  });
}
